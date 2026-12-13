#!/usr/bin/env python3
"""توليد أيقونات PNG الخاصة بأرشيف ناظم الغزالي من ملفات SVG."""
from pathlib import Path
import sys

try:
    import cairosvg
    from PIL import Image
except ImportError:
    print('ثبّت المتطلبات أولاً: python -m pip install cairosvg pillow')
    raise SystemExit(1)

ROOT = Path(__file__).resolve().parent

def render(svg_name: str, png_name: str, size: int) -> None:
    cairosvg.svg2png(
        url=str(ROOT / svg_name),
        write_to=str(ROOT / png_name),
        output_width=size,
        output_height=size,
    )
    print(f'تم إنشاء {png_name} ({size}×{size})')

render('icon.svg', 'icon-192.png', 192)
render('icon.svg', 'icon-512.png', 512)
render('icon-maskable.svg', 'icon-maskable-512.png', 512)
render('icon.svg', '_apple-source.png', 180)
with Image.open(ROOT / '_apple-source.png') as image:
    image.convert('RGBA').save(ROOT / 'apple-touch-icon.png', optimize=True)
(ROOT / '_apple-source.png').unlink(missing_ok=True)
print('اكتمل توليد الأيقونات.')
