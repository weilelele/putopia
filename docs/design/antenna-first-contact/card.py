"""Build the English A7 review proof. Run with Python 3 + ReportLab."""
from pathlib import Path
import sys
from urllib.parse import parse_qs, urlsplit

from reportlab.graphics.barcode import qrencoder
from reportlab.lib.colors import HexColor
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / "output/pdf"
CARD_URL = "https://www.multiverseco.org/a?from=card"
FRONTS = ("interference", "frequency", "bands")
INK, PAPER, ORANGE = map(HexColor, ("#080C20", "#F5F5F5", "#E35205"))
W, H, BLEED = 74, 105, 3
SAFE = 6


def label(page, text, y, size=10, *, x=None, bold=False, color=INK):
    font = "CourierBold" if bold else "CourierRegular"
    width = pdfmetrics.stringWidth(text, font, size) / mm
    if x is None:
        x = (W - width) / 2
    assert size >= 9 and x >= SAFE and x + width <= W - SAFE, (text, x, width)
    page.setFillColor(color)
    page.setFont(font, size)
    page.drawString(x * mm, (H - y) * mm, text)


def face(page, color):
    page.saveState()
    page.translate(BLEED * mm, BLEED * mm)
    page.setFillColor(color)
    page.rect(-BLEED * mm, -BLEED * mm, (W + 2 * BLEED) * mm,
              (H + 2 * BLEED) * mm, stroke=0, fill=1)


def asset(page, file, top, width):
    image = ImageReader(str(ROOT / "public/assets" / file))
    w, h = image.getSize()
    height = width * h / w
    page.drawImage(image, (W - width) * mm / 2, (H - top - height) * mm,
                   width * mm, height * mm, mask="auto")


def code(page, data, top, side):
    qr = qrencoder.QRCode(None, qrencoder.QRErrorCorrectLevel.M)
    qr.addData(data)
    qr.make()
    cells = qr.getModuleCount()
    unit = side * mm / (cells + 8)
    left = (W - side) * mm / 2 + 4 * unit
    upper = (H - top) * mm - 4 * unit
    # Emit a compound vector path with a four-module quiet zone on each edge.
    page.setFillColor(INK)
    path = page.beginPath()
    for row in range(cells):
        start = None
        for col in range(cells + 1):
            if col < cells and qr.isDark(row, col):
                if start is None:
                    start = col
            elif start is not None:
                path.rect(left + start * unit, upper - (row + 1) * unit,
                          (col - start) * unit, unit)
                start = None
    page.drawPath(path, stroke=0, fill=1)
    print(f"QR {cells} x {cells}, module {unit / mm:.3f} mm, preview only")


def front(page, plate):
    face(page, INK)
    page.saveState()
    # Keep the complete circular impression inside the cut line with a 7 mm margin.
    mask = page.beginPath()
    mask.circle(W * mm / 2, (H - 45) * mm, 30 * mm)
    page.clipPath(mask, stroke=0, fill=0)
    asset(page, f"antenna-archive/{plate}.png", 5, 66)
    page.restoreState()
    asset(page, "vi-wordmark.png", 86, 22)
    page.restoreState()
    page.showPage()


def back(page, preview):
    face(page, INK)
    asset(page, "vi-icon.png", 10, 17)
    label(page, "The static isn’t empty.", 33, 12, color=PAPER)
    side = 31
    page.setFillColor(PAPER)
    page.rect((W - side) / 2 * mm, (H - 41 - side) * mm,
              side * mm, side * mm, stroke=0, fill=1)
    code(page, preview, top=41, side=side)
    label(page, "Scan to open the archive", 81, 10, bold=True, color=ORANGE)
    label(page, "in the app or on the web.", 85.5, 10, color=PAPER)
    label(page, "Or hold your phone near", 93, 9, color=PAPER)
    label(page, "the Antenna.", 97, 9, color=PAPER)
    page.restoreState()
    page.showPage()


def build(preview):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for weight in ("Regular", "Bold"):
        file = ROOT / f"src/assets/fonts/CourierPrime-{weight.lower()}.ttf"
        pdfmetrics.registerFont(TTFont("Courier" + weight, str(file)))
    media = ((W + 2 * BLEED) * mm, (H + 2 * BLEED) * mm)
    trim = tuple(n * mm for n in (BLEED, BLEED, W + BLEED, H + BLEED))
    name = "card-link" if preview == CARD_URL else "web-preview"
    page = Canvas(str(OUTPUT / f"antenna-a7-{name}.pdf"), pagesize=media, trimBox=trim, cropBox=trim,
                  bleedBox=(0, 0, *media), invariant=1, lang="en", pageCompression=1,
                  initialFontName="CourierRegular", pdfVersion=(1, 4))
    page.setTitle("Antenna for Multiverse Console | A7 proof only")
    page.setAuthor("Multiverse Collective")
    for plate in FRONTS:
        front(page, plate)
        back(page, preview)
    page.save()


if __name__ == "__main__":
    # Preview URLs stay in local proofs. Never commit temporary access parameters.
    url = sys.stdin.readline().strip() if "--preview" in sys.argv else CARD_URL
    parsed = urlsplit(url)
    query = parse_qs(parsed.query)
    if (parsed.scheme != "https" or parsed.path != "/a" or not parsed.hostname
            or query.get("from") != ["card"] or "v" in query):
        raise SystemExit("Supply a verified common /a?from=card HTTPS link.")
    build(url)
