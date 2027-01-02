"""Draws the logo: our own Porter in white with amber boxes, on TeeverHub's blue. `npm run logo`; needs the same as trucks.py.

Writes every icon of the site and of the driver app, and the small truck beside the wordmark. Where a phone allows one
colour only (notifications, Android's themed icons) the Porter stands from the side, drawn flat from the same measures.
"""
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageDraw

import truckkit
import trucks

ROOT = Path(__file__).resolve().parent.parent.parent
APP, SITE = ROOT / "driver/assets", ROOT / "web"
LIGHT, DEEP = (47, 104, 232), (22, 62, 166)  # around the brand's #1d4fc4
SIZE = 1400


def render(shadow):
    bpy.context.scene.objects["Plane"].hide_render = not shadow
    with tempfile.NamedTemporaryFile(suffix=".png") as f:
        bpy.context.scene.render.filepath = f.name
        bpy.ops.render.render(write_still=True)
        return Image.open(f.name).convert("RGBA")


def porter():
    """The truck with its shadow, the truck alone, and the box around the truck alone."""
    truckkit.CARTON = ("#ffab0f", "#ffb92e", "#ff9f00")
    trucks.TRUCKS["porter"] = lambda: {**trucks.porter("#f6f8fa", "#c3cad4", "#dfe4ea"), "tall": 1.45}
    _, rig, camera = trucks.build("porter", True)
    tilt, far = math.radians(13), 11.5
    rig.rotation_euler = (0, 0, math.radians(143) - math.pi / 2)
    camera.data.type, camera.data.lens = "PERSP", 62
    camera.location = (0, -far * math.cos(tilt), 0.95 + far * math.sin(tilt))
    camera.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    for o in bpy.context.scene.objects:
        if o.type == "LIGHT":  # higher than over the map, for a short shadow
            o.rotation_euler = (math.radians(12), math.radians(-14), 0)
    scene = bpy.context.scene
    scene.render.threads_mode = "AUTO"
    scene.cycles.samples = 48
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    alone = render(False)
    return render(True), alone, alone.getchannel("A").point(lambda a: 255 * (a > 128)).getbbox()


def placed(picture, box, size, wide, down=0.0):
    """The truck `wide` of the picture's width, in the middle."""
    k = size * wide / (box[2] - box[0])
    left, top = size / 2 - k * (box[0] + box[2]) / 2, size * (0.5 + down) - k * (box[1] + box[3]) / 2
    return picture.convert("RGBa").transform((size * 2, size * 2), Image.AFFINE, (0.5 / k, 0, -left / k, 0, 0.5 / k, -top / k), Image.BICUBIC).resize((size, size), Image.LANCZOS).convert("RGBA") if k > 0.5 else \
        placed(picture, box, size * 4, wide, down).convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")


def sky(size):
    """The blue, lighter behind the truck."""
    y, x = np.mgrid[0:size, 0:size] / size
    t = np.clip(np.hypot(x - 0.42, y - 0.3) / 0.85, 0, 1)[..., None]
    return Image.fromarray((np.array(LIGHT) * (1 - t) + np.array(DEEP) * t).round().astype(np.uint8), "RGB").convert("RGBA")


def icon(picture, box, size, wide, down=0.0, corner=0.0):
    out = sky(size)
    out.alpha_composite(placed(picture, box, size, wide, down))
    if corner:
        mask = Image.new("L", (size * 4, size * 4))
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), corner * size * 4, 255)
        out.putalpha(mask.resize((size, size), Image.LANCZOS))
        return out
    return out.convert("RGB")


def flat(size, wide):
    """The loaded Porter from its right side, white on nothing."""
    big = size * 4
    k = big * wide / 5.155
    mask = Image.new("L", (big, big))
    d = ImageDraw.Draw(mask)
    at = lambda points: [(big / 2 + (2.5775 - x) * k, big / 2 + (1.12 - z) * k) for x, z in points]
    shape = lambda points, on=255: d.polygon(at(points), fill=on)

    def disc(x, z, r, on):
        (a, b), = at([(x, z)])
        d.ellipse((a - r * k, b - r * k, a + r * k, b + r * k), fill=on)

    shape([(0, 0.36), (0, 0.72), (0.12, 1.02), (0.3, 1.24), (0.86, 1.86), (1.02, 1.97), (2.0, 1.97), (2.1, 1.86), (2.1, 0.36)])
    shape([(0.56, 1.27), (0.98, 1.74), (1.1, 1.78), (1.66, 1.78), (1.66, 1.27)], 0)
    shape([(2.25, 0.55), (2.25, 1.14), (5.155, 1.14), (5.155, 0.55)])
    shape([(2.4, 1.28), (2.4, 1.95), (3.62, 1.95), (3.62, 1.28)])
    shape([(3.76, 1.28), (3.76, 2.2), (5.0, 2.2), (5.0, 1.28)])
    for x in (1.24, 3.98):
        disc(x, 0.42, 0.55, 0)
        disc(x, 0.42, 0.42, 255)
        disc(x, 0.42, 0.15, 0)
    out = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


def main():
    full, alone, box = porter()
    icon(full, box, 1024, 0.84).save(APP / "icon.png", optimize=True)
    # Android cuts its own shape out of these two and keeps only the middle 61% safe.
    placed(full, box, 1024, 0.55).save(APP / "icon-foreground.png", optimize=True)
    sky(1024).convert("RGB").save(APP / "icon-background.png", optimize=True)
    flat(1024, 0.54).save(APP / "icon-one-colour.png", optimize=True)
    flat(96, 0.96).save(APP / "notification.png", optimize=True)
    for size in (192, 512):
        icon(full, box, size, 0.84, corner=0.22).save(SITE / f"public/icon-{size}.png", optimize=True)
    icon(full, box, 512, 0.7).save(SITE / "public/icon-maskable-512.png", optimize=True)
    icon(full, box, 180, 0.84).save(SITE / "app/apple-icon.png", optimize=True)
    icon(alone, box, 96, 0.94, corner=0.2).save(SITE / "app/icon.png", optimize=True)
    mark = alone.crop(box)
    mark = mark.convert("RGBa").resize((240, round(240 * mark.height / mark.width)), Image.LANCZOS).convert("RGBA")
    for folder in (APP, SITE / "public"):
        mark.save(folder / "logo.webp", quality=90, method=6)
    print("drawn", mark.size)


if __name__ == "__main__":
    main()
