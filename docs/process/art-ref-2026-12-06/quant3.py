# 把生圖結果壓成陶瓶畫三色（赤陶、黑、米白），輸出 *-3色.png 與各色佔比
import sys
import numpy as np
from PIL import Image
PAL = np.array([(196, 98, 45), (16, 12, 10), (236, 224, 200)], dtype=np.int32)  # 赤陶、黑、米白
NAMES = ['赤陶', '黑', '米白']
for p in sys.argv[1:]:
    a = np.asarray(Image.open(p).convert('RGB'), dtype=np.int32)
    d = ((a[:, :, None, :] - PAL[None, None]) ** 2).sum(-1)
    idx = d.argmin(-1)
    out = p.rsplit('.', 1)[0] + '-3色.png'
    Image.fromarray(PAL[idx].astype(np.uint8)).save(out)
    h = np.bincount(idx.ravel(), minlength=3); t = h.sum()
    print(out, ' '.join(f'{n}{v*100/t:.0f}%' for n, v in zip(NAMES, h)))
