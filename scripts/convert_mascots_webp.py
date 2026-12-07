#!/usr/bin/env python3
"""Convert selected X5 mascot RGBA PNG renders from art/ into optimized WebP copies.

Reads 8 source files from art/mascots/vibe-v1/final/<squirrel|hedgehog>/
without modifying art/ and writes transparent WebP assets (384x480, <=40 KB each)
into public/assets/mascots/.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_ROOT = ROOT / "art" / "mascots" / "vibe-v1" / "final"
OUT_DIR = ROOT / "public" / "assets" / "mascots"

TARGET_WIDTH = 384
TARGET_HEIGHT = 480
MAX_BYTES = 40 * 1024

ASSETS = [
    ("squirrel/squirrel_neutral_front_rgba.png", "squirrel-neutral-front.webp"),
    ("squirrel/squirrel_neutral_34_rgba.png", "squirrel-neutral-34.webp"),
    ("squirrel/squirrel_pose_jump_wave_front_rgba.png", "squirrel-jump-wave.webp"),
    ("squirrel/squirrel_pose_hand_heart_front_rgba.png", "squirrel-hand-heart.webp"),
    ("hedgehog/hedgehog_neutral_front_rgba.png", "hedgehog-neutral-front.webp"),
    ("hedgehog/hedgehog_neutral_34_rgba.png", "hedgehog-neutral-34.webp"),
    ("hedgehog/hedgehog_pose_jump_wave_front_rgba.png", "hedgehog-jump-wave.webp"),
    ("hedgehog/hedgehog_pose_hand_heart_front_rgba.png", "hedgehog-hand-heart.webp"),
]


def compute_shared_crop(paths: list[Path]) -> tuple[int, int, int, int]:
    """Compute a unified 4:5 crop box enclosing all poses with comfortable margin."""
    min_x, min_y = 10**9, 10**9
    max_x, max_y = 0, 0
    src_w, src_h = 0, 0
    for p in paths:
        with Image.open(p) as im:
            src_w, src_h = im.size
            bbox = im.getbbox()
            if bbox:
                min_x = min(min_x, bbox[0])
                min_y = min(min_y, bbox[1])
                max_x = max(max_x, bbox[2])
                max_y = max(max_y, bbox[3])

    pad = 24
    min_x = max(0, min_x - pad)
    min_y = max(0, min_y - pad)
    max_x = min(src_w, max_x + pad)
    max_y = min(src_h, max_y + pad)

    w = max_x - min_x
    h = max_y - min_y
    target_ratio = TARGET_WIDTH / TARGET_HEIGHT  # 0.8

    if w / h > target_ratio:
        new_h = int(round(w / target_ratio))
        delta = new_h - h
        min_y = max(0, min_y - delta // 2)
        max_y = min(src_h, min_y + new_h)
        min_y = max(0, max_y - new_h)
    else:
        new_w = int(round(h * target_ratio))
        delta = new_w - w
        min_x = max(0, min_x - delta // 2)
        max_x = min(src_w, min_x + new_w)
        min_x = max(0, max_x - new_w)

    return (min_x, min_y, max_x, max_y)


def encode_webp(png_path: Path, out_path: Path, cwebp_bin: str | None) -> int:
    if cwebp_bin:
        for q in (84, 80, 76, 72, 68, 62):
            subprocess.run(
                [
                    cwebp_bin,
                    "-q",
                    str(q),
                    "-alpha_q",
                    "92",
                    "-m",
                    "6",
                    "-mt",
                    "-quiet",
                    str(png_path),
                    "-o",
                    str(out_path),
                ],
                check=True,
            )
            size = out_path.stat().st_size
            if size <= MAX_BYTES:
                return size
        return out_path.stat().st_size

    with Image.open(png_path) as im:
        for q in (84, 78, 72, 66):
            im.save(out_path, format="WEBP", quality=q, method=6)
            size = out_path.stat().st_size
            if size <= MAX_BYTES:
                return size
        return out_path.stat().st_size


def main() -> None:
    src_paths = [SRC_ROOT / rel for rel, _ in ASSETS]
    missing = [p for p in src_paths if not p.exists()]
    if missing:
        raise SystemExit(f"Missing source files: {missing}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    crop_box = compute_shared_crop(src_paths)
    cwebp_bin = shutil.which("cwebp")
    print(f"Shared crop box: {crop_box}, target: {TARGET_WIDTH}x{TARGET_HEIGHT}, encoder: {cwebp_bin or 'Pillow'}")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for rel, out_name in ASSETS:
            src_path = SRC_ROOT / rel
            out_path = OUT_DIR / out_name
            tmp_png = tmp_dir / f"{out_name}.png"
            with Image.open(src_path) as im:
                rgba = im.convert("RGBA")
                cropped = rgba.crop(crop_box)
                resized = cropped.resize((TARGET_WIDTH, TARGET_HEIGHT), Image.Resampling.LANCZOS)
                resized.save(tmp_png, format="PNG")
            size = encode_webp(tmp_png, out_path, cwebp_bin)
            status = "OK" if size <= MAX_BYTES else "OVER_LIMIT"
            print(f"  {out_name:32s} {size / 1024:6.1f} KB  [{status}]")
            if size > MAX_BYTES:
                raise SystemExit(f"{out_name} exceeded {MAX_BYTES} bytes ({size})")


if __name__ == "__main__":
    main()
