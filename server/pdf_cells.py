"""Read a single ruled exam grid with Poppler. Return no inferred dates."""
import json, re, subprocess, sys
import xml.etree.ElementTree as ET

def centers(indices):
    runs = []
    for i in indices:
        if not runs or i > runs[-1][-1]+2:
            runs.append([])
        runs[-1].append(i)
    return [sum(r)//len(r) for r in runs]

def grid(root, pixels, w, h):
    page, = root.findall(".//{*}page")
    words = []
    for t in page.findall(".//{*}word"):
        def pos(axis, size, name):
            return (float(t.get(axis+"Min"))+float(t.get(axis+"Max")))*size/(2*float(page.get(name)))
        words.append((pos("x",w,"width"),pos("y",h,"height"),t.text or ""))
    def vertical(a,b):
        return centers(x for x in range(w) if sum(c<210 for c in pixels[a*w+x:b*w:w])>.78*(b-a))
    ys = centers(y for y in range(h) if pixels[y*w:(y+1)*w].translate(MASK).count(1)>.76*w)
    def row(a,b,xs):
        cells = [[] for _ in xs[1:]]
        for x,y,s in words:
            if a<y<b:
                for i,(l,r) in enumerate(zip(xs,xs[1:])):
                    if l<x<r:
                        cells[i].append((y,x,s))
                        break
        return [" ".join(t[2] for t in sorted(cell,key=lambda t:(round(t[0]/5),t[1]))) for cell in cells]
    groups = None
    rows = []
    for a,b in zip(ys,ys[1:]):
        if b-a<10:
            continue
        xs = vertical(a+2,b-2)
        cells = row(a,b,xs)
        if not groups:
            if 3<=len(cells)<=32 and re.search("день|дата",cells[0],re.I) and all(re.fullmatch(r"[\w-]*\d[\w-]*",s) for s in cells[1:]):
                groups = cells[1:]
                header = xs
            continue
        if not cells or not any(cells):
            continue
        date = re.search(r"\d\d\.\d\d\.20\d\d",cells[0])
        if not date:
            return None
        def same(coords):
            return len(xs)==len(coords) and all(abs(i-j)<5 for i,j in zip(xs,coords))
        values = cells[1:] if same(header) else cells[1:]*len(groups) if same(header[:2]+header[-1:]) else None
        rows.append([date[0],values])
    if groups and rows and len(rows)<=40:
        return dict(groups=groups,rows=rows)

MASK = bytes(int(i<210) for i in range(256))
if __name__=="__main__":
    path=sys.argv[1]
    xml=subprocess.check_output(["pdftotext","-bbox",path,"-"],timeout=5)
    if len(xml)>1500000 or xml.count(b"<page ")!=1:
        sys.exit()
    raw=subprocess.check_output(["pdftoppm","-gray","-scale-to","2200","-singlefile",path],timeout=6)
    _,size,depth,pixels=raw.split(b"\n",3)
    w,h=map(int,size.split())
    assert depth==b"255" and len(pixels)==w*h
    print(json.dumps(grid(ET.fromstring(xml),pixels,w,h)))
