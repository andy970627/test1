from PIL import Image, ImageDraw, ImageFont
F = ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 26)
Fs = ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 22)
def label(im, txt, f=F):
    d = ImageDraw.Draw(im); w = d.textlength(txt, font=f)
    d.rectangle((0, 0, w + 20, f.size + 14), fill=(15, 10, 8)); d.text((10, 6), txt, font=f, fill=(240, 232, 214))
def sheet(z, box, title, out):
    W = 960; H = 540
    top = Image.new('RGB', (W * 2, H), 'black')
    for i, (t, lab) in enumerate([('old-L1', '改前：起疑＝赤陶 #b8643a'), ('new-L1', '改後：起疑＝亮黃 #ffd23f')]):
        im = Image.open(f'{z}-{t}.png').convert('RGB').resize((W, H)); label(im, lab); top.paste(im, (i * W, 0))
    zs = 480
    strip = Image.new('RGB', (W * 2, zs), 'black')
    for i, (t, lab) in enumerate([('old-L0', '巡邏（不動）'), ('old-L1', '改前 起疑'), ('new-L1', '改後 起疑'), ('old-L2', '追殺（不動）')]):
        im = Image.open(f'{z}-{t}.png').convert('RGB').crop(box).resize((zs, zs), Image.NEAREST); label(im, lab, Fs); strip.paste(im, (i * zs, 0))
    hd = Image.new('RGB', (W * 2, 56), (15, 10, 8)); ImageDraw.Draw(hd).text((16, 12), title, font=F, fill=(240, 232, 214))
    c = Image.new('RGB', (W * 2, 56 + H + zs), 'black'); c.paste(hd, (0, 0)); c.paste(top, (0, 56)); c.paste(strip, (0, 56 + H)); c.save(out)
sheet('bright', (590, 250, 770, 430), '亮處：第 4 段 慶宴的街（?map=final&art=3）｜上：整張畫面　下：火把放大 4 態', 'out-亮處.png')
sheet('dark', (520, 250, 700, 430), '暗處：第 6 段 沒有火的後街（?map=final&art=3）｜上：整張畫面　下：火把放大 4 態', 'out-暗處.png')
