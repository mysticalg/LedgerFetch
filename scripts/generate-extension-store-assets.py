from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "output" / "chrome-web-store"
ICON_PATH = ROOT / "extension" / "public" / "icons" / "icon-128.png"

BG = "#0c1118"
PANEL = "#161d28"
PANEL_ALT = "#1d2633"
TEXT = "#eef2f7"
MUTED = "#9aa7b8"
ACCENT = "#7dc4ff"
ACCENT_SOFT = "#163149"
BORDER = "#344255"
SUCCESS = "#7dc4ff"
WARNING = "#f6c36a"
WARNING_SOFT = "#3b2b14"


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        ("arialbd.ttf" if bold else "arial.ttf"),
        ("segoeuib.ttf" if bold else "segoeui.ttf"),
    ]
    for name in candidates:
        path = Path("C:/Windows/Fonts") / name
        if path.exists():
            return ImageFont.truetype(str(path), size=size)
    return ImageFont.load_default()


TITLE = load_font(48, bold=True)
SECTION = load_font(28, bold=True)
BODY = load_font(20)
SMALL = load_font(17)
MICRO = load_font(15)
PANEL_TITLE = load_font(21, bold=True)
PANEL_BODY = load_font(15)
PANEL_SMALL = load_font(13)
PANEL_MICRO = load_font(12)


