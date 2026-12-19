"""Generate the placeholder icon, adaptive icon layers, splash and favicon (original, simple).

Run: python3 scripts/generate-assets.py   (needs Pillow). Replace with real artwork before release.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "assets"
INK = (12, 15, 33, 255)
INK_DEEP = (7, 9, 20, 255)
INDIGO = (58, 63, 184, 255)
AMBER = (242, 169, 59, 255)
CYAN = (69, 212, 232, 255)
ROSE = (240, 108, 139, 255)
FONT = "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"


def font(size):
    try:
        return ImageFont.truetype(FONT, size)
    except OSError:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", size)


def glow_bg(size, transparent=False):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0) if transparent else INK_DEEP)
    if not transparent:
        g = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        d = ImageDraw.Draw(g)
        r = int(size * 0.45)
        d.ellipse((size // 2 - r, int(size * 0.32) - r, size // 2 + r, int(size * 0.32) + r), fill=INDIGO)
        g = g.filter(ImageFilter.GaussianBlur(size * 0.18))
        img = Image.alpha_composite(img, g)
    return img


def mark(img, scale=1.0):
    size = img.width
    d = ImageDraw.Draw(img)
    s = int(size * 0.56 * scale)
    x0, y0 = (size - s) // 2, (size - s) // 2
    rad = int(s * 0.26)
    d.rounded_rectangle((x0, y0, x0 + s, y0 + s), radius=rad, fill=INK, outline=AMBER, width=max(4, int(s * 0.05)))
    f = font(int(s * 0.42))
    text = "MX"
    bbox = d.textbbox((0, 0), text, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text((size / 2 - tw / 2 - bbox[0], size / 2 - th / 2 - bbox[1] - s * 0.04), text, font=f, fill=AMBER)
    # three team dots: core / studio / tech
    dot = max(3, int(s * 0.055))
    cy = y0 + int(s * 0.78)
    for i, col in enumerate((AMBER, ROSE, CYAN)):
        cx = size // 2 + (i - 1) * dot * 3
        d.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=col)
    return img


def main():
    OUT.mkdir(exist_ok=True)
    mark(glow_bg(1024)).convert("RGB").save(OUT / "icon.png")
    Image.new("RGBA", (1024, 1024), INK_DEEP).save(OUT / "android-icon-background.png")
    mark(glow_bg(1024, transparent=True), scale=0.8).save(OUT / "android-icon-foreground.png")
    mono = mark(glow_bg(1024, transparent=True), scale=0.8)
    alpha = mono.split()[3]
    Image.merge("RGBA", (alpha.point(lambda _: 255),) * 3 + (alpha,)).save(OUT / "android-icon-monochrome.png")
    mark(glow_bg(1024, transparent=True), scale=1.0).save(OUT / "splash-icon.png")
    mark(glow_bg(196)).resize((48, 48), Image.LANCZOS).save(OUT / "favicon.png")
    # notification icon: white silhouette on transparent (Android requirement)
    n = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    dn = ImageDraw.Draw(n)
    dn.rounded_rectangle((8, 8, 88, 88), radius=22, outline=(255, 255, 255, 255), width=8)
    f = font(36)
    b = dn.textbbox((0, 0), "MX", font=f)
    dn.text((48 - (b[2] - b[0]) / 2 - b[0], 48 - (b[3] - b[1]) / 2 - b[1]), "MX", font=f, fill=(255, 255, 255, 255))
    n.save(OUT / "notification-icon.png")
    print("assets written to", OUT)


if __name__ == "__main__":
    main()
