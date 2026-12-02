"""Generate synthetic test images locally; no downloaded wallpapers or fonts."""

import argparse
import hashlib
import json
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, __version__


def scene(width, height, seed):
    rng = Random(seed)
    image = Image.new('RGB', (width, height))
    draw = ImageDraw.Draw(image)
    for y in range(height):
        draw.line((0, y, width, y), fill=(20 + 185*y//height, 48 + 140*y//height, 124 + 80*y//height))
    # Soft gradients, high-contrast edges, fine texture and flat areas stress different encoders.
    for layer in range(3):
        ridge = [(x, int(height*(0.45 + layer*0.14)) + rng.randrange(-height//12, height//12))
                 for x in range(0, width + width//20, width//20)]
        draw.polygon([*ridge, (width, height), (0, height)], fill=(52-layer*12, 100-layer*18, 115-layer*20))
    for _ in range(width*height//160):
        x, y = rng.randrange(width), rng.randrange(height*4//5, height)
        tone = rng.randrange(36, 80)
        draw.line((x, y, x + width//960, y), fill=(tone-12, tone+18, tone+12))
    return image


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', required=True, type=Path)
    p.add_argument('--sizes', nargs='+', choices=['hd', '4k', '8k'], default=['hd', '4k', '8k'])
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    sizes = {'hd': (1920, 1080), '4k': (3840, 2160), '8k': (7680, 4320)}
    rows = []
    for name in args.sizes:
        width, height = sizes[name]
        dest = args.out / (name + '.png')
        with scene(width, height, 742) as image:
            image.save(dest, compress_level=3)
        with dest.open('rb') as f:
            rows.append(dict(file=dest.name, width=width, height=height, bytes=dest.stat().st_size,
                             sha256=hashlib.file_digest(f, 'sha256').hexdigest()))
    print(json.dumps(dict(seed=742, pillow=__version__, images=rows), indent=2))
