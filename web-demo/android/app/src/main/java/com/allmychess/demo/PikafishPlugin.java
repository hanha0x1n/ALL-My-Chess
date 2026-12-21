// 只接收局面和难度，在后台调用安装包内的 ARM64 皮卡鱼。取消时关闭旧进程，
// 再次请求会重新握手。页面不能传入可执行文件路径或任意引擎命令。
package com.allmychess.demo;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@CapacitorPlugin(name = "Pikafish")
public final class PikafishPlugin extends Plugin {
    private final ExecutorService queue = Executors.newSingleThreadExecutor();
    private volatile Process engine;
    private BufferedReader out;
    private PrintWriter in;
    private volatile int active = -1;
    private static final String HASH = "7d13d73569a9b571ba0eb20cf1596247bc2a42738967e61afef6482b231e900e";

    private synchronized void stop() {
        active = -1;
        if (engine != null) engine.destroy();
        engine = null;
    }
    @PluginMethod public synchronized void cancel(PluginCall call) {
        if (call.getInt("request", -2) == active) stop();
        call.resolve();
    }
    @Override protected void handleOnPause() { stop(); }
    @Override protected void handleOnDestroy() { stop(); queue.shutdownNow(); }

    private String until(String prefix) throws IOException {
        String s;
        while ((s=out.readLine()) != null) if (s.startsWith(prefix)) return s;
        throw new IOException("引擎已停止");
    }

    // 权重只在首次使用时从 APK 复制，应用版本发生变化时按文件名区分。
    private void load(int id) throws Exception {
        if (engine != null) return;
        File dir = new File(getContext().getFilesDir(), "pikafish-"+HASH.substring(0,12));
        File weights = new File(dir, "pikafish.nnue");
        if (weights.length() != 50706378L) {
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("权重目录不可用");
            File tmp = new File(dir,"weights.tmp");
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            try (InputStream stream=getContext().getAssets().open("public/engine/pikafish.nnue");
                 OutputStream dest=new FileOutputStream(tmp)) {
                byte[] buf=new byte[65536];
                int count;
                while ((count=stream.read(buf))!=-1) {
                    digest.update(buf,0,count);
                    dest.write(buf,0,count);
                }
            }
            StringBuilder hex=new StringBuilder();
            for(byte b:digest.digest()) hex.append(String.format("%02x",b));
            if(!HASH.equals(hex.toString()) || !tmp.renameTo(weights)) throw new IOException("无法准备权重");
        }
        synchronized(this) {
            if(id!=active) throw new IOException("搜索已取消");
            File exe=new File(getContext().getApplicationInfo().nativeLibraryDir, "libpikafish.so");
            engine=new ProcessBuilder(exe.getAbsolutePath()).directory(dir).redirectErrorStream(true).start();
            out=new BufferedReader(new InputStreamReader(engine.getInputStream(), StandardCharsets.UTF_8));
            in=new PrintWriter(new OutputStreamWriter(engine.getOutputStream(), StandardCharsets.UTF_8),true);
        }
        in.println("uci");
        until("uciok");
        in.println("ucinewgame");
        in.println("isready");
        until("readyok");
    }
    @PluginMethod public synchronized void search(PluginCall call) {
        int id=call.getInt("request",-1);
        int depth=call.getInt("depth",0);
        String fen=call.getString("fen","");
        if(id<0 || (depth!=2 && depth!=5 && depth!=9 && depth!=14 && depth!=20) || fen.length()>135 ||
           !fen.matches("[rnbakcpRNBAKCP1-9/]+ [wb] - - 0 1")) {
            call.reject("局面参数无效");
            return;
        }
        if(active!=-1) stop();
        active=id;
        queue.execute(()->{
            try {
                load(id);
                if(active!=id) throw new IOException("搜索已取消");
                in.println("position fen "+fen);
                in.println("go depth "+depth+" movetime 2000");
                // 返回最后一条完整主变化，和网页使用相同的分数、深度及走法校验。
                String info="", line;
                while ((line=out.readLine())!=null && !line.startsWith("bestmove ")) {
                    if (line.startsWith("info depth ") && line.contains(" score ") &&
                        line.contains(" pv ") && !line.contains("bound ")) info=line;
                }
                if(line==null) throw new IOException("引擎已停止");
                String move=line.split(" ")[1];
                synchronized(this) {
                    if(active!=id) throw new IOException("搜索已取消");
                    active=-1;
                }
                JSObject result=new JSObject();
                result.put("move",move);
                result.put("info",info);
                call.resolve(result);
            } catch(Exception ex) {
                synchronized(this) { if (active==id) stop(); }
                call.reject("皮卡鱼未能返回着法",ex);
            }
        });
    }
}
