"""Crop the 2x2 raw and burnt dish outcome sheets into 360x240 centered JPEGs."""

import os
from PIL import Image, ImageChops

BRAIN = "/Users/shalioner/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ef58e180-c9fd-4b37-bcdd-217972c34d91"
OUT_DIR = "/Users/shalioner/.t3/projects/x5/public/assets/x5/food"
os.makedirs(OUT_DIR, exist_ok=True)

SHEETS = [
    (
        "dish_outcomes_raw_sheet_1796147029042.jpg",
        ["dish_syrniki_raw.jpg", "dish_pasta_raw.jpg", "dish_charlotte_raw.jpg", "dish_omelette_raw.jpg"],
    ),
    (
        "dish_outcomes_burnt_sheet_1796147003006.jpg",
        ["dish_syrniki_burnt.jpg", "dish_pasta_burnt.jpg", "dish_charlotte_burnt.jpg", "dish_omelette_burnt.jpg"],
    ),
]

TARGET_W, TARGET_H = 360, 240


def trim_and_fit(cell: Image.Image) -> Image.Image:
    rgb = cell.convert("RGB")
    bg_color = rgb.getpixel((4, 4))
    bg = Image.new("RGB", rgb.size, bg_color)
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.point(lambda p: 255 if p > 18 else 0).getbbox()
    if bbox:
        pad = 10
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(rgb.width, bbox[2] + pad)
        y1 = min(rgb.height, bbox[3] + pad)
        subject = rgb.crop((x0, y0, x1, y1))
    else:
        subject = rgb

    canvas = Image.new("RGB", (TARGET_W, TARGET_H), bg_color)
    max_w = int(TARGET_W * 0.90)
    max_h = int(TARGET_H * 0.88)
    scale = min(max_w / max(1, subject.width), max_h / max(1, subject.height))
    nw = max(1, int(round(subject.width * scale)))
    nh = max(1, int(round(subject.height * scale)))
    resized = subject.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((TARGET_W - nw) // 2, (TARGET_H - nh) // 2))
    return canvas


def main():
    count = 0
    for fname, names in SHEETS:
        src_path = os.path.join(BRAIN, fname)
        img = Image.open(src_path)
        w, h = img.size
        cw, ch = w / 2.0, h / 2.0
        for idx, out_name in enumerate(names):
            col = idx % 2
            row = idx // 2
            mx = int(cw * 0.02)
            my = int(ch * 0.02)
            box = (int(col * cw) + mx, int(row * ch) + my, int((col + 1) * cw) - mx, int((row + 1) * ch) - my)
            cell = img.crop(box)
            out_img = trim_and_fit(cell)
            out_path = os.path.join(OUT_DIR, out_name)
            out_img.save(out_path, "JPEG", quality=90)
            count += 1
    print(f"Cropped and saved {count} outcome images into {OUT_DIR}")


if __name__ == "__main__":
    main()
