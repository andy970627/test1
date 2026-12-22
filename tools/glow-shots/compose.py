# 把 glow-shots.cjs 拍的四版拼成對照圖：每個場景一張 2×2（1920×1080）＋一張舊版／建議版左右並排
import sys, os
from PIL import Image, ImageDraw, ImageFont
src, dst = sys.argv[1], sys.argv[2]
F = ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 30)
LAB = {0: 'G0 舊版：硬切', 1: 'G1 窄漸層', 2: 'G2 中漸層（建議）', 3: 'G3 寬漸層'}
SC = {'s3': '神殿廣場', 's2': '木馬下', 's6': '沒有火的後街'}
def tag(im, t):
    d = ImageDraw.Draw(im); w = d.textlength(t, font=F)
    d.rectangle([0, im.height - 52, w + 28, im.height], fill=(12, 6, 4)); d.text((14, im.height - 46), t, font=F, fill=(230, 220, 196)); return im
for s, name in SC.items():
    ims = [Image.open(os.path.join(src, f'{s}-G{i}.png')).convert('RGB') for i in range(4)]
    W = Image.new('RGB', (1920, 1080))
    for i, im in enumerate(ims): W.paste(tag(im.resize((960, 540), Image.LANCZOS), LAB[i]), ((i % 2) * 960, (i // 2) * 540))
    W.save(os.path.join(dst, f'{name}-四版.jpg'), quality=88)
    P = Image.new('RGB', (1920, 540))
    for i, k in enumerate((0, 2)): P.paste(tag(ims[k].resize((960, 540), Image.LANCZOS), ('改前 ' if k == 0 else '改後 ') + LAB[k]), (i * 960, 0))
    P.save(os.path.join(dst, f'{name}-左改前-右改後.jpg'), quality=88)
    for i in range(4): ims[i].save(os.path.join(dst, f'{name}-G{i}-1080p.jpg'), quality=90)
