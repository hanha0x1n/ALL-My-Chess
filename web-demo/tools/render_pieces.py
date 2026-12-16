"""Generate a uniform ink mask for mobile and desktop. No runtime font required."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

font = ImageFont.truetype("C:/Windows/Fonts/STKAITI.TTF", 366)
characters = "車馬相仕帅炮兵象士将砲卒"
size = 192
sheet = Image.new("RGBA", (len(characters)*size, size))
for i, ch in enumerate(characters):
    glyph = Image.new("L", (512,512))
    ImageDraw.Draw(glyph).text((256,256), ch, fill=255, font=font, anchor="mm", stroke_width=5)
    if not glyph.getbbox():
        raise ValueError(ch)
    glyph = glyph.crop(glyph.getbbox())
    glyph.thumbnail((size-12,size-12), Image.Resampling.LANCZOS)
    x = i*size + (size-glyph.width)//2
    y = (size-glyph.height)//2
    sheet.paste((255,255,255,255),(x,y,x+glyph.width,y+glyph.height),glyph)
sheet.save(Path("public/pieces.png"), optimize=True)