def rounded(draw: ImageDraw.ImageDraw, box, radius=28, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def browser_frame(image: Image.Image, title: str):
    draw = ImageDraw.Draw(image)
    rounded(draw, (60, 52, image.width - 60, image.height - 56), radius=34, fill="#111824", outline=BORDER, width=2)
    rounded(draw, (86, 82, image.width - 86, 126), radius=22, fill="#1a2230")
    draw.ellipse((108, 95, 120, 107), fill="#ff8f82")
    draw.ellipse((132, 95, 144, 107), fill=WARNING)
    draw.ellipse((156, 95, 168, 107), fill=SUCCESS)
    rounded(draw, (210, 90, image.width - 210, 118), radius=16, fill="#0d141d", outline=BORDER)
    draw.text((232, 93), title, fill=MUTED, font=SMALL)


def pill(
    draw: ImageDraw.ImageDraw,
    box,
    label: str,
    fill=PANEL_ALT,
    text=TEXT,
    border=BORDER,
    font=SMALL,
    radius=22,
):
    rounded(draw, box, radius=radius, fill=fill, outline=border)
    bbox = draw.textbbox((0, 0), label, font=font)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    x = box[0] + ((box[2] - box[0]) - width) / 2
    y = box[1] + ((box[3] - box[1]) - height) / 2 - 1
    draw.text((x, y), label, fill=text, font=font)


def title_block(draw: ImageDraw.ImageDraw, x: int, y: int, eyebrow: str, heading: str, body: str, width: int):
    draw.text((x, y), eyebrow.upper(), fill=ACCENT, font=MICRO)
    draw.text((x, y + 34), heading, fill=TEXT, font=TITLE)
    body_box = draw.multiline_textbbox((x, y + 122), body, font=BODY, spacing=8)
    draw.multiline_text((x, y + 122), body, fill=MUTED, font=BODY, spacing=8)
    return body_box[3]


def paste_icon(image: Image.Image, x: int, y: int, size: int):
    icon = Image.open(ICON_PATH).convert("RGBA").resize((size, size))
    image.alpha_composite(icon, (x, y))


def queue_card(
    draw: ImageDraw.ImageDraw,
    box,
    title: str,
    subtitle: str,
    badge: str,
    tone: str = "default",
    active: bool = False,
):
    x1, y1, x2, y2 = box
    fill = "#253142" if active else PANEL_ALT
    outline = "#41739a" if active else BORDER
    rounded(draw, box, radius=16, fill=fill, outline=outline)
    draw.text((x1 + 18, y1 + 14), title, fill=TEXT, font=PANEL_BODY)
    draw.text((x1 + 18, y1 + 36), subtitle, fill=MUTED, font=PANEL_SMALL)

    badge_fill = PANEL_ALT
    badge_text = TEXT
    badge_border = BORDER
    if tone == "warning":
        badge_fill = WARNING_SOFT
        badge_text = WARNING
        badge_border = "#81612f"
    elif tone == "ready":
        badge_fill = ACCENT_SOFT
        badge_text = ACCENT
        badge_border = "#41739a"
    elif tone == "failed":
        badge_fill = "#2c1e23"
        badge_text = "#ff8f82"
        badge_border = "#6f3d47"

    bbox = draw.textbbox((0, 0), badge, font=PANEL_SMALL)
    badge_width = max(58, (bbox[2] - bbox[0]) + 22)
    pill(
        draw,
        (x2 - badge_width - 14, y1 + 12, x2 - 14, y1 + 34),
        badge,
        fill=badge_fill,
        text=badge_text,
        border=badge_border,
        font=PANEL_MICRO,
        radius=10,
    )


def scrollbar(draw: ImageDraw.ImageDraw, track, thumb):
    rounded(draw, track, radius=999, fill="#111925", outline=BORDER)
    rounded(draw, thumb, radius=999, fill="#284a66", outline="#41739a")


def create_small_promo():
    image = Image.new("RGBA", (440, 280), BG)
    draw = ImageDraw.Draw(image)
    draw.ellipse((-40, -50, 190, 160), fill="#17324b")
    draw.ellipse((300, 130, 520, 340), fill="#1f2b3a")
    paste_icon(image, 44, 38, 76)
    draw.text((136, 54), "LedgerFetch", fill=TEXT, font=SECTION)
    draw.text((138, 106), "Invoice capture", fill=MUTED, font=BODY)
    rounded(draw, (34, 174, 406, 238), radius=26, fill=PANEL, outline=BORDER, width=2)
    pill(draw, (54, 190, 196, 222), "Capture", fill=ACCENT_SOFT, text=ACCENT)
    draw.text((218, 194), "Review and sync", fill=TEXT, font=SMALL)
    image.convert("RGB").save(OUT_DIR / "small-promo-440x280.png")


def create_marquee():
    image = Image.new("RGBA", (1400, 560), BG)
    draw = ImageDraw.Draw(image)
    draw.ellipse((-120, -140, 480, 420), fill="#14344e")
    draw.ellipse((960, 180, 1540, 760), fill="#1c2735")
    paste_icon(image, 92, 76, 112)
    title_block(
        draw,
        232,
        86,
        "LedgerFetch",
        "Browser invoice capture,\nready for finance review.",
        "Capture invoice files from supported portals, keep source proof attached,\nand route approved records into exports, QuickBooks, and Xero.",
        560,
    )
    rounded(draw, (780, 84, 1308, 468), radius=34, fill=PANEL, outline=BORDER, width=2)
    rounded(draw, (822, 132, 1266, 184), radius=22, fill=PANEL_ALT)
    draw.text((850, 146), "billing portal", fill=MUTED, font=SMALL)
    rounded(draw, (850, 230, 1238, 312), radius=24, fill=ACCENT_SOFT, outline="#41739a")
    draw.text((884, 256), "Save invoice to LedgerFetch", fill=ACCENT, font=SECTION)
    rounded(draw, (850, 336, 1050, 404), radius=24, fill=PANEL_ALT, outline=BORDER)
    rounded(draw, (1074, 336, 1238, 404), radius=24, fill=PANEL_ALT, outline=BORDER)
    draw.text((878, 360), "Queue", fill=TEXT, font=BODY)
    draw.text((1102, 360), "Sync", fill=TEXT, font=BODY)
    image.convert("RGB").save(OUT_DIR / "marquee-1400x560.png")


def create_capture_overlay():
    image = Image.new("RGBA", (1280, 800), BG)
    draw = ImageDraw.Draw(image)
    browser_frame(image, "https://ledgerfetch.promptshieldapp.co.uk/demo/portal")
    rounded(draw, (120, 156, 1160, 720), radius=28, fill="#101722")
    draw.text((154, 190), "LedgerFetch Demo Services Ltd", fill=TEXT, font=SECTION)
    draw.text((154, 238), "Invoice LF-DEMO-1007", fill=MUTED, font=BODY)
    for index, row in enumerate(
        [
            ("Automated invoice capture workspace trial", "GBP 480.00"),
            ("Review queue analytics and export summary", "GBP 120.00"),
            ("VAT", "GBP 120.00"),
        ]
    ):
        top = 310 + (index * 82)
        rounded(draw, (154, top, 1126, top + 62), radius=18, fill=PANEL, outline=BORDER)
        draw.text((180, top + 16), row[0], fill=TEXT, font=SMALL)
        draw.text((988, top + 16), row[1], fill=TEXT, font=SMALL)
    rounded(draw, (154, 584, 1126, 666), radius=18, fill=ACCENT_SOFT, outline="#41739a")
    draw.text((180, 608), "Total incl. VAT", fill=MUTED, font=BODY)
    draw.text((944, 606), "GBP 720.00", fill=ACCENT, font=SECTION)
    rounded(draw, (864, 648, 1126, 702), radius=16, fill=ACCENT)
    draw.text((896, 664), "Save invoice to LedgerFetch", fill=BG, font=SMALL)
    image.convert("RGB").save(OUT_DIR / "screenshot-1-capture-overlay-1280x800.png")


def create_popup_screenshot():
    image = Image.new("RGBA", (1280, 800), BG)
    draw = ImageDraw.Draw(image)
    browser_frame(image, "billing portal")
    rounded(draw, (118, 156, 1160, 720), radius=28, fill="#101722")
    rounded(draw, (704, 146, 1148, 712), radius=28, fill=PANEL, outline=BORDER, width=2)
    draw.text((734, 182), "LedgerFetch", fill=ACCENT, font=PANEL_MICRO)
    draw.text((734, 206), "PromptShield Finance", fill=TEXT, font=PANEL_TITLE)
    draw.text((734, 238), "dhookster@gmail.com", fill=MUTED, font=PANEL_SMALL)
    rounded(draw, (734, 272, 1118, 316), radius=16, fill="#121a26", outline=BORDER)
    for idx, label in enumerate(["Overview", "Queue", "Controls"]):
        left = 750 + (idx * 120)
        fill = PANEL_ALT if label != "Queue" else ACCENT_SOFT
        text = TEXT if label != "Queue" else ACCENT
        border = BORDER if label != "Queue" else "#41739a"
        pill(
            draw,
            (left, 282, left + 96, 308),
            label,
            fill=fill,
            text=text,
            border=border,
            font=PANEL_SMALL,
            radius=10,
        )
    draw.text((734, 352), "Review queue", fill=ACCENT, font=PANEL_MICRO)
    draw.text((734, 378), "Grouped by status with a fuller queue view", fill=MUTED, font=PANEL_SMALL)
    rounded(draw, (734, 408, 1118, 448), radius=14, fill="#0f1620", outline=BORDER)
    draw.text((754, 420), "Search vendor or invoice", fill=MUTED, font=PANEL_MICRO)
    pill(
        draw,
        (734, 470, 830, 498),
        "Attention",
        fill=ACCENT_SOFT,
        text=ACCENT,
        border="#41739a",
        font=PANEL_SMALL,
        radius=10,
    )
    pill(draw, (840, 470, 908, 498), "Ready", font=PANEL_SMALL, radius=10)
    pill(draw, (918, 470, 992, 498), "Failed", font=PANEL_SMALL, radius=10)
    pill(draw, (1002, 470, 1062, 498), "All", font=PANEL_SMALL, radius=10)
    draw.text((734, 516), "Attention queue", fill=MUTED, font=PANEL_MICRO)
    queue_card(
        draw,
        (734, 534, 1118, 586),
        "Stripe Billing",
        "rcpt_8834   GBP 480.00",
        "Review",
        tone="warning",
        active=True,
    )
    queue_card(
        draw,
        (734, 596, 1118, 648),
        "OpenAI Billing",
        "inv_2091   GBP 132.00",
        "Ready",
        tone="ready",
    )
    draw.text((734, 668), "Inspector", fill=MUTED, font=PANEL_MICRO)
    rounded(draw, (734, 684, 1118, 708), radius=14, fill="#121a26", outline=BORDER)
    draw.text((752, 691), "Stripe Billing  |  CSV  |  due date, tax code  |  09:42", fill=TEXT, font=PANEL_SMALL)
    image.convert("RGB").save(OUT_DIR / "screenshot-2-popup-queue-1280x800.png")


def create_sidepanel_screenshot():
    image = Image.new("RGBA", (1280, 800), BG)
    draw = ImageDraw.Draw(image)
    browser_frame(image, "supported billing portal")
    rounded(draw, (120, 156, 860, 720), radius=28, fill="#101722")
    rounded(draw, (788, 146, 1152, 720), radius=28, fill=PANEL, outline=BORDER, width=2)
    draw.text((820, 182), "LedgerFetch", fill=ACCENT, font=PANEL_MICRO)
    draw.text((820, 206), "Review queue", fill=TEXT, font=PANEL_TITLE)
    draw.text((820, 238), "Search and inspect from the page", fill=MUTED, font=PANEL_SMALL)
    rounded(draw, (820, 274, 1120, 314), radius=14, fill="#0f1620", outline=BORDER)
    draw.text((842, 286), "Search queue", fill=MUTED, font=PANEL_MICRO)
    pill(
        draw,
        (820, 334, 916, 362),
        "Attention",
        fill=ACCENT_SOFT,
        text=ACCENT,
        border="#41739a",
        font=PANEL_SMALL,
        radius=10,
    )
    pill(draw, (926, 334, 986, 362), "All", font=PANEL_SMALL, radius=10)
    pill(draw, (996, 334, 1070, 362), "Ready", font=PANEL_SMALL, radius=10)
    pill(draw, (1080, 334, 1120, 362), "3", font=PANEL_SMALL, radius=10)
    draw.text((820, 392), "Attention queue", fill=MUTED, font=PANEL_MICRO)
    queue_card(
        draw,
        (820, 410, 1120, 466),
        "Stripe Billing",
        "rcpt_8834   GBP 480.00",
        "Review",
        tone="warning",
        active=True,
    )
    queue_card(
        draw,
        (820, 476, 1120, 532),
        "OpenAI Billing",
        "inv_2091   GBP 132.00",
        "Ready",
        tone="ready",
    )
    queue_card(
        draw,
        (820, 542, 1120, 598),
        "AWS Billing",
        "apr-0441   GBP 69.20",
        "Failed",
        tone="failed",
    )
    draw.text((820, 626), "Inspector", fill=MUTED, font=PANEL_MICRO)
    rounded(draw, (820, 644, 1120, 704), radius=16, fill="#121a26", outline=BORDER)
    draw.text((840, 660), "Stripe Billing  |  CSV", fill=TEXT, font=PANEL_BODY)
    draw.text((840, 684), "Flags: due date, tax code", fill=MUTED, font=PANEL_SMALL)
    image.convert("RGB").save(OUT_DIR / "screenshot-3-sidepanel-queue-1280x800.png")


def create_dense_sidepanel_screenshot():
    image = Image.new("RGBA", (1280, 800), BG)
    draw = ImageDraw.Draw(image)
    browser_frame(image, "supported billing portal")
    rounded(draw, (120, 156, 860, 720), radius=28, fill="#101722")
    rounded(draw, (776, 146, 1154, 720), radius=28, fill=PANEL, outline=BORDER, width=2)
    draw.text((806, 182), "LedgerFetch", fill=ACCENT, font=PANEL_MICRO)
    draw.text((806, 206), "Review queue", fill=TEXT, font=PANEL_TITLE)
    draw.text((806, 238), "247 queue items, filtered to attention", fill=MUTED, font=PANEL_SMALL)
    rounded(draw, (806, 272, 1124, 312), radius=14, fill="#0f1620", outline=BORDER)
    draw.text((826, 284), "Search queue", fill=MUTED, font=PANEL_MICRO)
    pill(
        draw,
        (806, 332, 902, 360),
        "Attention",
        fill=ACCENT_SOFT,
        text=ACCENT,
        border="#41739a",
        font=PANEL_SMALL,
        radius=10,
    )
    pill(draw, (912, 332, 972, 360), "All", font=PANEL_SMALL, radius=10)
    pill(draw, (982, 332, 1056, 360), "Ready", font=PANEL_SMALL, radius=10)
    pill(draw, (1066, 332, 1124, 360), "247", font=PANEL_SMALL, radius=10)
    draw.text((806, 390), "Visible rows", fill=MUTED, font=PANEL_MICRO)

    dense_rows = [
        ("Stripe Billing", "rcpt_8834   GBP 480.00", "Review", "warning", True),
        ("OpenAI Billing", "inv_2091   GBP 132.00", "Ready", "ready", False),
        ("AWS Billing", "apr-0441   GBP 69.20", "Failed", "failed", False),
        ("HubSpot", "inv_1188   GBP 204.00", "Review", "warning", False),
        ("Notion", "apr-3102   GBP 36.50", "Ready", "ready", False),
    ]

    top = 408
    for title, subtitle, badge, tone, active in dense_rows:
        queue_card(draw, (806, top, 1110, top + 50), title, subtitle, badge, tone=tone, active=active)
        top += 58

    scrollbar(draw, (1118, 408, 1128, 690), (1118, 446, 1128, 550))
    draw.text((806, 700), "The list scrolls inside the queue panel.", fill=MUTED, font=PANEL_MICRO)
    image.convert("RGB").save(OUT_DIR / "screenshot-5-sidepanel-queue-large-1280x800.png")


def create_options_screenshot():
    image = Image.new("RGBA", (1280, 800), BG)
    draw = ImageDraw.Draw(image)
    rounded(draw, (92, 74, 1188, 726), radius=34, fill="#101722", outline=BORDER, width=2)
    draw.text((136, 118), "Options", fill=ACCENT, font=MICRO)
    draw.text((136, 156), "Configure landing views, density, and queue defaults.", fill=TEXT, font=SECTION)
    rounded(draw, (136, 232, 640, 426), radius=28, fill=PANEL, outline=BORDER)
    rounded(draw, (664, 232, 1144, 426), radius=28, fill=PANEL, outline=BORDER)
    rounded(draw, (136, 446, 640, 676), radius=28, fill=PANEL, outline=BORDER)
    rounded(draw, (664, 446, 1144, 676), radius=28, fill=PANEL, outline=BORDER)
    draw.text((166, 266), "Display", fill=ACCENT, font=MICRO)
    draw.text((166, 296), "Comfortable density", fill=TEXT, font=BODY)
    pill(draw, (166, 342, 310, 376), "Show amounts", fill=ACCENT_SOFT, text=ACCENT, border="#41739a")
    pill(draw, (324, 342, 494, 376), "Show disclosure", fill=ACCENT_SOFT, text=ACCENT, border="#41739a")
    draw.text((694, 266), "Navigation", fill=ACCENT, font=MICRO)
    draw.text((694, 296), "Popup: Overview  |  Side panel: Queue", fill=TEXT, font=BODY)
    pill(draw, (694, 342, 810, 376), "Overview", fill=ACCENT_SOFT, text=ACCENT, border="#41739a")
    pill(draw, (824, 342, 916, 376), "Queue")
    pill(draw, (930, 342, 1042, 376), "Controls")
    draw.text((166, 480), "Queue defaults", fill=ACCENT, font=MICRO)
    draw.text((166, 510), "Grouping: Status  |  Focus: Attention", fill=TEXT, font=BODY)
    pill(draw, (166, 554, 334, 588), "Group by status", fill=ACCENT_SOFT, text=ACCENT, border="#41739a")
    pill(draw, (348, 554, 474, 588), "Attention", fill=ACCENT_SOFT, text=ACCENT, border="#41739a")
    draw.text((694, 480), "Connector controls", fill=ACCENT, font=MICRO)
    for idx, name in enumerate(["OpenAI Billing", "Stripe Billing", "AWS Billing"]):
        top = 520 + (idx * 48)
        rounded(draw, (694, top, 1116, top + 36), radius=14, fill=PANEL_ALT, outline=BORDER)
        draw.text((714, top + 7), name, fill=TEXT, font=MICRO)
        rounded(draw, (1036, top + 6, 1098, top + 30), radius=12, fill=ACCENT_SOFT, outline="#41739a")
        draw.ellipse((1068, top + 8, 1092, top + 28), fill=ACCENT)
    image.convert("RGB").save(OUT_DIR / "screenshot-4-options-controls-1280x800.png")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    create_small_promo()
    create_marquee()
    create_capture_overlay()
    create_popup_screenshot()
    create_sidepanel_screenshot()
    create_dense_sidepanel_screenshot()
    create_options_screenshot()
    manifest = {
        "generated": [
            "small-promo-440x280.png",
            "marquee-1400x560.png",
            "screenshot-1-capture-overlay-1280x800.png",
            "screenshot-2-popup-queue-1280x800.png",
            "screenshot-3-sidepanel-queue-1280x800.png",
            "screenshot-5-sidepanel-queue-large-1280x800.png",
            "screenshot-4-options-controls-1280x800.png",
        ]
    }
    (OUT_DIR / "asset-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Generated Chrome Web Store assets in {OUT_DIR}")


if __name__ == "__main__":
    main()
