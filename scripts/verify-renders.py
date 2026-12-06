from pathlib import Path
from subprocess import run
from PIL import Image

root=Path(".qa")
def render(name):
    run(["pdftoppm","-r","72","-png",str(root/(name+".pdf")),str(root/name)],check=True)
    return [Image.open(p).convert("RGB") for p in sorted(root.glob(name+"-[0-9]*.png"))]
colors=[(255,0,0),(0,255,0),(0,0,255),(255,255,0),(255,0,255),(0,255,255),(102,102,102),(255,128,0)]
def check(actual,expected):
    assert max(abs(a-b) for a,b in zip(actual,expected))<=4, (actual,expected)
for name in ["double","single"]:
    render(name+"-source")
    pages=render(name)
    assert len(pages)==4
    for img,(l,r) in zip(pages,[(8,1),(2,7),(6,3),(4,5)]):
        assert img.size==(400,300),img.size
        check(img.getpixel((40,40)),colors[l-1])
        check(img.getpixel((360,40)),colors[r-1])
for rot in [0,90,180,270]:
    name=f"rot-{rot}"
    render(name+"-source")
    pages=render(name)
    assert len(pages)==2
    for k,img in enumerate(pages):
        assert img.size==(200,300),img.size
        for xy in [(10,10),(190,10),(10,290),(190,290),(100,150)]:
            check(img.getpixel(xy),colors[k])
print("Render checks passed: booklet, split, CropBox, four rotations.")

# Inspect PDF text geometry and exact page numbers (including real blank source pages).
from subprocess import check_output
import xml.etree.ElementTree as ET
xml=check_output(["pdftotext","-bbox",str(root/"numbered.pdf"),"-"]).decode()
pages=ET.fromstring(xml).findall(".//{*}page")
expected=[["6 | 6","1 | 6"],["2 | 6",None],[None,"3 | 6"],["4 | 6","5 | 6"]]
assert len(pages)==len(expected)
for p,pair in zip(pages,expected):
    words=p.findall(".//{*}word")
    for slot,text in enumerate(pair):
        group=sorted([w for w in words if int(float(w.attrib["xMin"])//200)==slot],key=lambda w:float(w.attrib["xMin"]))
        if text is None:
            assert not group
            continue
        assert " ".join(w.text for w in group)==text,[(w.text,w.attrib) for w in group]
        middle=(float(group[0].attrib["xMin"])+float(group[-1].attrib["xMax"]))/2
        assert abs(middle-(100+200*slot))<1.5,middle
        assert all(250<float(w.attrib["yMin"])<270 for w in group),[w.attrib for w in group]
print("Numbering: exact imposed order, physical centering, no numbered padding.")
