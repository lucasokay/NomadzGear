#!/usr/bin/env python3
"""
Batch-remove backgrounds from product mockups using rembg (u2net).
Reads all PNGs in /app/public/products/real/ and writes back with transparent bg.
Also creates a subtle drop-shadow for premium ecommerce feel.
"""
import os, sys, io, time
from PIL import Image, ImageFilter
from rembg import remove, new_session

SRC_DIR = "/app/public/products/real"
BACKUP_DIR = "/app/public/products/real_originals"
os.makedirs(BACKUP_DIR, exist_ok=True)

# Use u2netp (smaller/faster) model - good quality for apparel
session = new_session("u2netp")

def add_soft_shadow(img: Image.Image) -> Image.Image:
    """Composite the transparent product onto a subtle shadow for depth."""
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    w, h = img.size
    # Blur the alpha to make a shadow
    alpha = img.split()[-1]
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    shadow_alpha = alpha.copy().filter(ImageFilter.GaussianBlur(radius=8))
    # Darken shadow
    shadow_pixels = Image.new("L", (w, h), 0)
    for x in range(0):
        pass
    shadow.putalpha(shadow_alpha.point(lambda p: min(int(p * 0.35), 90)))
    # Offset shadow down/right slightly by pasting on new canvas
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.paste(shadow, (4, 8), shadow)
    canvas.alpha_composite(img)
    return canvas

def process_file(path: str):
    name = os.path.basename(path)
    backup = os.path.join(BACKUP_DIR, name)
    # Back up original once
    if not os.path.exists(backup):
        with open(path, "rb") as f, open(backup, "wb") as g:
            g.write(f.read())
    with open(backup, "rb") as f:
        data = f.read()
    out_bytes = remove(data, session=session, alpha_matting=False)
    img = Image.open(io.BytesIO(out_bytes)).convert("RGBA")
    # Add shadow for depth
    img = add_soft_shadow(img)
    img.save(path, "PNG", optimize=True)
    return path

def main():
    files = sorted([f for f in os.listdir(SRC_DIR) if f.endswith(".png") and not f.endswith(".orig.png")])
    print(f"Processing {len(files)} files with u2netp model...")
    t0 = time.time()
    for i, f in enumerate(files, 1):
        p = os.path.join(SRC_DIR, f)
        try:
            process_file(p)
            print(f"  [{i}/{len(files)}] {f}")
        except Exception as e:
            print(f"  [{i}/{len(files)}] FAIL {f}: {e}")
    print(f"Done in {time.time()-t0:.1f}s")

if __name__ == "__main__":
    main()
