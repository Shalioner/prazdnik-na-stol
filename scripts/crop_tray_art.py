"""Crop the 3 top-down supermarket tray illustration sheets into centered 540x360 JPEGs."""

import os
from PIL import Image, ImageChops

BRAIN = "/Users/shalioner/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ef58e180-c9fd-4b37-bcdd-217972c34d91"
OUT_DIR = "/Users/shalioner/.t3/projects/x5/public/assets/x5/food"
os.makedirs(OUT_DIR, exist_ok=True)

TARGET_W, TARGET_H = 540, 360

SHEETS = [
    (
        "tray_sheet_1_1796145392512.jpg",
        2, 2,
        ["tray_chicken_spot.jpg", "tray_eggs_one_crack.jpg", "tray_eggs_speckled.jpg", "tray_tvorog_bulge.jpg"],
    ),
    (
        "tray_sheet_2_jpg_1796145394425.jpg",
        2, 2,
        ["tray_mushrooms_peat.jpg", "tray_cream_flakes.jpg", "tray_flour_web.jpg", "tray_apples_mold_spot.jpg"],
    ),
    (
        "tray_sheet_3_jpg_1796145422916.jpg",
        2, 1,
        ["tray_cheese_corner_mold.jpg", "tray_tomatoes_one_burst.jpg"],
    ),
]


def trim_and_center(cell: Image.Image) -> Image.Image:
    rgb = cell.convert("RGB")
    # Sample bottom/corner counter tone so faint studio paper variation doesn't leave a rectangle
    bg_color = rgb.getpixel((10, 10))
    bg = Image.new("RGB", rgb.size, bg_color)
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.point(lambda p: 255 if p > 28 else 0).getbbox()
    if bbox:
        pad = 14
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(rgb.width, bbox[2] + pad)
        y1 = min(rgb.height, bbox[3] + pad)
        subject = rgb.crop((x0, y0, x1, y1))
    else:
        subject = rgb

    canvas = Image.new("RGB", (TARGET_W, TARGET_H), bg_color)
    max_w = int(TARGET_W * 0.90)
    max_h = int(TARGET_H * 0.90)
    scale = min(max_w / max(1, subject.width), max_h / max(1, subject.height))
    nw = max(1, int(round(subject.width * scale)))
    nh = max(1, int(round(subject.height * scale)))
    resized = subject.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((TARGET_W - nw) // 2, (TARGET_H - nh) // 2))
    return canvas


def main():
    count = 0
    for fname, cols, rows, names in SHEETS:
        src_path = os.path.join(BRAIN, fname)
        img = Image.open(src_path)
        w, h = img.size
        cw, ch = w / cols, h / rows
        for idx, out_name in enumerate(names):
            col = idx % cols
            row = idx // cols
            # Trim 2.5% inner margin around each grid cell so center hairline divider is 100% excluded
            mx = int(cw * 0.025)
            my = int(ch * 0.025)
            box = (int(col * cw) + mx, int(row * ch) + my, int((col + 1) * cw) - mx, int((row + 1) * ch) - my)
            out_img = trim_and_center(img.crop(box))
            out_path = os.path.join(OUT_DIR, out_name)
            out_img.save(out_path, "JPEG", quality=92)
            count += 1
    print(f"Cropped and saved {count} tray images into {OUT_DIR}")


if __name__ == "__main__":
    main()
