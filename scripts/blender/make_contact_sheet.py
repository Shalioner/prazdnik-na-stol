#!/usr/bin/env python3
"""Assemble art/mascots/vibe-v1/contact_sheet.png from all 40 mascot renders
(Squirrel + Hedgehog, dark reflective studio + RGBA transparent over checkerboard).
Keeps output under 4.5 MB so npm run check:ip (5 MB cap) passes cleanly.
"""

import os
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_ROOT = os.path.join(REPO_ROOT, "art", "mascots", "vibe-v1")

SHOTS = [
    ("neutral_front", "Neutral Front"),
    ("neutral_34", "Neutral 3/4"),
    ("neutral_side", "Neutral Side"),
    ("neutral_back", "Neutral Back"),
    ("pose_arms_crossed_front", "Crossed Front"),
    ("pose_arms_crossed_back", "Crossed Back"),
    ("pose_jump_wave_front", "Jump Wave Front"),
    ("pose_jump_wave_back", "Jump Wave Back"),
    ("pose_hand_heart_front", "Hand Heart Front"),
    ("pose_hand_heart_back", "Hand Heart Back"),
]


def make_checkerboard(w, h, cell=14):
    img = Image.new("RGB", (w, h), (38, 44, 42))
    px = img.load()
    for y in range(h):
        cy = y // cell
        for x in range(w):
            if ((x // cell) + cy) % 2 == 0:
                px[x, y] = (54, 62, 59)
    return img


def load_font(size):
    for p in (
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def main():
    cell_w, cell_h = 260, 325
    pad = 12
    label_h = 24
    header_h = 46
    row_title_h = 30
    cols = 10

    rows_spec = [
        ("SQUIRREL — DARK REFLECTIVE STUDIO (1280x1600)", "squirrel", "dark", "dark"),
        ("SQUIRREL — TRANSPARENT RGBA CUTOUT (1280x1600)", "squirrel", "transparent", "rgba"),
        ("HEDGEHOG — DARK REFLECTIVE STUDIO (1280x1600)", "hedgehog", "dark", "dark"),
        ("HEDGEHOG — TRANSPARENT RGBA CUTOUT (1280x1600)", "hedgehog", "transparent", "rgba"),
    ]

    total_w = pad + cols * (cell_w + pad)
    total_h = header_h + pad + len(rows_spec) * (row_title_h + cell_h + label_h + pad * 2)

    sheet = Image.new("RGB", (total_w, total_h), (12, 18, 15))
    draw = ImageDraw.Draw(sheet)
    f_title = load_font(22)
    f_row = load_font(16)
    f_lbl = load_font(13)

    draw.text(
        (pad, 12),
        "X5 Charity (БФ «Выручаем») — Vibe v1 Mascots Contact Sheet (Squirrel & Hedgehog · Blender 5.3 Cycles · 40 Renders)",
        fill=(232, 245, 224),
        font=f_title,
    )

    checker = make_checkerboard(cell_w, cell_h, cell=14)
    y_cursor = header_h + pad

    for row_title, char_name, subdir, suffix in rows_spec:
        draw.text((pad, y_cursor + 4), row_title, fill=(155, 228, 38), font=f_row)
        y_cursor += row_title_h
        for idx, (shot_key, shot_label) in enumerate(SHOTS):
            x = pad + idx * (cell_w + pad)
            fpath = os.path.join(OUT_ROOT, char_name, subdir, f"{char_name}_{shot_key}_{suffix}.png")
            if os.path.exists(fpath):
                im = Image.open(fpath).convert("RGBA")
                im.thumbnail((cell_w, cell_h), Image.Resampling.LANCZOS)
                if suffix == "rgba":
                    tile = checker.copy()
                    tile.paste(im, ((cell_w - im.width) // 2, (cell_h - im.height) // 2), im)
                else:
                    tile = Image.new("RGB", (cell_w, cell_h), (8, 14, 11))
                    tile.paste(im.convert("RGB"), ((cell_w - im.width) // 2, (cell_h - im.height) // 2))
                sheet.paste(tile, (x, y_cursor))
                draw.rectangle([x, y_cursor, x + cell_w - 1, y_cursor + cell_h - 1], outline=(42, 66, 50), width=1)
            else:
                draw.rectangle([x, y_cursor, x + cell_w - 1, y_cursor + cell_h - 1], fill=(35, 20, 20), outline=(140, 40, 40), width=1)
                draw.text((x + 12, y_cursor + cell_h // 2), "MISSING", fill=(255, 120, 120), font=f_lbl)
            draw.text((x + 4, y_cursor + cell_h + 4), shot_label, fill=(205, 215, 208), font=f_lbl)
        y_cursor += cell_h + label_h + pad * 2

    out_path = os.path.join(OUT_ROOT, "contact_sheet.png")
    sheet.save(out_path, format="PNG", optimize=True)
    size_mb = os.path.getsize(out_path) / (1024 * 1024)
    print(f"CONTACT_SHEET_SAVED {out_path} ({sheet.width}x{sheet.height}, {size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
