# 离线绘制山水背景，保留早期演示动画的生成流程。
# 现行绝杀效果由 Finale.vue 负责，日常开发无需运行本脚本。
"""Render the original landscape and the 3.5 s 'Jue Sha' clip, offline.
Python with Pillow, numpy and imageio-ffmpeg. Run in web-demo with Windows KaiTi.
"""
from pathlib import Path
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageChops
import imageio_ffmpeg

out=Path('public')
out.mkdir(exist_ok=True)
films=Path('tools/films')
films.mkdir(exist_ok=True)
r=random.Random(27)
rng=np.random.default_rng(27)
W,H=1920,1200
paper=Image.new('RGB',(W,H),'#f5f1e4')
def noise(w,h):
    return np.asarray(Image.fromarray(rng.random((h,w)).astype('float32')).resize((W,H),Image.Resampling.BICUBIC))
grain=sum((noise(w,h)-.5)*a for w,h,a in [(16,10,14),(100,60,9),(440,300,9),(W,H,16)])
def texture(im,factor):
    return Image.fromarray(np.clip(np.asarray(im).astype('float32')+grain[:,:,None]*factor,0,255).astype('uint8'))
def pine(draw,x,y,h,c):
    draw.line((x,y,x-2,y-h),c,max(1,int(h/21)))
    for k in range(15):
        t=(k+3)/20
        length=(1-t)*h*r.uniform(.12,.40)
        b=y-t*h
        for a in (-1,1):
            draw.polygon([(x-1,b-h*.14),(x+a*length,b+h*.07),(x-1,b)],c)
def range_layer(i,base,amp,color):
    layer=Image.new('RGBA',(W,H))
    draw=ImageDraw.Draw(layer)
    xx=np.linspace(0,1,W)
    yy=np.zeros(W)
    for n,scale in [(9,.58),(22,.22),(70,.1),(169,.04),(880,.022)]:
        yy+=np.interp(xx,np.linspace(0,1,n),rng.random(n)*2-1)*amp*scale
    yy+=base+amp*.44*np.sin(xx*np.pi)-amp*np.cos(xx*np.pi*(3+i%3)+i*4)*.27
    draw.polygon([(0,H),*enumerate(yy.tolist()),(W,H)],color)
    for _ in range(80+i*65):
        x=r.randrange(W)
        pine(draw,x,yy[x]+3,r.uniform(3,5+i*i*1.9),color)
    a=np.asarray(layer.getchannel('A')).astype('float32')
    fade=np.clip(1-(np.arange(H)[:,None]-yy)/(amp*1.45)+.10,0,1)
    if i==5: fade=np.clip(fade,.47,1)
    layer.putalpha(Image.fromarray((a*fade).astype('uint8')))
    return layer
layers=[range_layer(i,b,amp,c) for i,(b,amp,c) in enumerate([
 (425,210,'#ced8cd'),(570,245,'#b5c9bf'),(680,240,'#92afa8'),
 (805,245,'#638c89'),(975,255,'#396a68'),(1185,315,'#143f40')])]
def landscape(sky):
    for layer in layers: sky.paste(layer,(0,0),layer)
    return texture(sky,1)
landscape(paper.copy()).save(out/'mountains.jpg',quality=89,optimize=True)
# A second composition for the film, with a rising vermilion sun.
w,h=960,720
def crop(im):return im.crop((160,0,1760,H)).resize((w,h),Image.Resampling.LANCZOS)
sky=crop(texture(paper,1.05))
ridges=[crop(im) for im in layers]
mask=Image.new('L',(w,h))
f=ImageFont.truetype('C:/Windows/Fonts/STXINGKA.TTF',295)
d=ImageDraw.Draw(mask)
d.text((333,355),'绝',255,font=f,anchor='mm',stroke_width=4)
d.text((625,355),'杀',255,font=f,anchor='mm',stroke_width=4)
a=np.asarray(mask).copy()
a[rng.random(a.shape)>.982]=75
mask=ImageChops.darker(mask,Image.fromarray(a))
# Brush paths with fine bristle trails.
paths=[[(108,408),(240,348),(475,268),(694,240),(860,213)],
       [(788,430),(588,411),(419,429),(261,478),(108,540)]]
def smooth(p):
    p=min(1,max(p,0))
    return p*p*(3-2*p)
def point(line,p):
    x=p*(len(line)-1)
    i=min(len(line)-2,int(x))
    return [(1-x+i)*line[i][j]+(x-i)*line[i+1][j] for j in (0,1)]
strokes=[]
for line in paths:
    stroke=[]
    for _ in range(150):
        off=r.gauss(0,22)
        start,end=r.random()*.12,1-r.random()*.14
        pts=[]
        for t in np.linspace(start,end,70):
            x,y=point(line,t)
            pts.append((x,y+off*(math.sin(t*math.pi)**.8)+r.uniform(-1,1)))
        stroke.append(pts)
    strokes.append(stroke)
