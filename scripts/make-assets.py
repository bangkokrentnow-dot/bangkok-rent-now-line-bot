#!/usr/bin/env python3
"""Brand images for LINE Flex cards and the 6-button rich menu."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "public" / "assets"
ROOT.mkdir(parents=True, exist_ok=True)

CREAM = (246, 240, 230, 255)
PAPER = (255, 250, 243, 255)
BROWN = (62, 38, 28, 255)
GOLD = (196, 161, 90, 255)
GOLD_DEEP = (138, 106, 47, 255)


def font(path: str, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    file = Path(path)
    if file.exists():
        return ImageFont.truetype(str(file), size)
    return ImageFont.load_default()


SANS = "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
THAI = "/usr/share/fonts/truetype/noto/NotoSansThai-Regular.ttf"
MY = "/usr/share/fonts/truetype/noto/NotoSansMyanmar-Regular.ttf"


def hero() -> None:
    image = Image.new("RGBA", (1200, 540), CREAM)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 1200, 18), fill=GOLD)
    draw.rectangle((0, 522, 1200, 540), fill=BROWN)
    draw.rounded_rectangle((70, 90, 250, 270), radius=28, fill=GOLD)
    draw.ellipse((108, 128, 212, 232), outline=BROWN, width=8)
    draw.rectangle((148, 188, 172, 250), fill=BROWN)
    draw.text((300, 150), "BANGKOK RENT NOW", font=font(SANS_BOLD, 64), fill=BROWN)
    draw.text((300, 240), "Condo rentals  ·  posted rooms only", font=font(SANS, 32), fill=GOLD_DEEP)
    draw.text((300, 310), "ကွန်ဒို ငှားရမ်းခြင်း", font=font(MY, 36), fill=BROWN)
    image.convert("RGB").save(ROOT / "card-hero.png", "PNG")


def rich_menu() -> None:
    width, height = 2500, 1686
    image = Image.new("RGBA", (width, height), CREAM)
    draw = ImageDraw.Draw(image)
    cells = [
        ("Find a room", "หาห้อง", "အခန်းရှာ"),
        ("Book viewing", "จองเข้าชม", "ချိန်းကြည့်"),
        ("Contact", "ติดต่อ", "ဆက်သွယ်"),
        ("TM30", "ทีเอ็ม 30", "TM30"),
        ("Repairs", "ซ่อม", "ပြင်ဆင်"),
        ("Lease", "สัญญา", "စာချုပ်"),
    ]
    cols = [36, 870, 1704]
    widths = [800, 800, 760]
    for index, (en, th, my) in enumerate(cells):
        col, row = index % 3, index // 3
        x, y = cols[col], 40 + row * 820
        w, h = widths[col], 780
        draw.rounded_rectangle((x, y, x + w, y + h), radius=36, fill=PAPER, outline=GOLD, width=6)
        draw.rounded_rectangle((x, y, x + w, y + 18), radius=8, fill=GOLD)
        draw.ellipse((x + w / 2 - 70, y + 150, x + w / 2 + 70, y + 290), outline=GOLD_DEEP, width=8)
        draw.text((x + 40, y + 360), en, font=font(SANS_BOLD, 64), fill=BROWN)
        draw.text((x + 40, y + 460), th, font=font(THAI, 48), fill=GOLD_DEEP)
        draw.text((x + 40, y + 540), my, font=font(MY, 42), fill=BROWN)
    image.convert("RGB").save(ROOT / "richmenu.png", "PNG")


if __name__ == "__main__":
    hero()
    rich_menu()
    print(ROOT)
