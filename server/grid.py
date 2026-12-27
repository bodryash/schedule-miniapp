"""Read ruled exam tables by aligning curved row separators before OCR."""
import sys, json, subprocess, re
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 12000000
im = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("L")
if im.width*im.height > 12000000:
    raise ValueError("image too large")
im = im.resize((1280, int(im.height*1280/im.width)))
w,h = im.size
if not 400 <= h <= 2800:
    raise ValueError("unsupported aspect")
px=im.load()

def lines(cx):
    peaks=[]
    for y in range(8,h-8):
        if px[cx,y]>129: continue
        best=max(sum(px[cx+x,y+round(x*s/100)]<131 for x in range(-65,66,2)) for s in range(-10,11,2))
        if best<44:continue
        if peaks and y-peaks[-1][0]<7:
            if best>peaks[-1][1]:peaks[-1]=(y,best)
        else:peaks.append((y,best))
    return [p[0] for p in peaks]
xs=[160,420,690,920,1140]
tracks=[lines(x) for x in xs]

pairs=[]
for y in tracks[1]:
    matches=[z for z in tracks[3] if abs(z-y)<58 and (not pairs or z>pairs[-1][1]+14)]
    if not matches:continue
    shift=pairs[-1][1]-pairs[-1][0] if pairs else 0
    z=min(matches,key=lambda a:abs(a-y-shift))
    if pairs and abs(z-y-shift)>16:continue
    pairs.append((y,z))
if not 5<=len(pairs)<=48:raise ValueError("unreliable grid")
def curve(pair):
    y,z=pair
    def at(x):
        pred=y+(z-y)*(x-420)/500
        best=min(tracks[xs.index(x)] or [pred],key=lambda t:abs(t-pred))
        return best if abs(best-pred)<12 else pred
    return [at(160),y,at(690),z,at(1140)]
grid=[curve(p) for p in pairs]
def height(row,x):
    i=min(3,max(0,sum(x>t for t in xs)-1))
    return row[i]+(row[i+1]-row[i])*(x-xs[i])/(xs[i+1]-xs[i])
# Track vertical dividers in each band, using the long teacher/subject columns.
rows=[]; strips=[]; top=12
for a,b in zip(grid,grid[1:]):
    size=round(b[1]-a[1])
    if not 16<=size<=240:raise ValueError("row bounds")
    mid=round((a[1]+b[1])/2)
    def divider(lo,hi):
        def strength(x):
            y=int((height(a,x)+height(b,x))/2)
            return sum(px[x,k]<126 for k in range(max(0,y-18),min(h,y+18)))
        return max(range(lo,hi),key=strength)
    bounds=[divider(22,120),divider(375,535),divider(735,870),divider(920,1030),1278]
    strip=Image.new("L",(1280,size+1),255)
    for l,r in zip([0]+xs,xs+[1280]):
        quad=(l,height(a,l)+1,l,height(b,l)-1,r,height(b,r)-1,r,height(a,r)+1)
        strip.paste(im.transform((r-l,size),Image.Transform.QUAD,quad,Image.Resampling.BICUBIC),(l,0))
    clean=Image.new("L",(1280,size),255)
    for l,r in zip(bounds,bounds[1:]):
        cell=strip.crop((l+3,0,r-2,size))
        clean.paste(ImageOps.autocontrast(cell,cutoff=1),(l+3,0))
    strips.append((top,clean))
    rows.append([top,top+size,bounds,[""]*4])
    top+=size+18
if "--lines" in sys.argv:
    print([x[2] for x in rows]);sys.exit()
sheet=Image.new("L",(1280,top),255)
for y,strip in strips:sheet.paste(strip,(0,y))
import io
buf=io.BytesIO()
sheet.resize((2560,top*2)).save(buf,format="PNG")
out=subprocess.run(["tesseract","stdin","stdout","-l","rus+eng","--psm","6","tsv"],
    input=buf.getvalue(),capture_output=True,check=True,timeout=18)
for line in out.stdout.decode().splitlines()[1:]:
    cols=line.split("\t")
    if len(cols)!=12 or not cols[11].strip():continue
    x,y,bw,bh=map(int,cols[6:10])
    x=(x+bw/2)/2;y=(y+bh/2)/2
    for start,end,bounds,cells in rows:
        if start<=y<=end:
            for i,(l,r) in enumerate(zip(bounds,bounds[1:])):
                if l<=x<r:cells[i]+=" "+cols[11]
print(json.dumps([[s.strip() for s in r[-1]] for r in rows[1:]],ensure_ascii=False))
