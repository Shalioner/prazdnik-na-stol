#!/usr/bin/env python3
"""Compress oversized static JPEG textures/backgrounds for fast mobile WebGL loading."""

from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ASSETS_DIR = ROOT / "public" / "assets" / "x5"

TARGETS = [
    ("x5_window_day.jpg", 1024, 82),
    ("x5_window_sunset.jpg", 1024, 82),
    ("x5_window_night.jpg", 1024, 82),
    ("x5_oak_veneer.jpg", 512, 82),
    ("x5_apartment_bg.jpg", 1024, 80),
    ("x5_cozy_evening_bg.jpg", 1024, 80),
    ("x5_bathroom_bg.jpg", 1024, 80),
    ("x5_bathroom_starter.jpg", 1024, 80),
]


def optimize_with_pil(path: Path, max_dim: int, quality: int) -> None:
    from PIL import Image

    with Image.open(path) as img:
        img = img.convert("RGB")
        w, h = img.size
        scale = min(1.0, max_dim / max(w, h))
        if scale < 1.0:
            new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
            img = img.resize(new_size, Image.Resampling.LANCZOS)
        tmp = path.with_suffix(".tmp.jpg")
        img.save(tmp, format="JPEG", quality=quality, optimize=True, progressive=True)
        shutil.move(str(tmp), str(path))


def optimize_with_sips(path: Path, max_dim: int, quality: int) -> None:
    tmp = path.with_suffix(".tmp.jpg")
    subprocess.run(
        [
            "sips",
            "-Z",
            str(max_dim),
            "-s",
            "format",
            "jpeg",
            "-s",
            "formatOptions",
            str(quality),
            str(path),
            "--out",
            str(tmp),
        ],
        check=True,
        capture_output=True,
    )
    shutil.move(str(tmp), str(path))


def main() -> int:
    try:
        import PIL  # noqa: F401
        backend = "PIL"
    except ImportError:
        backend = "sips"

    total_before = 0
    total_after = 0
    print(f"Using image optimization backend: {backend}")

    for filename, max_dim, quality in TARGETS:
        path = ASSETS_DIR / filename
        if not path.exists():
            print(f"[SKIP] Missing {path}")
            continue
        before = path.stat().st_size
        total_before += before
        if backend == "PIL":
            optimize_with_pil(path, max_dim, quality)
        else:
            optimize_with_sips(path, max_dim, quality)
        after = path.stat().st_size
        total_after += after
        pct = ((before - after) / before * 100.0) if before else 0.0
        print(f"[OK] {filename}: {before / 1024:.1f} KB -> {after / 1024:.1f} KB (-{pct:.1f}%)")

    saved = total_before - total_after
    print(
        f"Total: {total_before / (1024 * 1024):.2f} MB -> {total_after / (1024 * 1024):.2f} MB "
        f"(saved {saved / (1024 * 1024):.2f} MB)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
