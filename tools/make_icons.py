"""Generate the CompCompass toolbar icons (map pin + comp dots)."""
import sys
from PIL import Image, ImageDraw

def icon(size):
    s = size * 4  # supersample
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = s * 0.22
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=(15, 23, 42, 255))
    # comp dots
    for cx, cy in [(0.24, 0.70), (0.78, 0.66), (0.70, 0.26)]:
        rr = s * 0.09
        d.ellipse([s*cx-rr, s*cy-rr, s*cx+rr, s*cy+rr], fill=(59, 130, 246, 255), outline=(255, 255, 255, 255), width=max(1, s//40))
    # red pin
    cx, cy, pr = s * 0.47, s * 0.40, s * 0.20
    d.polygon([(cx - pr*0.82, cy + pr*0.55), (cx + pr*0.82, cy + pr*0.55), (cx, s * 0.86)], fill=(239, 68, 68, 255))
    d.ellipse([cx-pr, cy-pr, cx+pr, cy+pr], fill=(239, 68, 68, 255))
    d.ellipse([cx-pr*0.42, cy-pr*0.42, cx+pr*0.42, cy+pr*0.42], fill=(255, 255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)

out = sys.argv[1]
for n in (16, 32, 48, 128):
    icon(n).save(f"{out}/icon{n}.png")
print("ok")
