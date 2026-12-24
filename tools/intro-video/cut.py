"""介紹影片粗剪：照分鏡版一把鏡頭、字卡、拍點線疊成 75 秒無聲片。
用法：python3 cut.py 錄影資料夾 字卡資料夾 輸出.mp4 [--stills 秒,秒…]
錄影資料夾要有 rec.cjs 產生的 clip/ 和 log/。拍點線的每個點都來自 log/ 的時間紀錄，不是手畫的。"""
import json, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw

SRC, CARDS, OUT = sys.argv[1:4]
STILLS = [float(x) for x in sys.argv[5].split(',')] if len(sys.argv) > 5 else None
W, H, FPS, END = 1920, 1080, 30, 75
INK, PAPER, GOLD = (22, 10, 5), (246, 236, 212), (255, 214, 64)

# 成片第幾秒、鏡頭、從素材第幾秒開始、拍點線、占位標示
SHOTS = [
    (0, 'i04', .9, 1, None), (8, 'n1', .4, 1, None), (14, 'n2', .4, 1, None), (20, ('n1s', 'n2s'), 0, 1, None),
    (23, 'c2', .5, 0, None), (28, 'c1', .5, 0, 'ph_c1'), (33, 's06', 1, 0, None), (38, 's08', .1, 0, 'ph_s08'), (43, 'n4', 1, 0, None),
    (48, 's09', 2, 0, None), (52, 's14r', .9, 0, None), (58, 's10', .9, 0, 'ph_s10'), (60, 's12', 1.8, 0, None), (62, 's13', 1.6, 0, None),
    (63.5, 'n3a', .1, 0, 'ph_n3'), (65, 'n3b', .1, 0, 'ph_n3'), (66.5, 'n3c', .1, 0, 'ph_n3'), (71, None, 0, 0, None),
]
TEXT = [(4.6, 8, 't1'), (9.6, 14, 't2'), (16.2, 20, 't3'), (23.2, 28, 'title'), (28.3, 33, 't4'), (33.4, 38, 't5'), (38.4, 43, 't6'), (44.2, 48, 't7'), (53.4, 58, 't8'), (71.3, 75, 'end')]
FADE = .25
DIM = (.55 * np.clip((330 - np.arange(330)) / 130, 0, 1)).astype(np.float32)[:, None, None]


def png(name):
    im = Image.open(f'{CARDS}/{name}.png').convert('RGBA'); x0, y0, x1, y1 = im.getchannel('A').getbbox()
    a = np.asarray(im.crop((x0, y0, x1, y1))).astype(np.uint16); return x0, y0, a[..., :3], a[..., 3:]


