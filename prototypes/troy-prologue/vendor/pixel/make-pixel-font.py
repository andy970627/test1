# 切遊戲外頁面用的像素字子集（12/23，俐方體 Cubic 11，OFL 1.1）。
# 用法：python make-pixel-font.py <Cubic_11.ttf>（要先 pip install fonttools brotli；不用網路）。
# 原字體檔不放 repo（2.7 MB），在專案檔案 pixel-font-1222/fonts/，或 github.com/ACh-K/Cubic-11。
# 掃描遊戲外頁面和大廳會出現的字（加 ASCII），寫出 troy-pixel-12.woff2 與 coverage.json（給測試核對用）。
# 「Cubic」「俐方體」是 OFL 保留名稱，子集算修改版，所以內部名稱改成 Troy Pixel 12；OFL.txt 要跟著字體檔一起發布。
import io, json, os, sys
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(HERE, '..', '..', '..')
# 大廳的操作表、設定、工坊面板是從 index.html 搬進來的，所以主檔也要掃
SRC = ['index.html', 'switch.html', 'showcase.html', 'nav.js', 'troy-links.js', 'beatstrip.js',
       'troy-prologue/index.html', 'troy-prologue/feat-lobby.js']
NAME = 'Troy Pixel 12'

# 俐方體沒有的 7 個符號，照同一個 12 格網格自己補點（# 是一格；最上一列頂端在 y=900，一格 100 單位）
PIX = 100
EXTRA = {
    '≈': ['', '', '..##...#', '.#..#..#', '.#...##.', '', '..##...#', '.#..#..#', '.#...##.'],
    '≤': ['......##', '....##..', '..##....', '.#......', '..##....', '....##..', '......##', '', '.#######'],
    '≥': ['.##.....', '...##...', '.....##.', '.......#', '.....##.', '...##...', '.##.....', '', '.#######'],
    '✓': ['', '..........#', '.........##', '........##.', '.......##..', '.#....##...', '.##..##....', '..####.....', '...##......'],
    '✗': ['', '.##.....##.', '..##...##..', '...##.##...', '....###....', '....###....', '...##.##...', '..##...##..', '.##.....##.'],
    '⌘': ['', '.###...###.', '.#.#...#.#.', '.#########.', '...#...#...', '...#...#...', '...#...#...', '.#########.', '.#.#...#.#.', '.###...###.'],
    '⌥': ['', '', '.###..####.', '....#......', '....#......', '.....#.....', '.....#.....', '......####.'],
}

chars = set(chr(c) for c in range(0x20, 0x7f))
for f in SRC:
    chars |= set(ch for ch in io.open(os.path.join(P, f), encoding='utf-8').read() if ord(ch) >= 0xa0)

font = TTFont(sys.argv[1])
cmap = font.getBestCmap()
for ch, rows in EXTRA.items():
    if ord(ch) in cmap:
        continue
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows):
        x = 0
        while x < len(row):
            if row[x] != '#':
                x += 1
                continue
            x1 = x
            while x1 < len(row) and row[x1] == '#':
                x1 += 1
            top = 900 - r * PIX
            pen.moveTo((x * PIX, top - PIX))
            pen.lineTo((x * PIX, top))
            pen.lineTo((x1 * PIX, top))
            pen.lineTo((x1 * PIX, top - PIX))
            pen.closePath()
            x = x1
    g = 'extra%04X' % ord(ch)
    font.setGlyphOrder(font.getGlyphOrder() + [g])
    font['glyf'][g] = pen.glyph()
    font['hmtx'][g] = (1200, PIX if any(rows) else 0)
    for t in font['cmap'].tables:
        if t.isUnicode():
            t.cmap[ord(ch)] = g
cmap = font.getBestCmap()
missing = sorted(c for c in chars if ord(c) not in cmap)
opt = subset.Options()
opt.flavor = 'woff2'
opt.layout_features = []
opt.notdef_outline = True
opt.name_IDs = ['*']
s = subset.Subsetter(opt)
s.populate(unicodes=[ord(c) for c in chars])
s.subset(font)

copyright_ = font['name'].getDebugName(0) or ''
lic = font['name'].getDebugName(13) or 'SIL Open Font License 1.1'
font['name'].names = []
for nid, v in {0: copyright_, 1: NAME, 2: 'Regular', 3: NAME + ' subset', 4: NAME, 6: 'TroyPixel12-Regular',
               13: lic, 14: 'https://openfontlicense.org'}.items():
    font['name'].setName(v, nid, 3, 1, 0x409)
if 'CFF ' in font:
    c = font['CFF '].cff
    c.fontNames = ['TroyPixel12-Regular']
    c.topDictIndex[0].FullName = c.topDictIndex[0].FamilyName = NAME
font.flavor = 'woff2'
out = os.path.join(HERE, 'troy-pixel-12.woff2')
font.save(out)
have = ''.join(sorted(c for c in chars if ord(c) in cmap))
io.open(os.path.join(HERE, 'coverage.json'), 'w', encoding='utf-8', newline='\n').write(
    json.dumps({'src': SRC, 'have': have, 'missing': ''.join(missing)}, ensure_ascii=False, indent=1) + '\n')
print(len(have), '字，', os.path.getsize(out), 'bytes；字體沒有的：', ' '.join(missing))
