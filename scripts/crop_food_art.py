"""Crop the 4 3x2 editorial food illustration sheets into individual centered 360x240 JPEGs."""

import os
from PIL import Image, ImageChops

BRAIN = "/Users/shalioner/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ef58e180-c9fd-4b37-bcdd-217972c34d91"
OUT_DIR = "/Users/shalioner/.t3/projects/x5/public/assets/x5/food"
os.makedirs(OUT_DIR, exist_ok=True)

SHEETS = [
    (
        "food_sheet_1_seamless_1796144192110.jpg",
        ["tvorog_ok.jpg", "tvorog_bad.jpg", "egg_ok.jpg", "egg_crack.jpg", "flour_ok.jpg", "flour_bad.jpg"],
    ),
    (
        "food_sheet_2_1796144193915.jpg",
        ["mush_ok.jpg", "mush_bad.jpg", "cream_ok.jpg", "cream_bad.jpg", "chicken_ok.jpg", "chicken_bad.jpg"],
    ),
    (
        "food_sheet_3_clean_1796144188684.jpg",
        ["apple_ok.jpg", "apple_bad.jpg", "cheese_ok.jpg", "cheese_bad.jpg", "tomato_ok.jpg", "tomato_bad.jpg"],
    ),
    (
        "food_sheet_4_clean_1796144199005.jpg",
        ["egg_rotten.jpg", "dish_syrniki.jpg", "dish_pasta.jpg", "dish_charlotte.jpg", "dish_omelette.jpg", "chef_accent.jpg"],
    ),
]

TARGET_W, TARGET_H = 360, 240
BG = (250, 249, 245)


def trim_and_fit(cell: Image.Image) -> Image.Image:
    rgb = cell.convert("RGB")
    bg_color = rgb.getpixel((4, 4))
    bg = Image.new("RGB", rgb.size, bg_color)
    diff = ImageChops.difference(rgb, bg)
    # Threshold faint studio paper noise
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
        cw, ch = w / 3.0, h / 2.0
        for idx, out_name in enumerate(names):
            col = idx % 3
            row = idx // 3
            # Slight 2% interior margin inside cell to ensure adjacent cell shadows don't bleed
            mx = int(cw * 0.02)
            my = int(ch * 0.02)
            box = (int(col * cw) + mx, int(row * ch) + my, int((col + 1) * cw) - mx, int((row + 1) * ch) - my)
            cell = img.crop(box)
            out_img = trim_and_fit(cell)
            out_path = os.path.join(OUT_DIR, out_name)
            out_img.save(out_path, "JPEG", quality=90)
            count += 1
    print(f"Cropped and saved {count} food images into {OUT_DIR}")


if __name__ == "__main__":
    main()
