#!/usr/bin/env python3
"""生成《疯狂洗车行》软著源程序文档(前30页/后30页)的 HTML,随后用 CDP 打印成 PDF。"""
import html
import unicodedata
from pathlib import Path

SRC = Path('/Volumes/1T/01-projects/car-washing-game/claude-demo/src')
OUT = Path('/Volumes/1T/01-projects/car-washing-game/publishing/soft-copyright/build')
OUT.mkdir(parents=True, exist_ok=True)

ORDER = ['main.js', 'config.js', 'util.js', 'save.js', 'audio.js', 'home.js',
         'ui.js', 'wash.js', 'dirt.js', 'carArt.js', 'avatar.js', 'particles.js']

LINES_PER_PAGE = 54
CONTENT_COLS = 80      # code columns after the line-number gutter
GUTTER = 7             # " 1234  "


def char_w(ch):
    return 2 if unicodedata.east_asian_width(ch) in 'WF' else 1


def fold_line(text, cols):
    """把一行折成若干显示行,返回显示行列表(不含行号槽)。"""
    text = text.expandtabs(4)
    out, cur, w = [], '', 0
    for ch in text:
        cw = char_w(ch)
        if w + cw > cols and cur:
            out.append(cur)
            cur, w = '  ', 2  # continuation indent
        cur += ch
        w += cw
    out.append(cur)
    return out


# ---- 拼接全部源码(视觉行) ----
visual = []  # (display_text)
for name in ORDER:
    code = (SRC / name).read_text(encoding='utf-8').rstrip('\n')
    n = code.count('\n') + 1
    visual.append(f'// ==================== src/{name} ({n} 行) ====================')
    for line in code.split('\n'):
        visual.extend(fold_line(line, CONTENT_COLS))

print(f'总视觉行数: {len(visual)}  (每页 {LINES_PER_PAGE} 行, 共约 {len(visual)//LINES_PER_PAGE} 页)')

CSS = '''
@page { size: A4; margin: 0; }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: Menlo, "PingFang SC", monospace; }
.page {
  width: 210mm; height: 297mm;
  page-break-after: always;
  padding: 11mm 13mm 9mm;
  display: flex; flex-direction: column;
}
.page:last-child { page-break-after: auto; }
.hdr {
  display: flex; justify-content: space-between;
  font: bold 10.5pt/1 "PingFang SC", sans-serif;
  border-bottom: 1.5px solid #23374D;
  padding-bottom: 2.2mm; margin-bottom: 3mm;
  color: #23374D;
}
pre {
  flex: 1;
  font: 9pt/1.42 Menlo, "PingFang SC", monospace;
  white-space: pre;
  color: #111;
}
.ftr {
  border-top: 1px solid #999;
  padding-top: 2mm;
  text-align: center;
  font: 9pt/1 "PingFang SC", sans-serif;
  color: #23374D;
}
.ln { color: #8a94a6; }
'''


def render(lines, subtitle, path):
    pages = [lines[i:i + LINES_PER_PAGE] for i in range(0, len(lines), LINES_PER_PAGE)]
    total = len(pages)
    parts = [f'<html><head><meta charset="utf-8"><style>{CSS}</style></head><body>']
    for pi, plines in enumerate(pages):
        rows = []
        for li, text in enumerate(plines):
            n = pi * LINES_PER_PAGE + li + 1
            rows.append(f'<span class="ln">{n:>5}  </span>{html.escape(text)}')
        parts.append(
            f'<div class="page">'
            f'<div class="hdr"><span>疯狂洗车行 V1.0</span><span>{subtitle}</span></div>'
            f'<pre>{chr(10).join(rows)}</pre>'
            f'<div class="ftr">第 {pi + 1} 页 · 共 {total} 页</div>'
            f'</div>')
    parts.append('</body></html>')
    path.write_text(''.join(parts), encoding='utf-8')
    print(f'{path.name}: {total} 页')


need = 30 * LINES_PER_PAGE
render(visual[:need], '源程序(前 30 页)', OUT / 'src-front.html')
render(visual[-need:], '源程序(后 30 页)', OUT / 'src-back.html')
