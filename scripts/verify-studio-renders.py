from pathlib import Path
from subprocess import run
from PIL import Image, ImageChops
root=Path(".qa-studio")
for name in ("a","b","out"):
    run(["pdftoppm","-cropbox","-r","72","-png",str(root/(name+".pdf")),str(root/name)],check=True)
def load(name):
    return Image.open(root/name).convert("RGB")
a=load("a-1.png")
b=load("b-1.png")
actual=[load("out-"+str(i)+".png") for i in range(1,5)]
assert actual[0].size==a.size
assert ImageChops.difference(actual[0],a).getbbox() is None
rotated=a.transpose(Image.Transpose.ROTATE_270)
assert actual[1].size==rotated.size
# Rotation can change text antialiasing slightly. Require the exact colour halves
# and a nearly identical full-page raster.
diff=ImageChops.difference(actual[1],rotated)
assert sum(1 for p in diff.getdata() if max(p)>30) < rotated.width*rotated.height*.015
assert actual[2].size==(200,260) and actual[2].getextrema()==((255,255),(255,255),(255,255))
assert actual[3].size==b.size and ImageChops.difference(actual[3],b).getbbox() is None
print("Studio visual checks passed: original crop, independent clockwise rotation, blank, second source.")

from subprocess import check_output
import xml.etree.ElementTree as ET
for name in ("edited","numbered"):
    rendered=run(["pdftoppm","-cropbox","-r","72","-png",str(root/(name+".pdf")),str(root/name)],check=True,capture_output=True,text=True)
    assert "Embedded font file may be invalid" not in rendered.stderr,rendered.stderr
    assert "Couldn't create a font" not in rendered.stderr,rendered.stderr
cropped=load("edited-1.png")
expected=a.crop((10,15,180,235))
assert cropped.size==expected.size,(cropped.size,expected.size)
assert ImageChops.difference(cropped,expected).getbbox() is None
resized=load("edited-2.png")
assert resized.size==(240,300),resized.size
assert resized.getpixel((5,5))==(255,255,255)
# The original left half becomes the upper half after a clockwise rotation.
assert resized.getpixel((120,100))[0]>240,resized.getpixel((120,100))
assert resized.getpixel((120,200))[2]>240,resized.getpixel((120,200))
xml=check_output(["pdftotext","-bbox",str(root/"numbered.pdf"),"-"]).decode()
pages=ET.fromstring(xml).findall(".//{*}page")
assert len(pages)==4
for i,p in enumerate(pages,1):
    w,h=load("numbered-"+str(i)+".png").size
    words=p.findall(".//{*}word")
    footer=sorted([word for word in words if float(word.attrib["yMin"])>h-55],key=lambda word:float(word.attrib["xMin"]))
    assert " ".join(word.text for word in footer)==str(i)+" | 4",[(word.text,word.attrib) for word in words]
    middle=(float(footer[0].attrib["xMin"])+float(footer[-1].attrib["xMax"]))/2
    assert abs(middle-w/2)<1.6,(i,middle,w)
    assert all(h-50<float(word.attrib["yMin"])<h-30 for word in footer),[(word.text,word.attrib) for word in footer]
    assert any(word.text=="BORRADOR" for word in words)
print("Studio visual edits: exact crop, proportional resize, watermark, centered page numbering through four rotations.")

run(["pdftoppm","-cropbox","-r","144","-png",str(root/"annotated.pdf"),str(root/"annotated")],check=True)
for i in range(1,5):
    image=load("annotated-"+str(i)+".png")
    w,h=image.size
    assert (w,h)==(400,600),(i,w,h)
    def at(x,y):
        return image.getpixel((round(w*x),round(h*y)))
    assert at(.2,.15)[0]>245 and at(.2,.15)[1]<10 and at(.2,.15)[2]<10,(i,at(.2,.15))
    assert at(.75,.15)[2]>245 and at(.75,.15)[0]<10,(i,at(.75,.15))
    r,g,b=at(.25,.35)
    assert r>245 and g>245 and 100<b<160,(i,r,g,b)
    r,g,b=at(.3,.5)
    assert g>90 and r<20 and b<20,(i,r,g,b)
    region=image.crop((round(w*.1),round(h*.72),round(w*.95),round(h*.9)))
    assert sum(1 for pixel in region.getdata() if max(pixel)<100)>80,(i,"annotation text is not visible")
xml=check_output(["pdftotext","-cropbox","-bbox",str(root/"annotated.pdf"),"-"]).decode()
pages=ET.fromstring(xml).findall(".//{*}page")
assert len(pages)==4
for i,p in enumerate(pages,1):
    words=[word.text for word in p.findall(".//{*}word")]
    assert "ORIGINAL" in words and "NOTA" in words and "PROFESOR" in words,(i,words)
print("Studio visual annotations: original vector text, highlights, shapes and visual coordinates through all four rotations.")