particles=[(r.uniform(0,math.tau),r.uniform(60,640),r.uniform(1,6),r.uniform(0,.23)) for _ in range(230)]
birds=[(r.randrange(50,240),r.randrange(120,206),r.randrange(9,27)) for _ in range(7)]
seal=Image.new('RGBA',(72,76))
sd=ImageDraw.Draw(seal)
sd.rounded_rectangle((1,1,70,74),7,'#b32f1c')
sd.rounded_rectangle((6,6,65,69),4,outline='#ffe1a3',width=2)
sd.text((36,37),'胜','#ffedc3',font=ImageFont.truetype('C:/Windows/Fonts/simkai.ttf',55),anchor='mm')
seal=seal.rotate(-6,expand=True)
fps=30

label=ImageFont.truetype('C:/Windows/Fonts/simkai.ttf',55)
# 分别渲染不同光照下的演示画面。
def render(night):
    filename='finale-black.mp4' if night else 'finale.mp4'
    def palette(im):
        if night:
            rgb=ImageOps.colorize(im.convert('L'),'#031320','#375979',mid='#0c2a3e')
        else:
            rgb=ImageOps.colorize(im.convert('L'),'#3c1617','#fff0cd',mid='#cc8053')
        if im.mode=='RGBA':
            rgb.putalpha(im.getchannel('A'))
        return rgb
    backdrop=palette(sky)
    hills=[palette(layer) for layer in ridges]
    ink=(185,221,240) if night else (128,27,17)
    orb=(244,245,230,255) if night else (211,53,20,245)
    banner=(7,24,42) if night else (149,29,16)
    mark=ImageOps.colorize(seal.convert('L'),'#01162c','#f8de92') if night else seal
    mark.putalpha(seal.getchannel('A'))
    encoder=imageio_ffmpeg.write_frames(str(films/filename),(w,h),fps=fps,codec='libx264',quality=8,
      output_params=['-profile:v','main','-movflags','+faststart','-preset','fast'])
    encoder.send(None)
    for frame in range(105):
        t=frame/fps
        im=backdrop.copy()
        d=ImageDraw.Draw(im,'RGBA')
        rise=smooth(t/1.25)
        y=248-70*rise
        d.ellipse((392,y-88,568,y+88),orb)
        for k,layer in enumerate(hills):
            offset=round((1-rise)*(k+1)*17)
            im.paste(layer,(0,offset),layer)
        for i,(x0,y0,b) in enumerate(birds):
            x=x0+t*52
            y=y0-t*10+5*math.sin(t*3+i)
            lift=b*(.25+.17*math.cos(t*8+i))
            d.line([(x-b,y-lift),(x-b*.5,y-lift*.8),(x,y),(x+b*.46,y-lift),(x+b,y-lift*1.2)],('#f9edcc' if night else '#432d22'),2)
        for i,stroke in enumerate(strokes):
            progress=smooth((t-.32-i*.23)/.35)
            opacity=1-smooth((t-.9)/.33)
            if progress and opacity:
                for points in stroke:
                    trail=points[:int(70*progress)]
                    if night:
                        trail=[(w-x,y) for x,y in trail]
                    d.line(trail,(*ink,int(142*opacity)),width=2)
        burst=t-.85
        if burst>=0:
            for k,(angle,speed,size,delay) in enumerate(particles):
                s=burst-delay
                if s<0:continue
                radius=speed*(1-math.exp(-s*3.2))
                x=480+math.cos(angle)*radius
                y=344+math.sin(angle)*radius*.65+44*s*s
                z=size*max(0,1-s/2.8)
                color=(255,184,48,230) if k%5==0 else (*ink,200)
                d.ellipse((x-z,y-z,x+z,y+z),color)
        hit=smooth((t-.86)/.26)
        if hit:
            scale=1+.63*(1-hit)**2+.04*smooth((t-1.1)/2.4)
            dx=int(w*(scale-1)/2);dy=int(h*(scale-1)/2)
            alpha=mask.resize((w+2*dx,h+2*dy)).crop((dx,dy,w+dx,h+dy)).point(lambda v:v*hit)
            im.paste('#08202b' if night else '#fff2cd',(1,4,w+1,h+4),alpha)
            im.paste('#ffe9ac' if night else '#891a10',(0,0,w,h),alpha)
        if t>1.32:
            sc=1+1.3*(1-smooth((t-1.32)/.18))
            s=mark.resize((int(seal.width*sc),int(seal.height*sc)))
            im.paste(s,(793-s.width//2,429-s.height//2),s)
        d.rounded_rectangle((337,545,623,626),radius=10,fill=(*banner,246),outline='#ffdf94',width=3)
        d.text((480,585),'黑 方 胜' if night else '红 方 胜',fill='#fff0c7',font=label,anchor='mm',stroke_width=1)
        encoder.send(im.tobytes())
    encoder.close()

render(False)
render(True)