def paste(f, layer, k=1.):
    x, y, rgb, a = layer; h, w = a.shape[:2]; al = (a * int(256 * k)) >> 8; v = f[y:y + h, x:x + w]
    v[:] = ((v.astype(np.uint32) * (255 - al) + rgb.astype(np.uint32) * al) // 255).astype(np.uint8)


def reader(name, start, n):
    vf = 'scale=1920:1080:flags=lanczos:in_color_matrix=bt709:in_range=tv:out_range=pc'
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', f'{start:.4f}', '-i', f'{SRC}/clip/{name}.mp4', '-frames:v', str(n), '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    last = None
    for i in range(n):
        b = p.stdout.read(W * H * 3)
        if len(b) == W * H * 3: last = np.frombuffer(b, np.uint8).reshape(H, W, 3)
        elif last is None: raise SystemExit(f'{name} 沒有畫面')
        elif i and not getattr(reader, name, 0): setattr(reader, name, 1); print(f'注意：{name} 素材不夠長，第 {i} 格起停格')
        yield last
    p.stdout.close(); p.wait()


def log(name): return json.load(open(f'{SRC}/log/{name}.json'))


SOLE = [(-6, 25), (-9, 12), (-7, 0), (-11, -14), (-9, -27), (0, -33), (9, -29), (12, -16), (8, -2), (8, 13), (5, 25), (0, 29)]


def foot(d, x, y, left, ok, s):
    """鞋印：踩準＝實心金色，正對那一下鼓；踩歪＝空心，垂到兩下鼓之間"""
    m = 1 if left else -1; c, n = .94, .34 * -m
    pts = [(x + (px * m * c - py * n) * s, y + (px * m * n + py * c) * s) for px, py in SOLE]
    d.line([x, y + 24 * s, x, y + 62 * s], fill=GOLD if ok else PAPER, width=round(3 * s))
    d.polygon(pts, fill=GOLD if ok else INK); d.line(pts + pts[:2], fill=INK if ok else PAPER, width=round((2 if ok else 5) * s), joint='curve')


def line(f, L, t, x0=0, x1=W, pps=250):
    """拍點線：中間的直線是現在；鼓點由右往左走，走到中間就亮"""
    S, y, top = 2, 1002, 886; cx = (x0 + x1) // 2
    v = f[top:H, x0:x1]; v[:] = (v.astype(np.uint16) * 90 >> 8).astype(np.uint8)       # 底下壓暗，線才看得清楚
    im = Image.fromarray(v.copy()).resize(((x1 - x0) * S, (H - top) * S), Image.BILINEAR); d = ImageDraw.Draw(im)
    X = lambda b: (cx - x0 + (b - t) * pps) * S; Y = (y - top) * S
    d.line([0, Y, im.width, Y], fill=PAPER, width=3 * S); d.line([X(t), Y - 34 * S, X(t), Y + 34 * S], fill=PAPER, width=3 * S)
    for b in L['beats']:
        x = X(b)
        if not -60 < x < im.width + 60: continue
        age = t - b; r = 11 + (15 * max(0, 1 - age / .3) if age >= 0 else 0)
        box = [x - r * S, Y - r * S, x + r * S, Y + r * S]
        d.ellipse(box, fill=PAPER if age >= 0 else INK, outline=PAPER, width=3 * S)
    for b in L['loud']:                                                                # 最響一擊：大一號的環
        x, r = X(b), 26; d.ellipse([x - r * S, Y - r * S, x + r * S, Y + r * S], fill=GOLD if t >= b else INK, outline=PAPER, width=4 * S)
    for i, s in enumerate(L['steps']):
        if s['t'] <= t:
            tt = min(L['beats'], key=lambda b: abs(b - s['t'])) if s['ok'] else s['t']   # 踩準容許差 0.08 秒，畫在那一下鼓上
            foot(d, X(tt), Y - 62 * S, i % 2 == 0, s['ok'], S)
    v[:] = np.asarray(im.resize((x1 - x0, H - top), Image.LANCZOS))


cards = {n: png(n) for *_, n in TEXT}; cards.update({s[4]: png(s[4]) for s in SHOTS if s[4]})


def frames():
    for i, (at, name, start, beat, ph) in enumerate(SHOTS):
        end = SHOTS[i + 1][0] if i + 1 < len(SHOTS) else END; n = round(end * FPS) - round(at * FPS)
        if STILLS and not any(at <= s < end for s in STILLS): continue
        two = isinstance(name, tuple); names = name if two else (name,) if name else ()
        rs = [reader(x, start, n) for x in names]; Ls = [log(x) for x in names] if beat else []
        for k in range(n):
            T = at + k / FPS; fs = [next(r) for r in rs]
            if STILLS and not any(abs(T - s) < .5 / FPS for s in STILLS): continue
            if not fs: f = np.empty((H, W, 3), np.uint8); f[:] = INK
            elif two: f = np.concatenate([x[:, W // 4:W * 3 // 4] for x in fs], 1); f[:, W // 2 - 4:W // 2 + 4] = INK
            else: f = fs[0].copy()
            for j, L in enumerate(Ls):
                a, b = (W // 2 * j, W // 2 * (j + 1)) if two else (0, W)
                line(f, L, start + k / FPS / L.get('slow', 1), a, b, 330 if two else 250)
            if two: f[:, W // 2 - 4:W // 2 + 4] = INK
            for a, b, c in TEXT:
                if not a <= T < b: continue
                if fs: f[:330] = (f[:330] * (1 - DIM * min(1, (T - a) / FADE))).astype(np.uint8)   # 字後面壓暗一點，碰到白色衛兵也讀得到
                paste(f, cards[c], min(1, (T - a) / FADE, (b - T) / FADE if b not in [s[0] for s in SHOTS] and b < END else 1))
            if ph: paste(f, cards[ph])
            yield T, f


if STILLS:
    for T, f in frames(): Image.fromarray(f).save(f'{OUT}_{T:05.2f}.jpg', quality=90)
else:
    e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17',
        '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
    n = 0
    for _, f in frames(): e.stdin.write(f.tobytes()); n += 1
    e.stdin.close(); e.wait(); print(OUT, n, '格', n / FPS, '秒')
