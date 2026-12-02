"""Create the pre-blurred variants of the shared deterministic scenes."""
import argparse
from pathlib import Path
from PIL import Image, ImageFilter

p = argparse.ArgumentParser()
p.add_argument('source', type=Path)
p.add_argument('destination', type=Path)
args = p.parse_args()
args.destination.mkdir(parents=True, exist_ok=True)
for name in ('hd', '4k'):
    with Image.open(args.source / f'{name}.png') as image:
        image.filter(ImageFilter.GaussianBlur(radius=15)).save(args.destination / f'{name}-blur.png', compress_level=3)
