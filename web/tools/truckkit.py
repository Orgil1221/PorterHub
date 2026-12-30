"""The parts the trucks in trucks.py are built from, on top of Blender.

Lengths are in metres. x runs backwards from the front bumper, y to the truck's left, z up from the road,
as read off a side view of the real truck. Blender itself gets -x, so that the truck looks along +x.
"""
import math

import bmesh
import bpy
import numpy as np
from PIL import Image, ImageDraw

DETAIL = 420  # pixels per metre of the painted skins


def rgb(h):
    return tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))


def linear(h):
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (v / 255 for v in rgb(h)))


def shade(h, k):
    return "#%02x%02x%02x" % tuple(min(255, max(0, round(c * k))) for c in rgb(h))


def smooth(keys, count):
    """Rows of numbers through the given rows, without overshoot; the first column is how far along each row is."""
    keys = np.array(keys, float)
    t = np.concatenate([[0], np.cumsum(np.hypot(np.diff(keys[:, 0]), np.diff(keys[:, 1])) + 1e-6)])
    at = np.unique(np.concatenate([np.linspace(0, t[-1], count), t]))
    out = np.empty((len(at), keys.shape[1]))
    h = np.diff(t)
    for c in range(keys.shape[1]):
        d = np.diff(keys[:, c]) / h
        m = np.concatenate([[d[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], [d[-1]]])
        i = np.clip(np.searchsorted(t, at, "right") - 1, 0, len(h) - 1)
        s = (at - t[i]) / h[i]
        out[:, c] = (
            (2 * s**3 - 3 * s**2 + 1) * keys[i, c] + (s**3 - 2 * s**2 + s) * h[i] * m[i]
            + (3 * s**2 - 2 * s**3) * keys[i + 1, c] + (s**3 - s**2) * h[i] * m[i + 1]
        )
    return out


_materials = {}


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _materials.clear()
    _covers.clear()


def material(color, rough=0.45, metal=0.0, coat=0.0, glow=0.0):
    key = (color, rough, metal, coat, glow)
    if key not in _materials:
        m = bpy.data.materials.new("m")
        m.use_nodes = True
        p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*linear(color), 1)
        p.inputs["Roughness"].default_value = rough
        p.inputs["Metallic"].default_value = metal
        p.inputs["Coat Weight"].default_value = coat
        if glow:
            p.inputs["Emission Color"].default_value = (*linear(color), 1)
            p.inputs["Emission Strength"].default_value = glow
        _materials[key] = m
    return _materials[key]


RUBBER = ("#1b1c1f", 0.85)
BLACK = ("#1c1e22", 0.6)
FRAME = ("#26282d", 0.7)
CHROME = ("#d5d9de", 0.22, 0.9)
STEEL = ("#9aa1a9", 0.45, 0.5)
GLASS = "#10161d"
LAMP = "#e9eef3"
AMBER = "#f08a1c"
RED = "#c4231c"


class Skin:
    """A picture painted on a surface seen flat from the front, the side or the back, in metres."""

    def __init__(self, left, right, low, high, body, rough=0.3):
        self.box = (left, right, low, high)
        size = (int((right - left) * DETAIL), int((high - low) * DETAIL))
        self.color = Image.new("RGB", size, rgb(body))
        self.rough = Image.new("L", size, int(rough * 255))
        self.body = body

    def at(self, points):
        left, _, _, high = self.box
        return [((a - left) * DETAIL, (high - z) * DETAIL) for a, z in points]

    def poly(self, points, color, rough=0.3, edge=None, width=0.012):
        p = self.at(points)
        ImageDraw.Draw(self.color).polygon(p, fill=rgb(color))
        ImageDraw.Draw(self.rough).polygon(p, fill=int(rough * 255))
        if edge:
            self.line(points + points[:1], edge, width)

    def line(self, points, color=None, width=0.01):
        ImageDraw.Draw(self.color).line(self.at(points), fill=rgb(color or shade(self.body, 0.38)), width=max(1, round(width * DETAIL)), joint="curve")

    def ellipse(self, a, z, ra, rz, color, rough=0.3):
        (x0, y0), (x1, y1) = self.at([(a - ra, z + rz), (a + ra, z - rz)])
        ImageDraw.Draw(self.color).ellipse((x0, y0, x1, y1), fill=rgb(color))
        ImageDraw.Draw(self.rough).ellipse((x0, y0, x1, y1), fill=int(rough * 255))

    def both(self, what, points, *args, **options):
        """The same on the left and the right of a front or back view."""
        for s in (1, -1):
            getattr(self, what)([(s * a, z) for a, z in points], *args, **options)

    def uv(self, a, z):
        left, right, low, high = self.box
        return ((a - left) / (right - left), (z - low) / (high - low))

    def material(self, coat=0.15):
        m = bpy.data.materials.new("skin")
        m.use_nodes = True
        nodes, links = m.node_tree.nodes, m.node_tree.links
        p = nodes["Principled BSDF"]
        p.inputs["Coat Weight"].default_value = coat
        p.inputs["Coat Roughness"].default_value = 0.08
        for picture, socket, space in ((self.color, "Base Color", "sRGB"), (self.rough.convert("RGB"), "Roughness", "Non-Color")):
            image = bpy.data.images.new("skin", *picture.size)
            image.colorspace_settings.name = space
            pixels = np.ones((picture.size[1], picture.size[0], 4), np.float32)
            pixels[..., :3] = np.asarray(picture, np.float32)[::-1] / 255
            image.pixels.foreach_set(pixels.ravel())
            image.pack()
            node = nodes.new("ShaderNodeTexImage")
            node.image = image
            node.extension = "EXTEND"
            links.new(node.outputs["Color"], p.inputs[socket])
        return m


