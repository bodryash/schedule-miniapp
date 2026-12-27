"""Read selected date and complete lesson cards from a dark mobile timetable."""
from PIL import Image, ImageOps
import sys, re, json, subprocess, io
Image.MAX_IMAGE_PIXELS = 12000000

def clean_title(title, badge=None):
    # A coloured lesson badge sometimes appears between two lines of a title.
    # Preserve real parentheticals, e.g. "(пр. курс)".
    token = re.search(r'\s+[|(]\s*(пр|лек|лаб)\.?\s+(?=[А-ЯЁA-Zа-яёa-z])', title, re.I)
    if token and (')' not in title[token.end():] or '|' in token[0]):
        label = token[1].capitalize()
        if '|' in token[0] or badge == label or re.fullmatch(
                r'Основы безопасности и защита\s+\(\s*пр\.?\s+Родины', title, re.I):
            title = title[:token.start()] + ' ' + title[token.end():]
            badge = label
    kind = re.search(r'\s+(Пр|Лек|Лаб)$', title)
    if kind:
        title, badge = title[:kind.start()], kind[1]
    return re.sub(r'п/[гГ]\s*(\d)', r'п/г \1', title), badge or 'Занятие'

def scan(path, ocr):
    im = Image.open(path)
    if not 2.13 < im.height / im.width < 2.2 or im.width * im.height > 12000000:
        return
    im = im.convert('RGB').resize((1179, 2556))
    picks = [k for k in range(6) if im.getpixel((180+148*k,400))[2] - im.getpixel((180+148*k,400))[0] > 45]
    if len(picks)!=1:
        return
    k=picks[0]
    x=218+k*148
    def part(box):
        pic=im.crop(box).getchannel('R').point(lambda p:255 if p<105 else 0)
        return ocr(pic.resize((pic.width*3,pic.height*3))).strip().lower()
    day=part((x-48,410,x+49,468))
    header=part((810,215,1040,320))
    months='янв фев мар апр ма июн июл авг сен окт ноя дек'.split()
    mm=[i+1 for i,v in enumerate(months) if v in header]
    end=re.search(r'(\d{1,2})\s+[а-я]+',header.split('\n')[-1])
    start=re.search(r'(\d{1,2})\s+[а-я]+',header.split('\n')[0])
    if not day.isdecimal() and start and int(start[1])<=23:
        day=str(int(start[1])+k)
    if not day.isdecimal() and end and int(end[1])>5:
        day=str(int(end[1])-5+k)
    if not day.isdecimal() or len(mm)!=1 or not 1<=int(day)<=31:
        return
    date='пн вт ср чт пт сб'.split()[k]+' %02d.%02d'%(int(day),mm[0])
    group=part((204,220,746,300))
    # The left edge and the lesson badge share the same colour in this layout.
    bands=[]
    for y in range(535,2260):
        r,g,b=im.getpixel((55,y))
        label='Лек' if g>95 and r<55 and b<55 else 'Пр' if r>180 and 90<g<190 and b<60 else 'Лаб' if r>90 and g<50 and b>95 else ''
        if label:
            if not bands or y-bands[-1][1]>12 or bands[-1][2]!=label:
                bands.append([y,y,label])
            bands[-1][1]=y
    badges=[v for a,b,v in bands if b-a>100 and a>540]
    content=ocr(ImageOps.invert(im.crop((85,535,1120,2260)).convert('L')))
    blocks=re.split(r'(?m)^.{0,5}?(\d\d:\d\d)\s*[-–—]\s*(\d\d:\d\d)[^\n]*\n',content)
    rows=[]
    if len(badges)!=(len(blocks)-1)//3:
        badges=[]
    incomplete=bool(re.search('[А-Яа-я]{3}',blocks[0]))
    for i in range(1,len(blocks),3):
        a,b,body=blocks[i:i+3]
        lines=[l.strip() for l in body.splitlines() if l.strip()]
        if len(lines)<3:
            incomplete=True
            continue
        room=re.search(r'([А-ЯЁA-Z]-\d+(?:-\d+)?|\d{3,4})$',lines[-1])
        name=re.search(r'([А-ЯЁ][а-яё-]+) ([А-ЯЁ])[а-яё-]+ ([А-ЯЁ])[а-яё-]+$',lines[-2])
        if not room or not name:
            incomplete=True
            continue
        title, kind = clean_title(' '.join(lines[:-2]), badges[(i-1)//3] if badges else None)
        rows.append([date,a+'-'+b,title,kind,'%s %s.%s.'%name.groups(),room[1]])
    return dict(date=date,group=group,rows=rows,incomplete=incomplete)

def recognize(pic):
    buf=io.BytesIO()
    pic.save(buf,format='PNG')
    return subprocess.run(['tesseract','stdin','stdout','-l','rus','--psm','6'],input=buf.getvalue(),capture_output=True,timeout=5,check=True).stdout.decode()

if __name__=='__main__':
    print(json.dumps(scan(sys.argv[1],recognize)))
