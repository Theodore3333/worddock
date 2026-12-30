#!/usr/bin/env python3
"""Generate WordDock app, tray and browser-extension icons.

Run from the project root: python3 scripts/gen_icons.py
The script intentionally depends only on Pillow.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
EXT_ICONS = ROOT / "extension" / "icons"

GREEN_TOP = (54, 107, 82, 255)
GREEN_BOTTOM = (29, 66, 51, 255)
CREAM = (245, 238, 221, 255)
TAN = (229, 213, 179, 255)
CORAL = (216, 119, 82, 255)


def vertical_gradient(width: int, height: int) -> Image.Image:
    strip = Image.new("RGBA", (1, height))
    pixels = strip.load()
    for y in range(height):
        t = y / max(1, height - 1)
        pixels[0, y] = tuple(
            int(GREEN_TOP[i] + (GREEN_BOTTOM[i] - GREEN_TOP[i]) * t)
            for i in range(4)
        )
    return strip.resize((width, height), Image.Resampling.BILINEAR)


def rounded_mask(width: int, height: int, inset: float, radius: float) -> Image.Image:
    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        [inset, inset, width - inset - 1, height - inset - 1],
        radius=radius,
        fill=255,
    )
    return mask


def render_icon(size: int, *, inset_ratio: float = 0.035) -> Image.Image:
    ss = 8 if size <= 32 else 4 if size <= 256 else 2
    work = size * ss
    inset = inset_ratio * work
    radius = 0.235 * work

    mask = rounded_mask(work, work, inset, radius)
    image = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    image.paste(vertical_gradient(work, work), (0, 0), mask)

    highlight = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    hd = ImageDraw.Draw(highlight)
    hd.ellipse(
        [
            -0.25 * work,
            -0.38 * work,
            0.85 * work,
            0.35 * work,
        ],
        fill=(255, 255, 255, 20),
    )
    _, _, _, alpha = highlight.split()
    highlight.putalpha(ImageChops.multiply(alpha, mask))
    image.alpha_composite(highlight)

    draw = ImageDraw.Draw(image, "RGBA")
    detailed = size > 32

    if detailed:
        # three rows of "text"
        for y0, frac_w, opacity in (
            (0.255, 0.335, 238),
            (0.405, 0.235, 198),
            (0.555, 0.335, 158),
        ):
            draw.rounded_rectangle(
                [
                    0.205 * work,
                    y0 * work,
                    (0.205 + frac_w) * work,
                    (y0 + 0.075) * work,
                ],
                radius=0.038 * work,
                fill=(*CREAM[:3], opacity),
            )
    else:
        # two bolder rows survive downscaling to 16-32 px
        for y0, frac_w, opacity in ((0.285, 0.335, 238), (0.465, 0.245, 205)):
            draw.rounded_rectangle(
                [
                    0.195 * work,
                    y0 * work,
                    (0.195 + frac_w) * work,
                    (y0 + 0.125) * work,
                ],
                radius=0.062 * work,
                fill=(*CREAM[:3], opacity),
            )

    # docked side panel / bookmark ribbon
    draw.rounded_rectangle(
        [
            0.625 * work,
            0.14 * work,
            0.795 * work,
            0.86 * work,
        ],
        radius=0.085 * work,
        fill=TAN,
    )
    dot_y = 0.30 if detailed else 0.33
    draw.ellipse(
        [
            0.665 * work,
            dot_y * work,
            0.755 * work,
            (dot_y + 0.09) * work,
        ],
        fill=CORAL,
    )

    # subtle inner edge
    edge = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    ed.rounded_rectangle(
        [inset, inset, work - inset - 1, work - inset - 1],
        radius=radius,
        outline=(255, 255, 255, 30),
        width=max(1, int(0.007 * work)),
    )
    image.alpha_composite(edge)

    result = image.resize((size, size), Image.Resampling.LANCZOS)
    if size <= 32:
        result = result.filter(ImageFilterUnsharp())
    return result


def ImageFilterUnsharp() -> Image.Image:
    from PIL import ImageFilter

    return ImageFilter.UnsharpMask(radius=0.6, percent=55, threshold=1)


def render_tray_template(size: int) -> Image.Image:
    """A monochrome template: three short lines plus a docked bookmark bar."""
    ss = 8
    work = size * ss
    image = Image.new("RGBA", (work, work), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    black = (0, 0, 0, 255)

    if size <= 16:
        rows = ((0.30, 0.36), (0.54, 0.26))
    else:
        rows = ((0.22, 0.36), (0.42, 0.26), (0.62, 0.36))

    for y0, width_fraction in rows:
        draw.rounded_rectangle(
            [
                0.12 * work,
                y0 * work,
                (0.12 + width_fraction) * work,
                (y0 + 0.13) * work,
            ],
            radius=0.065 * work,
            fill=black,
        )

    draw.rounded_rectangle(
        [
            0.64 * work,
            0.12 * work,
            0.88 * work,
            0.88 * work,
        ],
        radius=0.08 * work,
        fill=black,
    )
    draw.ellipse(
        [
            0.69 * work,
            0.24 * work,
            0.83 * work,
            0.38 * work,
        ],
        fill=(0, 0, 0, 0),
    )

    return image.resize((size, size), Image.Resampling.LANCZOS)


def save_icons() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    EXT_ICONS.mkdir(parents=True, exist_ok=True)

    # App icon (1024 PNG) and a 512 convenience copy.
    icon1024 = render_icon(1024)
    icon1024.save(ASSETS / "icon.png")
    icon1024.resize((512, 512), Image.Resampling.LANCZOS).save(ASSETS / "icon-512.png")

    # Extension icons.
    for size in (16, 32, 48, 128):
        render_icon(size, inset_ratio=0.02).save(EXT_ICONS / f"icon{size}.png")

    # Tray icons.
    render_tray_template(16).save(ASSETS / "trayTemplate.png")
    render_tray_template(32).save(ASSETS / "trayTemplate@2x.png")
    render_icon(32, inset_ratio=0.02).save(ASSETS / "tray.png")

    # macOS .icns via iconutil when it is available.
    iconutil = shutil.which("iconutil")
    if iconutil:
        iconset = ASSETS / "icon.iconset"
        if iconset.exists():
            shutil.rmtree(iconset)
        iconset.mkdir()
        specs = [
            ("icon_16x16.png", 16),
            ("icon_16x16@2x.png", 32),
            ("icon_32x32.png", 32),
            ("icon_32x32@2x.png", 64),
            ("icon_128x128.png", 128),
            ("icon_128x128@2x.png", 256),
            ("icon_256x256.png", 256),
            ("icon_256x256@2x.png", 512),
            ("icon_512x512.png", 512),
            ("icon_512x512@2x.png", 1024),
        ]
        for filename, size in specs:
            source = render_icon(size)
            source.save(iconset / filename)
        subprocess.run(
            [iconutil, "-c", "icns", str(iconset), "-o", str(ASSETS / "icon.icns")],
            check=True,
        )
        shutil.rmtree(iconset)
        print("created icon.icns")

    print("icons written:")
    for path in sorted(list(ASSETS.glob("*.png")) + list(ASSETS.glob("*.icns")) + list(EXT_ICONS.glob("*.png"))):
        print(" ", path.relative_to(ROOT))


if __name__ == "__main__":
    save_icons()
