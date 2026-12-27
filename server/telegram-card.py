import json, sys, os
from datetime import date
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont

p = json.load(sys.stdin)
day = date.fromisoformat(p["d"])
ink, gray, accent = "#19191c", "#636370", "#b34506"
canvas = Image.new("RGB", (880, max(500, 300+len(p["l"])*300)), "#f2f2f7")
draw = ImageDraw.Draw(canvas)

@lru_cache(None)
def font(size, bold):
    name = "/usr/share/fonts/truetype/dejavu/DejaVuSans" + ("-Bold" if bold else "") + ".ttf"
    if os.name == "nt":
        name = "C:/Windows/Fonts/arial" + ("bd" if bold else "") + ".ttf"
    return ImageFont.truetype(name, size)

def label(x, y, text, size, color=ink, bold=False, width=790, lines=1):
    f = font(size, bold)
    s = " ".join(str(text or "").split())[:400]
    for i in range(lines):
        n = min(len(s), 90)
        while n and f.getlength(s[:n]) > width:
            n -= 1
        if n < len(s) and i == lines-1:
            while n and f.getlength(s[:n]+"…") > width:
                n -= 1
            s = s[:n] + "…"
            n = len(s)
        elif n < len(s) and " " in s[:n]:
            n = s[:n].rfind(" ")
        draw.text((x, y), s[:n], font=f, fill=color, anchor="lt")
        y += size + 9
        s = s[n:].strip()
        if not s:
            break
    return y

week = "Понедельник Вторник Среда Четверг Пятница Суббота Воскресенье".split()
month = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split()
label(42, 36, week[day.weekday()].upper(), 25, accent, True)
label(42, 86, f"{day.day} {month[day.month-1]}", 52, bold=True)
label(42, 161, p.get("g"), 28, gray)
y = 218
if not p["l"]:
    draw.rounded_rectangle((24,y,856,y+146), 34, "#fff")
    draw.ellipse((63,y+38,133,y+108), "#ffad43")
    draw.ellipse((84,y+26,142,y+88), "#fff")
    label(162,y+54,"Выбери группу в расписании" if p.get("e") else "Пар нет",37,bold=True,width=665)
    y += 162
for start, end, subject, room, status in p["l"]:
    top = y
    layer = Image.new("RGBA", (880, 360))
    draw = ImageDraw.Draw(layer)
    y = 0
    label(52,y+34,start or "?",35,accent,True,152)
    label(53,y+87,end,27,gray,width=150)
    bottom = label(215,y+30,subject,33,gray if status==1 else ink,True,608,3)
    detail = "Отменено" if status==1 else ("Перенос · " if status==2 else "") + str(room or "")
    if detail:
        bottom = label(215,bottom+7,detail,27,accent if status else gray,width=608,lines=2)
    y = max(y+143,bottom+20)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((24,top,856,top+y),34,"white")
    canvas.paste(layer,(0,top),layer)
    y += top + 16
canvas.crop((0,0,880,y+10)).save(sys.stdout.buffer, "PNG")
