from PIL import Image
from pathlib import Path
import json
root = Path("dist")
manifest=json.loads((root/"manifest.webmanifest").read_text())
assert manifest["id"]=="./libellus" and manifest["scope"]=="./"
for i in manifest["icons"]:
    p=root/i["src"]
    image=Image.open(p).convert("RGBA")
    size=int(i["sizes"].split("x")[0])
    assert image.size==(size,size)
    r,g,b,a=image.getpixel((size//2,size//10))
    assert r>g*1.6 and r>b*1.3 and a==255,(p,r,g,b,a)
    if i["purpose"]=="maskable":
        assert image.getextrema()[3]==(255,255)
    else:
        assert image.getpixel((0,0))[3]==0
    # A parchment area must remain light and readable on the red ground.
    r,g,b,a=image.getpixel((size*65//192,size*112//192))
    assert r>185 and g>150 and b>110 and a==255,(p,r,g,b,a)
assert Image.open(root/"icon-180.png").size==(180,180)
print("Icons verified: red codex, PNG sizes, maskable, versioned manifest.")
