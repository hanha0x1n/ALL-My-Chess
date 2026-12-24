"""为新增十二种杀法绘制无声 MP4。复用旧片的金线、辉光和飞火，标题和单次语音由对局负责。
运行 python tools/render_finishes.py，需要 Pillow、numpy 和 imageio-ffmpeg。
"""
from pathlib import Path
import math
import random
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from imageio_ffmpeg import get_ffmpeg_exe

DEST = Path(__file__).resolve().parents[1] / 'public' / 'finales'
SIZE = (640, 360)
PI = math.pi
NAMES = ('moon', 'skyEarth', 'springHorse', 'crown', 'stalemate', 'palace',
         'clamp', 'bolt', 'tiger', 'fish', 'horseRook', 'smother')


def ease(t):
    t = min(1, max(0, t))
    return 1 - (1-t)**3


def frame(name, t, sparks):
    layer = Image.new('RGB', SIZE)
    pen = ImageDraw.Draw(layer)
    gold = (250, 151, 42)
    pale = (255, 236, 157)
    bronze = (142, 76, 21)
    # 坐标以片心为原点，中心留给随棋盘缩放的书法字。
    def point(x, y):
        return (320 + x, 180 + y)

    def stroke(nodes, start=0, span=.65, width=6, color=gold):
        if t <= start:
            return
        count = len(nodes)-1
        progress = ease((t-start)/span)
        path = []
        for i in range(101):
            pos = i * count * progress / 100
            j = min(count-1, int(pos))
            a, b = nodes[j:j+2]
            path.append(point(*(u+(v-u)*(pos-j) for u,v in zip(a,b))))
        for i in range(100):
            w = 1+round(width*math.sin(PI*i/100)**1.3)
            pen.line(path[i:i+2], color, w)
        pen.line(path, pale, 1)
        if progress < .995:
            pen.ellipse((*[p-4 for p in path[-1]], *[p+4 for p in path[-1]]), pale)

    def curve(fn, *args):
        stroke([fn(i/80) for i in range(81)], *args)

    def ring(x, y, r, a, extent, color=bronze, width=1):
        pen.arc((320+x-r,180+y-r,320+x+r,180+y+r), a, a+extent, color, width)

    for i, r in enumerate((121, 128, 155)):
        ring(0, 0, r, t*(42 if i!=1 else -42)+i*120, 293*ease(t/.75), bronze, 2 if i==0 else 1)
    pulse = 5*math.sin(4*t)
    for sign in (-1, 1):
        s = sign
        delay = .08 if s>0 else .19
        if name == 'moon':  # 金月从波纹里升起
            y = 108-196*ease(t/1.1)
            ring(0,y,36,90*s,179,(233,152,50),3)
            ring(0,y,31,90*s,178,pale)
            for i in range(2):
                curve(lambda u: (s*u*265, 97+19*i-27*u+8*math.sin(u*13-4*t+i)), .08+i*.13, .86, 4)
        elif name == 'skyEarth':
            stroke([(s*272,-s*114),(s*192,-s*114),(s*192,s*98),(-s*265,s*98)],delay,.95)
            ring(s*192,s*98,15+pulse,0,360,gold,2)
        elif name == 'springHorse':
            curve(lambda u: (s*(265-205*u),s*(110-92*math.sin(u*PI))+22*math.cos(u*PI*3+t)),delay,.61)
            stroke([(s*174,0),(s*174,-s*90),(s*86,-s*118)],.45,.38,4)
        elif name == 'crown':
            x = s*204
            stroke([(x,-46),(s*183,-119),(s*74,-76),(0,-144)],delay,.7,7)
            curve(lambda u: (x*(1-u),62+42*math.sin(PI*u/2)),.3,.56,5)
            ring(s*183,-119,8,0,360,pale,3)
        elif name == 'stalemate':
            d = 85*(1-ease(t/.83))
            stroke([(s*(231+d),75),(s*(158+d),0),(s*(231+d),-75)],delay,.55,7)
            stroke([(-s*96,s*(146+d)),(0,s*(90+d)),(s*96,s*(146+d))],delay,.62,5)
        elif name == 'palace':
            stroke([(s*205,112),(s*205,-84),(s*155,-84),(0,-137)],delay,.81)
            stroke([(s*220,-109),(s*156,-99),(0,-150)],.2,.72,3)
            stroke([(s*244,99),(0,99)],.3,.65,5)
        elif name == 'clamp':
            for k in (0,1):
                stroke([(s*265,s*(112-k*20)),(-s*229,s*(96-k*22))],delay+k*.18,.62,4)
            for x in (173,210):
                ring(s*x,s*93,14+pulse*.35,0,360,pale,2)
        elif name == 'bolt':
            d = 92*(1-ease(t/.65))
            stroke([(s*(180+d),-144),(s*(180+d),144)],0,.4,7)
            stroke([(s*264,s*83),(-s*214,s*83)],.34,.47,7)
            stroke([(s*214,s*70),(s*214,s*96)],.58,.3,4)
        elif name == 'tiger':
            for i in range(3):
                curve(lambda u: (s*(255-176*u-26*i),s*(-130+223*u-36*math.sin(PI*u))),delay+.105*i,.39,7-i)
        elif name == 'fish':
            curve(lambda u:(s*(235-122*u+32*math.sin(2*PI*u)),s*(125*math.cos(PI*u)+pulse)),delay,.9,6)
            curve(lambda u:(s*(113-39*math.sin(PI*u)),s*(-125+56*u+pulse)),.61,.45,4)
        elif name == 'horseRook':
            stroke([(s*238,-s*131),(s*238,s*78),(s*126,s*78)],delay,.62)
            stroke([(s*269,s*108),(-s*193,s*108)],.36,.48,6)
        elif name == 'smother':
            curve(lambda u:(s*(264-115*u)*math.cos(PI*u+t*.3),s*(156-67*u)*math.sin(PI*u+t*.3)),delay,.86,8)
            curve(lambda u:(s*(283-111*u)*math.cos(PI*u+t*.3),s*(171-63*u)*math.sin(PI*u+t*.3)),delay,.88,2)

    for angle, speed, offset, radius in sparks:
        r = (t+.06)*speed+offset*30
        x, y = point(r*math.cos(angle), .68*r*math.sin(angle)+12*t*t)
        c = int(242*(.68+.32*math.sin(9*t+offset*42)))
        pen.ellipse((x-radius,y-radius,x+radius,y+radius),(c,int(c*.7),int(c*.33)))
    glow = layer.filter(ImageFilter.GaussianBlur(7))
    pixels = np.asarray(layer,dtype=np.float32)+np.asarray(glow,dtype=np.float32)*1.8
    return np.clip(pixels*min(1,(2.5-t)*3),0,255).astype('uint8').tobytes()


def render(name):
    rng = random.Random(name)
    sparks = [(rng.random()*2*PI,rng.uniform(32,390),rng.random(),rng.uniform(.7,2.6)) for _ in range(152)]
    args = [get_ffmpeg_exe(), '-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24',
            '-s','640x360','-r','24','-i','-','-an','-c:v','libx264','-threads','2',
            '-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(DEST/(name+'.mp4'))]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as proc:
        for n in range(60):
            proc.stdin.write(frame(name,n/24,sparks))
    if proc.returncode:
        raise RuntimeError(name)
    print(name,flush=True)


if __name__ == '__main__':
    DEST.mkdir(exist_ok=True)
    for item in NAMES:
        render(item)