def mesh(points, faces, materials, pick=None, uv=None, bevel=0.0, soft=None):
    """Adds an object. `pick(centre, normal)` gives a face's material, `uv(index, point)` the place in its picture."""
    data = bpy.data.meshes.new("part")
    data.from_pydata([(-x, y, z) for x, y, z in points], [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if pick:
        layer = bm.loops.layers.uv.new("uv")
        for f in bm.faces:
            f.normal_update()
            c, n = f.calc_center_median(), f.normal
            f.material_index = pick((-c.x, c.y, c.z), (-n.x, n.y, n.z))
            if uv:
                for loop in f.loops:
                    q = loop.vert.co
                    loop[layer].uv = uv(f.material_index, (-q.x, q.y, q.z))
    if soft is not None:
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < soft
    bm.to_mesh(data)
    bm.free()
    o = bpy.data.objects.new("part", data)
    for m in materials:
        data.materials.append(material(*m) if isinstance(m, tuple) else m)
    bpy.context.scene.collection.objects.link(o)
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, 2, "ANGLE"
    return o


def prism(outline, y0, y1, mat, bevel=0.0):
    """A side outline [(x, z)...] pushed across the truck."""
    n = len(outline)
    points = [(x, y, z) for y in (y0, y1) for x, z in outline]
    faces = [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return mesh(points, faces, [mat], bevel=bevel)


def box(x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
    return prism([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], y0, y1, mat, bevel)


def across(outline, x0, x1, mat, bevel=0.0):
    """An outline seen from the front [(y, z)...] pushed along the truck."""
    n = len(outline)
    points = [(x, y, z) for x in (x0, x1) for y, z in outline]
    faces = [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return mesh(points, faces, [mat], bevel=bevel)


def both(make):
    for s in (1, -1):
        make(s)


def tube(path, radius, mat, sides=8):
    path = [np.array(p, float) for p in path]
    points, faces = [], []
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        a = np.cross(d, (0, 0, 1) if abs(d[2]) < 0.9 else (0, 1, 0))
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        points += [tuple(p + radius * (math.cos(t) * a + math.sin(t) * b)) for t in np.linspace(0, 2 * math.pi, sides, False)]
    for i in range(len(path) - 1):
        faces += [[i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k] for k in range(sides)]
    faces += [list(range(sides)), list(range(len(points) - sides, len(points)))]
    return mesh(points, faces, [mat], soft=0.9)


def section(x_front, x_back, half, deep, wide, bow, back):
    """Half of a shell seen from above, from the middle of its front round to the middle of its back."""
    flat = half - wide
    points = [(x_front + bow * (y / half) ** 2, y) for y in np.linspace(0, flat, 14)]
    start = points[-1][0]
    points += [(start + deep * (1 - math.cos(t)), flat + wide * math.sin(t)) for t in np.linspace(0, math.pi / 2, 14)[1:]]
    points += [(x, half) for x in np.linspace(start + deep, x_back - back, 24)[1:]]
    points += [(x_back - back * (1 - math.sin(t)), half - back * (1 - math.cos(t))) for t in np.linspace(0, math.pi / 2, 7)[1:]]
    points += [(x_back, y) for y in np.linspace(half - back, 0, 5)[1:]]
    return points


def shell(stations, front, side, rear, rows=90, arches=(), turn=0.72):
    """A cab or a bumper from its level sections, bottom to top:
    (z, x of the front, x of the back, half width, how deep and how wide the front corners are, bow of the front, back corner).
    The three skins are pictures as seen from the front, the side and the back. `arches`: (x, z, radius) cut out for wheels."""
    points, faces = [], []
    levels = smooth(stations, rows)
    ring = 0
    for z, x_front, x_back, half, deep, wide, bow, back in levels:
        right = section(x_front, x_back, half, deep, wide, bow, back)
        loop = right + [(x, -y) for x, y in right[-2:0:-1]]
        ring = len(loop)
        points += [(x, y, z) for x, y in loop]
    for r in range(len(levels) - 1):
        for k in range(ring):
            n = (k + 1) % ring
            faces.append([r * ring + k, r * ring + n, (r + 1) * ring + n, (r + 1) * ring + k])
    faces += [list(range(ring)), list(range(len(points) - ring, len(points)))]

    def pick(_, n):
        if abs(n[1]) > turn:
            return 1
        return 0 if n[0] < 0 else 2

    def uv(i, p):
        return side.uv(p[0], p[2]) if i == 1 else (front if i == 0 else rear).uv(p[1], p[2])

    o = mesh(points, faces, [front.material(), side.material(), rear.material()], pick, uv, soft=0.6)
    for x, z, r in arches:
        cutter = prism([(x + r * math.cos(t), z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 48, False)], -3, 3, BLACK)
        b = o.modifiers.new("arch", "BOOLEAN")
        b.operation, b.object, b.solver, b.material_mode = "DIFFERENCE", cutter, "EXACT", "TRANSFER"
        cutter.hide_render = True
    return o


def arch(x, z, r, y, mat, start=0, end=180, thick=0.022, out=0.012):
    """The raised lip around a wheel opening."""
    path = [(x + r * math.cos(t), y + math.copysign(out, y), z + r * math.sin(t)) for t in np.radians(np.linspace(start, end, 30))]
    return tube(path, thick, mat)


def lathe(x, z, profile, mat, faces=48):
    """A profile [(y, radius)...] turned about the axle."""
    n = len(profile)
    points = [(x + r * math.cos(t), y, z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, faces, False) for y, r in profile]
    quads = [[i * n + k, i * n + k + 1, ((i + 1) % faces) * n + k + 1, ((i + 1) % faces) * n + k] for i in range(faces) for k in range(n - 1)]
    return mesh(points, quads, [mat], soft=0.7)


_covers = {}


def _cover(kind):
    """The face of a wheel as a picture: `cover` a silver hub cap, `steel` a pressed steel disc, `dish` the deep rear wheel of a pair."""
    size = 256
    im = Image.new("RGB", (size, size), rgb("#b9bec5" if kind != "white" else "#e8eaec"))
    d = ImageDraw.Draw(im)
    c = size / 2

    def dot(angle, radius, r, color):
        x, y = c + math.cos(angle) * radius * c, c + math.sin(angle) * radius * c
        d.ellipse((x - r * c, y - r * c, x + r * c, y + r * c), fill=rgb(color))

    if kind == "cover":
        for i in range(8):
            t = i * math.pi / 4
            for k in np.linspace(0.4, 0.74, 12):
                dot(t, k, 0.05 + 0.1 * math.sin((k - 0.36) / 0.42 * math.pi), "#33363b")
        d.ellipse((c * 0.02, c * 0.02, c * 1.98, c * 1.98), outline=rgb("#8d939b"), width=9)
        dot(0, 0, 0.2, "#d9dde1")
    else:
        d.ellipse((c * 0.03, c * 0.03, c * 1.97, c * 1.97), outline=rgb("#8b9097"), width=10)
        for i in range(8 if kind == "steel" else 10):
            dot(i * 2 * math.pi / (8 if kind == "steel" else 10), 0.72, 0.1, "#2b2d31")
        dot(0, 0, 0.44, "#8f959c")
        for i in range(8):
            dot(i * math.pi / 4 + 0.2, 0.36, 0.045, "#4a4e54")
        dot(0, 0, 0.24, "#5d6269" if kind == "dish" else "#3b3e43")
    return im


def _cover_material(kind):
    if kind not in _covers or _covers[kind].name not in bpy.data.materials:
        s = Skin(-1, 1, -1, 1, "#ffffff", 0.35)
        s.color = _cover(kind)
        s.rough = Image.new("L", s.color.size, 90)
        m = s.material(0)
        m.name = f"cover-{kind}"
        _covers[kind] = m
    return _covers[kind]


def wheel(x, side, outer, r, width, rim=0.62, face="cover", pair=False):
    """`outer`: how far the outside of the tyre is from the middle. `pair`: two tyres side by side, with a dished face."""
    s = side
    for k in range(2 if pair else 1):
        y = outer - k * (width + 0.03)
        w = width
        lathe(x, r, [(s * (y - w), r * rim), (s * (y - w), r * 0.93), (s * (y - w * 0.88), r), (s * (y - w * 0.12), r), (s * y, r * 0.93), (s * (y + 0.004), r * 0.8), (s * y, r * rim)], RUBBER)
        lathe(x, r, [(s * (y - 0.001), r * rim * 1.02), (s * (y - 0.02), r * rim * 0.96), (s * (y - w * 0.8), r * rim * 0.9)], CHROME if k == 0 else BLACK)
    depth = outer - (width * 0.7 if pair else width * 0.16)
    rr = r * rim * 0.97
    ring = [(x + rr * q * math.cos(t), s * (depth + bulge), r + rr * q * math.sin(t)) for q, bulge in ((1, 0), (0.55, 0.0), (0.4, 0.03), (0.2, 0.045)) for t in np.linspace(0, 2 * math.pi, 40, False)]
    faces = [[a * 40 + i, a * 40 + (i + 1) % 40, (a + 1) * 40 + (i + 1) % 40, (a + 1) * 40 + i] for a in range(3) for i in range(40)] + [list(range(120, 160))]
    mesh(ring, faces, [_cover_material(face)], lambda c, n: 0, lambda i, p: (0.5 + (p[0] - x) / rr / 2, 0.5 + (p[2] - r) / rr / 2), soft=0.9)
    if pair:
        lathe(x, r, [(s * depth, r * 0.16), (s * (outer - 0.01), r * 0.15), (s * outer, 0.001)], BLACK, 20)


# Beds and loads


def flatbed(start, end, half, floor, wall, body, inside, *, rail=None, hinges=5, frame=None, grooves=(0.18, 0.3), planks=0.2, cap=True, panels=1, low=0.09):
    """An open bed with drop sides. `frame`: height of the guard behind the cab; `rail`: its colour; `panels`: gates on each side."""
    paint = (body, 0.35, 0, 0.12)
    dark = (shade(body, 0.55), 0.5)
    box(start, end, -half + 0.03, half - 0.03, floor - 0.07, floor, (inside, 0.7))
    for y in np.arange(-half + planks / 2, half - 0.05, planks):
        box(start + 0.04, end - 0.04, y - 0.008, y + 0.008, floor, floor + 0.006, (shade(inside, 0.6), 0.8))
    bottom = floor - low
    tall = wall - bottom
    step = (end - start - 0.06) / panels

    def side(s):
        for p in range(panels):
            a, b = start + 0.03 + p * step, start + 0.03 + (p + 1) * step - (0.05 if p + 1 < panels else 0)
            box(a, b, s * half, s * (half - 0.03), bottom, wall, paint, 0.006)
            for g in grooves:  # pressed ribs along the gate
                box(a + 0.05, b - 0.05, s * (half + 0.012), s * half, bottom + tall * g, bottom + tall * (g + 0.06), paint, 0.005)
            box(a, b, s * (half + 0.014), s * (half - 0.035), wall - 0.035, wall, BLACK if cap else paint, 0.006)
            for x in np.linspace(a + 0.15, b - 0.15, hinges):
                box(x - 0.035, x + 0.035, s * (half + 0.022), s * half, bottom - 0.03, bottom + 0.035, paint, 0.004)
                tube([(x + 0.1, s * (half - 0.01), bottom), (x + 0.1, s * (half + 0.012), bottom - 0.06), (x + 0.12, s * (half + 0.02), bottom - 0.03)], 0.007, dark, 6)
            box(b - 0.02, b + 0.035, s * (half + 0.016), s * (half - 0.04), bottom, wall + 0.01, paint, 0.005)
            box(a + 0.01, a + 0.03, s * (half + 0.03), s * half, bottom + tall * 0.45, wall - 0.06, BLACK)

    both(side)
    box(end - 0.03, end, -half, half, bottom, wall, paint, 0.006)
    for g in grooves:
        box(end, end + 0.012, -half + 0.06, half - 0.06, bottom + tall * g, bottom + tall * (g + 0.06), paint, 0.005)
    box(end - 0.035, end + 0.012, -half, half, wall - 0.035, wall, BLACK if cap else paint, 0.006)
    both(lambda s: box(end, end + 0.02, s * (half - 0.12), s * (half - 0.06), bottom + tall * 0.4, wall - 0.05, BLACK))
    box(start - 0.02, start + 0.03, -half, half, bottom, wall, paint, 0.006)
    if frame:
        rail_paint = (rail or body, 0.35, 0, 0.12)
        both(lambda s: box(start - 0.06, start + 0.02, s * half, s * (half - 0.07), bottom, frame - 0.06, rail_paint, 0.015))
        for y in (-0.36, 0, 0.36):
            tube([(start - 0.02, y * half * 1.1, wall), (start - 0.02, y * half * 1.1, frame - 0.03)], 0.016, rail_paint)
        tube([(start - 0.02, -half + 0.035, frame - 0.07), (start - 0.02, -half + 0.1, frame - 0.02), (start - 0.02, half - 0.1, frame - 0.02), (start - 0.02, half - 0.035, frame - 0.07)], 0.028, rail_paint)


def tail(x, half, z, *, wide=0.3, high=0.11, plate=True, bar=True):
    """Lamps, the bar and the plate below the end of the bed."""
    if bar:
        box(x - 0.06, x - 0.01, -half * 0.92, half * 0.92, z - high * 0.75, z + high * 0.7, BLACK, 0.01)
    for s in (1, -1):
        y = s * (half * 0.92 - wide / 2)
        for k, color in enumerate((RED, AMBER, "#e8e8e8")):
            a, b = sorted((y + s * wide * (0.5 - k / 3), y + s * wide * (0.5 - (k + 1) / 3)))
            box(x - 0.02, x + 0.02, a, b - 0.004, z - high / 2, z + high / 2, (color, 0.2, 0, 0.6), 0.006)
    if plate:
        box(x, x + 0.012, -0.22, 0.22, z - 0.055, z + 0.055, ("#eef0f2", 0.4))


def round_lamps(x, y, z, radius, colors, gap=0.03):
    """Round lamps side by side, from the outside inwards."""
    for i, color in enumerate(colors):
        c = y - math.copysign(i * (2 * radius + gap), y)
        ring = [(c + radius * math.cos(t), z + radius * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 20, False)]
        across(ring, x, x + 0.025, (color, 0.18, 0, 0.6), 0.005)


def chassis(x0, x1, z0, z1, half=0.38):
    both(lambda s: box(x0, x1, s * half, s * (half - 0.07), z0, z1, FRAME))
    for x in np.linspace(x0 + 0.1, x1 - 0.05, 7):
        box(x, x + 0.08, -half, half, z0 + 0.02, z1 - 0.02, FRAME)


def mudguard(x, r, y0, y1, gap=0.06, mat=BLACK, start=15, end=165):
    """A curved plate over a rear wheel."""
    outer = [(x + (r + gap) * math.cos(t), r + (r + gap) * math.sin(t)) for t in np.radians(np.linspace(start, end, 16))]
    inner = [(x + (r + gap - 0.015) * math.cos(t), r + (r + gap - 0.015) * math.sin(t)) for t in np.radians(np.linspace(end, start, 16))]
    prism(outer + inner, y0, y1, mat)


def mirror(x, y, z, high, wide, mat, *, arm=0.1, s=1, stalk="side", thick=0.09):
    """A mirror head beside the cab; `y` is the side of the cab."""
    a, b = y + arm, y + arm + wide
    o = across([(s * a, z), (s * b, z + 0.02), (s * b, z + high - 0.03), (s * (b - 0.03), z + high), (s * (a + 0.02), z + high), (s * a, z + high - 0.03)], x - thick / 2, x + thick / 2, mat, 0.02)
    box(x + thick / 2, x + thick / 2 + 0.006, s * (a + 0.02), s * (b - 0.02), z + 0.03, z + high - 0.03, ("#aebac4", 0.05, 1))
    if stalk == "side":
        prism([(x - 0.06, z + 0.02), (x + 0.06, z + 0.02), (x + 0.05, z + 0.1), (x - 0.04, z + 0.1)], s * (y - 0.06), s * (a + 0.02), BLACK)
    else:
        tube([(x + 0.05, s * (y - 0.03), z + high + 0.04), (x, s * (a + wide / 2), z + high + 0.05), (x, s * (a + wide / 2), z - 0.05), (x + 0.05, s * (y - 0.03), z - 0.06)], 0.014, BLACK)
    return o


def wiper(front_x, y0, z0, y1, z1, lean):
    """Lies on the windscreen; `lean`: how far back the glass goes for each metre up."""
    at = lambda y, z: (front_x + (z - z0) * lean + 0.05 * (y / 0.7) ** 2 - 0.03, y, z)
    tube([at(y0, z0), at((y0 + y1) / 2, (z0 + z1) / 2), at(y1, z1)], 0.011, ("#141518", 0.6), 6)


CARTON = ("#c8955a", "#b9824a", "#d9b07a")


def cargo(start, end, half, floor, wall, scale=1.0, seed=3, tall=1.0):
    """Taped cartons that stand out above the walls, so that a loaded truck is recognised at the size of a map marker."""
    import random

    pick = random.Random(seed)
    made = []
    length = 0.95 * scale
    rows = max(2, round((end - start - 0.15) / length))
    deep = (end - start - 0.15) / rows
    for r in range(rows):
        columns = pick.choice((2, 3))
        cuts = np.linspace(-half + 0.07, half - 0.07, columns + 1)
        for c in range(columns):
            x0, x1 = start + 0.08 + r * deep, start + 0.08 + (r + 1) * deep - 0.03
            y0, y1 = cuts[c] + 0.015, cuts[c + 1] - 0.015
            top = wall + pick.uniform(0.22, 0.68) * scale * tall
            color = pick.choice(CARTON)
            layer = floor
            for high in ((top - floor) * 0.52, (top - floor) * 0.48):
                made.append(box(x0, x1, y0, y1, layer, layer + high - 0.008, (color, 0.85), 0.008))
                m = (y0 + y1) / 2
                made.append(box(x0 - 0.003, x1 + 0.003, m - 0.035 * scale, m + 0.035 * scale, layer + 0.001, layer + high - 0.003, ("#e6d3ab", 0.4)))
                layer += high
    return made


def upright(front, side, rear, length, half, high, *, low=0.45, waist=1.35, lean=0.3, roof=0.16, nose=0.0, wheel=None, narrow=0.93, corner=0.16, rows=70):
    """The cab of a larger truck: a nearly straight front, then a windscreen that leans back by `lean` up to the roof.
    `wheel`: (x, z, radius) of the opening; `narrow`: how much slimmer the roof is than the waist."""
    top = high - roof
    w = lambda k: half * (1 - (1 - narrow) * k)
    c = corner
    return shell([
        (low, nose + 0.03, length, half, c, c, 0.02, 0.04), (low + 0.2, nose, length, half, c, c, 0.03, 0.05), (waist - 0.15, nose + 0.01, length, half, c, c, 0.04, 0.05),
        (waist, nose + 0.035, length, half * 0.998, c, c, 0.05, 0.05), ((waist + top) / 2, nose + 0.035 + lean * 0.42, length - 0.01, w(0.4), c * 0.95, c * 0.8, 0.06, 0.06),
        (top, nose + 0.035 + lean, length - 0.04, w(0.9), c * 1.1, c * 0.85, 0.06, 0.08), (high - roof * 0.35, nose + lean + 0.13, length - 0.09, w(1.35), c * 1.3, c, 0.05, 0.12),
        (high, nose + lean + 0.36, length - 0.24, w(2.4), c * 1.5, c * 1.4, 0.03, 0.16),
    ], front, side, rear, rows=rows, arches=[wheel] if wheel else ())


def steps(x0, x1, half, zs, mat=BLACK):
    for z in zs:
        both(lambda s: box(x0, x1, s * (half - 0.2), s * (half - 0.01), z, z + 0.05, mat, 0.01))


def cylinder(x0, x1, y, z, r, mat, sides=24):
    """A tank or a roller lying along the truck."""
    return across([(y + r * math.cos(t), z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, sides, False)], x0, x1, mat, 0.015)


def guard_rail(x0, x1, half, zs=(0.55, 0.75)):
    """The bars at the side between the wheels."""
    for z in zs:
        both(lambda s: box(x0, x1, s * half, s * (half - 0.03), z, z + 0.09, STEEL, 0.008))
    for x in (x0 + 0.15, x1 - 0.2):
        both(lambda s: box(x, x + 0.05, s * (half - 0.03), s * (half - 0.07), zs[0] - 0.02, zs[-1] + 0.3, FRAME))


def crane(x, floor, wall, reach, color="#f2b20a"):
    """A crane between the cab and the bed, with its telescopic boom laid back over the bed, and the two legs it stands on."""
    paint, dark, bright = (color, 0.35, 0, 0.12), (shade(color, 0.7), 0.5), (shade(color, 1.0), 0.3, 0, 0.12)
    box(x - 0.3, x + 0.3, -0.98, 0.98, floor - 0.26, floor + 0.02, paint, 0.02)
    lathe_up(x, 0, floor + 0.02, [(0.34, 0), (0.34, 0.16), (0.27, 0.2), (0.25, 0.5)], dark)
    prism([(x - 0.24, floor + 0.3), (x + 0.24, floor + 0.3), (x + 0.2, floor + 1.32), (x + 0.02, floor + 1.5), (x - 0.22, floor + 1.4)], -0.2, 0.2, paint, 0.03)
    box(x - 0.34, x - 0.2, -0.24, 0.24, floor + 0.45, floor + 0.85, BLACK, 0.03)  # the winch
    high = floor + 1.24
    sections = ((x - 0.28, x + reach * 0.62, 0.17, 0.4, paint), (x + 0.2, x + reach * 0.8, 0.135, 0.32, bright), (x + 0.3, x + reach * 0.93, 0.1, 0.25, dark))
    for a, b, w, h, m in sections:
        across([(-w * 0.7, high), (w * 0.7, high), (w, high + h * 0.3), (w, high + h), (-w, high + h), (-w, high + h * 0.3)], a, b, m, 0.01)
    end = x + reach * 0.93
    prism([(end - 0.05, high - 0.02), (end + 0.16, high - 0.08), (end + 0.24, high + 0.1), (end + 0.12, high + 0.3), (end - 0.05, high + 0.26)], -0.13, 0.13, dark, 0.02)
    tube([(end + 0.12, 0, high - 0.02), (end + 0.12, 0, high - 0.3)], 0.012, BLACK)
    prism([(end + 0.02, high - 0.3), (end + 0.22, high - 0.3), (end + 0.2, high - 0.5), (end + 0.05, high - 0.5)], -0.06, 0.06, ("#c4231c", 0.4), 0.02)
    tube([(x + 0.18, 0, floor + 0.55), (x + reach * 0.3, 0, high + 0.02)], 0.075, dark, 12)
    tube([(x + 0.5, 0, floor + 0.55 + (high - floor - 0.53) * (0.5 - 0.18) / (reach * 0.3 - 0.18)), (x + reach * 0.3, 0, high + 0.02)], 0.045, CHROME, 12)
    for s in (1, -1):
        box(x - 0.12, x + 0.12, s * 0.86, s * 1.08, floor - 0.42, floor + 0.5, paint, 0.02)
        box(x - 0.07, x + 0.07, s * 0.92, s * 1.02, 0.34, floor - 0.4, CHROME, 0.01)
        box(x - 0.15, x + 0.15, s * 0.84, s * 1.1, 0.28, 0.35, BLACK, 0.02)
        box(x + 0.14, x + 0.2, s * 0.8, s * 1.0, floor + 0.05, floor + 0.38, BLACK)
        for k in range(4):
            tube([(x + 0.17, s * (0.83 + k * 0.045), floor + 0.38), (x + 0.15, s * (0.83 + k * 0.045), floor + 0.52)], 0.008, ("#d23a2a", 0.5), 6)


def lathe_up(x, y, z, profile, mat, faces=32):
    """A profile [(radius, height)...] turned about an upright axis."""
    n = len(profile)
    points = [(x + r * math.cos(t), y + r * math.sin(t), z + h) for t in np.linspace(0, 2 * math.pi, faces, False) for r, h in profile]
    quads = [[i * n + k, i * n + k + 1, ((i + 1) % faces) * n + k + 1, ((i + 1) % faces) * n + k] for i in range(faces) for k in range(n - 1)]
    return mesh(points, quads, [mat], soft=0.6)


def tipper(start, end, half, floor, wall, color, over):
    """A steel tipping body with ribs, a sloping tailgate and a shield that reaches `over` metres forward above the cab."""
    paint, dark, inside = (color, 0.4, 0, 0.2), (shade(color, 0.82), 0.45), ("#8b8d90", 0.55, 0.3)
    box(start, end, -half + 0.04, half - 0.04, floor - 0.1, floor, inside)
    for s in (1, -1):
        prism([(start, floor - 0.1), (end, floor - 0.1), (end + 0.12, wall), (start, wall)], s * half, s * (half - 0.05), paint)
        prism([(start + 0.05, floor + 0.01), (end, floor + 0.01), (end + 0.1, wall - 0.02), (start + 0.05, wall - 0.02)], s * (half - 0.052), s * (half - 0.06), inside)
        prism([(start - 0.03, wall - 0.05), (end + 0.13, wall - 0.05), (end + 0.14, wall + 0.06), (start - 0.03, wall + 0.06)], s * (half + 0.05), s * (half - 0.07), dark, 0.01)
        box(start, end, s * (half + 0.045), s * half, floor - 0.12, floor + 0.04, dark, 0.01)
        for x in np.linspace(start + 0.05, end - 0.12, 8):
            prism([(x, floor - 0.1), (x + 0.11, floor - 0.1), (x + 0.11, wall), (x, wall)], s * (half + 0.06), s * half, dark, 0.012)
        box(start + 0.1, end - 0.1, s * (half + 0.02), s * half, (floor + wall) / 2 - 0.03, (floor + wall) / 2 + 0.03, dark)
    prism([(start - 0.05, floor - 0.1), (start + 0.03, floor - 0.1), (start + 0.03, wall + 0.66), (start - 0.05, wall + 0.66)], -half, half, paint, 0.01)
    prism([(end, floor - 0.12), (end + 0.05, floor - 0.12), (end + 0.17, wall - 0.03), (end + 0.12, wall - 0.03)], -half + 0.02, half - 0.02, paint, 0.01)
    for y in (-0.75, -0.25, 0.25, 0.75):
        prism([(end + 0.05, floor - 0.1), (end + 0.1, floor - 0.1), (end + 0.22, wall - 0.05), (end + 0.17, wall - 0.05)], y * half - 0.05, y * half + 0.05, dark)
    prism([(start, wall + 0.6), (start, wall + 0.66), (start - over, wall + 0.74), (start - over, wall + 0.68)], -half + 0.02, half - 0.02, paint, 0.01)
    for y in np.linspace(-half * 0.85, half * 0.85, 6):
        prism([(start, wall + 0.66), (start, wall + 0.72), (start - over + 0.05, wall + 0.795), (start - over + 0.05, wall + 0.73)], y - 0.03, y + 0.03, dark)


def heap(start, end, half, floor, wall, color="#a98d66"):
    """Sand in a tipping body."""
    nx, ny = 26, 14
    points, faces = [], []
    for i in range(nx + 1):
        for j in range(ny + 1):
            u, v = i / nx, j / ny
            up = (math.sin(u * math.pi) ** 0.6) * (math.sin(v * math.pi) ** 0.6)
            rough = 0.035 * math.sin(i * 2.1 + j * 1.3) * math.sin(j * 2.7 - i * 0.7)
            points.append((start + (end - start) * u, (2 * v - 1) * half, wall - 0.12 + up * (0.62 + rough * 3)))
    for i in range(nx):
        for j in range(ny):
            a = i * (ny + 1) + j
            faces.append([a, a + 1, a + ny + 2, a + ny + 1])
    return mesh(points, faces, [(color, 0.95)], soft=2.0)


def curtain(start, end, half, floor, top, color):
    """A trailer covered with a tarpaulin over hoops, strapped down along its sides."""
    cloth, dark = (color, 0.6, 0, 0.1), (shade(color, 0.72), 0.65)
    outline = [(-half, floor), (half, floor), (half, top - 0.12), (half - 0.12, top), (0.4, top + 0.05), (-0.4, top + 0.05), (-half + 0.12, top), (-half, top - 0.12)]
    across(outline, start, end, cloth, 0.03)
    n = round((end - start) / 0.7)
    for i, x in enumerate(np.linspace(start + 0.03, end - 0.09, n)):
        ring = [(y * 1.006, z + (0.012 if z > top - 0.2 else 0)) for y, z in outline]
        if i % 2 == 0:
            across(ring, x, x + 0.05, cloth)
        both(lambda s: box(x + 0.3, x + 0.335, s * (half + 0.012), s * half, floor - 0.1, floor + 0.75, dark) if x + 0.35 < end else None)
    both(lambda s: box(start, end, s * (half + 0.02), s * (half - 0.03), floor - 0.12, floor + 0.05, STEEL, 0.01))
    box(end, end + 0.02, -0.02, 0.02, floor, top - 0.1, dark)
    both(lambda s: box(end, end + 0.025, s * 0.45, s * 0.48, floor, top - 0.1, STEEL))


def bumper(front, side, low, high, half, back, out=0.05, corner=0.16):
    """Stands `out` in front of the face, from the height `low` to `high`, and reaches back to `back` at the sides."""
    c = corner
    return shell([
        (low, -out + 0.05, back, half * 0.965, c, c, 0.03, 0.02), (low + 0.06, -out, back, half, c, c, 0.04, 0.02), (high - 0.06, -out, back, half, c, c, 0.04, 0.02),
        (high - 0.01, -out + 0.02, back, half * 0.998, c, c, 0.04, 0.02), (high, -out + 0.05, back, half * 0.985, c, c, 0.04, 0.02),
    ], front, side, side, rows=20)


def grille(points, slats, depth=0.02, x=0.0, color="#16181b", bar="#4a4f56", bow=0.03, half=1.0):
    """A dark grille set on the face, with bright bars across it at the heights `slats`: (z, half width)."""
    across(points, x - depth, x + 0.08, (color, 0.5), 0.012)
    for z, w in slats:
        tube([(x - depth - 0.006 + bow * (y / half) ** 2, y, z) for y in np.linspace(-w, w, 7)], 0.013, (bar, 0.35, 0.3), 6)


def fairing(x0, x1, half, z0, z1, mat):
    """The wind deflector on the roof of a tractor."""
    points, faces = [], []
    n, m = 18, 25
    for i in range(n):
        u = i / (n - 1)
        x = x0 + (x1 - x0) * u
        up = z0 + 0.02 + (z1 - z0) * math.sin(min(1, u * 1.08) * math.pi / 2) ** 0.85
        w = half * (0.82 + 0.18 * u)
        for k in range(m):
            t = math.pi * k / (m - 1)
            c, s = math.cos(t), math.sin(t)
            points.append((x + 0.25 * (1 - s) * (1 - u), w * math.copysign(abs(c) ** 0.32, c), z0 + (up - z0) * abs(s) ** 0.32))
    for i in range(n - 1):
        for k in range(m - 1):
            a = i * m + k
            faces.append([a, a + 1, a + m + 1, a + m])
    faces += [list(range(m)), list(range((n - 1) * m, n * m))]
    return mesh(points, faces, [mat], soft=0.7)
