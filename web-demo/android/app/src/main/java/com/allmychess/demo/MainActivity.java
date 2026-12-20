// Android 普通演示应用的启动入口。由 Capacitor 加载打包进应用的网页。
// 这里启用全面屏，棋盘与交互仍在 Vue 中实现。
package com.allmychess.demo;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PikafishPlugin.class);
        super.onCreate(savedInstanceState);
        // 系统栏可以覆盖网页边缘，页面布局需预留安全区域。
        EdgeToEdge.enable(this);
        // 返回手势先交给网页处理弹窗、沙盘与回放。只有首页把应用送到后台。
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('chess-back',{cancelable:true}))",
                    result -> { if ("true".equals(result)) moveTaskToBack(true); }
                );
            }
        });
    }
}
