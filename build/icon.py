# 아이콘 만들기: python build/icon.py  ->  app/ui/icon.png, build/icon.ico
import cairosvg, io
from PIL import Image
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b363e"/><stop offset="1" stop-color="#161b1f"/></linearGradient></defs>
<rect x="8" y="8" width="240" height="240" rx="54" fill="url(#g)"/><g fill="none" stroke="#46545e" stroke-width="9" stroke-linejoin="round"><path d="M40 184 128 142l88 42-88 42z" fill="#263038"/><path d="M84 163l88 42M172 163l-88 42"/></g>
<path d="M128 36 188 172 128 140 68 172z" fill="#2f9bff" stroke="#fff" stroke-width="11" stroke-linejoin="round"/></svg>'''
png = lambda n: Image.open(io.BytesIO(cairosvg.svg2png(svg.encode(), output_width=n, output_height=n))).convert('RGBA')
png(256).save('app/ui/icon.png'); a = png(256); a.save('build/icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)], append_images=[png(s) for s in (16, 24, 32, 48, 64, 128)])
