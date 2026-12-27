from PIL import Image, ImageOps, ImageDraw, ImageFont
from pathlib import Path
import json

root = Path("pollinations-seven-panel-artifacts")
stages = json.loads((root / "stages.json").read_text())
cell_w, cell_h, label_h = 512, 512, 72
title_h = 112
canvas = Image.new("RGB", (cell_w * 4, title_h + (cell_h + label_h) * 2), "white")
draw = ImageDraw.Draw(canvas)
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
title_font = ImageFont.truetype(font_path, 42)
label_font = ImageFont.truetype(font_path, 28)
draw.text((36, 28), "BUTTERFLY LIFE CYCLE — EXACTLY 7 STAGES", font=title_font, fill=(20, 45, 35))
positions = [(0,0),(1,0),(2,0),(3,0),(0.5,1),(1.5,1),(2.5,1)]
for stage, (col,row) in zip(stages, positions):
    img = Image.open(root / stage["file"]).convert("RGB")
    img = ImageOps.fit(img, (cell_w-24, cell_h-24), method=Image.Resampling.LANCZOS)
    x = int(col * cell_w) + 12
    y = title_h + row * (cell_h + label_h) + 12
    canvas.paste(img, (x,y))
    draw.rectangle((x,y,x+cell_w-24,y+cell_h-24), outline=(40,65,55), width=5)
    label = f'{stage["number"]}. {stage["label"]}'
    box = draw.textbbox((0,0), label, font=label_font)
    tw = box[2]-box[0]
    tx = x + ((cell_w-24)-tw)//2
    ty = y + cell_h - 6
    draw.text((tx,ty), label, font=label_font, fill=(20,45,35))
canvas.save(root / "butterfly-seven-stages-composite.png", optimize=True)
print("POLLINATIONS_SEVEN_PANEL_COMPOSITE_OK", canvas.size)
