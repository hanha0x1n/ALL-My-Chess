"""为杀法生成原创金色笔轨、光点动画与五声音阶循环。需要 numpy、Pillow 和 imageio-ffmpeg。"""
from pathlib import Path
import math, random, subprocess, wave, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from imageio_ffmpeg import get_ffmpeg_exe

assets = Path(__file__).resolve().parents[1] / 'public'
dest = assets / 'finales'
dest.mkdir(exist_ok=True)
ff = get_ffmpeg_exe()
# 保留轻微起音与尾音，去掉合成短句的前后长空白。
for path in (assets/'voice').glob('*.wav'):
    with wave.open(str(path)) as src:
        params=src.getparams()
        assert params.sampwidth==2 and params.nchannels==1
        data=np.frombuffer(src.readframes(params.nframes),dtype='<i2')
    active=np.where(np.abs(data.astype(float))>180)[0]
    data=data[max(0,active[0]-700):active[-1]+1900]
    with wave.open(str(path),'wb') as out:
        out.setparams(params)
        out.writeframes(data.tobytes())

if '--voice-only' in sys.argv: sys.exit(0)

# 32 秒原创乐句，琴弦逐次拨响，尾音按周期叠回起点。
rate=32000
track=np.zeros(32*rate)
notes=[2,4,7,9,7,4,2,0, 2,4,7,12,9,7,4,2, 0,2,4,7,4,2,0,-3, 0,4,7,9,7,4,2,0]
def pluck(at,note,gain):
    t=np.arange(rate*4)/rate
    a=math.tau*t*261.626*2**(note/12)
    voice=(np.sin(a)+.3*np.sin(2.003*a)*np.exp(-3*t)+.12*np.sin(3.004*a)*np.exp(-6*t))
    tail=gain*voice*(1-np.exp(-80*t))*np.exp(-1.65*t)
    for delay,weight in [(0,1),(.31,.22),(.615,.1)]:
        track[(np.arange(len(t))+round((at+delay)*rate))%len(track)] += weight*tail
for i,n in enumerate(notes):
    if i%8!=7: pluck(i,n,.36)
    if i%4==0: pluck(i,n-12,.37)
    if i%8 in (2,5): pluck(i+.52,notes[i+1]+12,.095)
subprocess.run([ff,'-loglevel','error','-y','-f','f32le','-ar',str(rate),'-ac','1','-i','-','-b:a','96k',str(assets/'river.mp3')],input=track.astype('f').tobytes(),check=True)

# 每种杀法使用不同的轨迹。文字由页面绘制，画面缩放时仍然清晰。
w,h=640,360
for k,name in enumerate(['battery','stagger','horse','double','corner','face']):
    proc=subprocess.Popen([ff,'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','640x360','-r','24','-i','-','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(dest/(name+'.mp4'))],stdin=subprocess.PIPE)
    rng=random.Random(k)
    sparks=[(rng.random()*math.tau,rng.uniform(32,390),rng.random(),rng.uniform(.7,2.6)) for _ in range(160)]
    for frame in range(60):
        t=frame/24
        layer=Image.new('RGB',(w,h))
        d=ImageDraw.Draw(layer)
        reveal=min(1,t*2.6)
        for r in [122,128,156]:
            phi=t*40*(1 if r!=128 else -1)+r
            d.arc((320-r,180-r,320+r,180+r),phi,phi+300*reveal,(151,85,22),width=2 if r==122 else 1)
        for sign in (-1,1):
            def curve(u):
                x=sign*(u-.5)*540
                if k==0:return 320+sign*(117-12*math.cos(t*3)),180+x*.65
                if k==1:return 320+x,180+sign*87-x*.18
                if k==2:return 320+x,180+sign*(100-abs(x)*.53)
                if k==3:return 320+x,180+sign*x*.52
                if k==4:return 320+sign*(120-abs(x)*.56),180+x*.65
                return 320+x,180+sign*100*math.cos(x/140)
            for i in range(int(140*reveal)):
                u=i/140
                width=1+round(6*math.sin(math.pi*u)**2)
                d.line((curve(u),curve(u+1/140)),(244,152,45),width)
                d.line((curve(u),curve(u+1/140)),(255,239,156),1)
        for theta,speed,offset,size in sparks:
            r=(t+.05)*speed+offset*35
            x=320+r*math.cos(theta)
            y=180+.68*r*math.sin(theta)+14*t*t
            c=int(245*(.62+.38*math.sin(8*t+offset*42)))
            d.ellipse((x-size,y-size,x+size,y+size),(c,int(c*.7),int(c*.33)))
        bloom=layer.filter(ImageFilter.GaussianBlur(7))
        img=np.asarray(layer,dtype=float)+np.asarray(bloom)*1.8
        proc.stdin.write(np.clip(img*min(1,(2.5-t)*3),0,255).astype('uint8').tobytes())
    proc.stdin.close()
    assert proc.wait()==0
    print(name,flush=True)
