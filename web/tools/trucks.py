"""Draws the 3D trucks shown on the maps, in Blender. From web/:

    pip install bpy pillow          # once; bpy is Blender as a Python module
    npm run trucks                  # all of them
    npm run trucks -- kran          # only that one
    npm run trucks -- --photo       # only the pictures for lists
    npm run trucks -- kran --look   # large pictures of it from several sides in /tmp/trucks, nothing else changes

Writes public/trucks/*.webp. The driver app gets its own copy in driver/assets/trucks, and there each truck also with boxes
on its bed: *-full.webp. Each picture is a sheet of the same model turned in steps, so a phone only shows images and stays
smooth with many trucks. The shapes are our own, measured from photos and the makers' published dimensions, without badges.
"""
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from truckkit import *  # noqa: E402,F403

FRAMES = 48  # keep in step with components/map.tsx
COLUMNS = 8
SIZE = 192  # pixels of one frame
PORTRAIT = 480  # pixels of the picture in lists
GROUND = 0.56  # height of the truck's place on the road within a frame, from the top
MAP_TILT = 50  # degrees above the horizon we look from
# For the map tilted by about 55 degrees (components/map-hihi.ts). It shortens north-south itself, so the truck is simply turned.
SLANTED_TILT = 35


def span(length):
    """Metres across one frame. Longer trucks look larger, but by less than they are, so that all of them can be seen and tapped."""
    return max(7.4 * (length / 5.1) ** 0.6, length * 1.17)


def porter(blue="#1a4f99", grey="#6d747c", bed="#5b7fa8"):
    """Hyundai Porter II, super cab with the long bed: 5155 x 1740 x 1970, wheelbase 2640.
    In blue with a grey bumper, as most of the older ones in Mongolia; logo.py paints it in other colours."""
    front, side, rear = Skin(-1, 1, 0, 2.1, blue), Skin(0, 2.3, 0, 2.1, blue), Skin(-1, 1, 0, 2.1, blue)
    # Windscreen, bonnet seams, lamps.
    front.poly([(-0.78, 1.27), (0.78, 1.27), (0.80, 1.36), (0.66, 1.84), (0.6, 1.88), (-0.6, 1.88), (-0.66, 1.84), (-0.80, 1.36)], GLASS, 0.06)
    front.line([(-0.6, 0.945), (-0.3, 0.925), (0.3, 0.925), (0.6, 0.945)], width=0.014)
    front.line([(-0.72, 0.7), (0.72, 0.7)], width=0.016)
    front.both("line", [(0.74, 1.25), (0.66, 1.12), (0.6, 0.945)], width=0.01)
    front.both("poly", [(0.58, 0.72), (0.575, 0.96), (0.63, 1.05), (0.76, 1.085), (0.9, 1.09), (0.9, 0.72)], LAMP, 0.12, "#30343a", 0.016)
    front.both("poly", [(0.64, 0.78), (0.64, 0.95), (0.74, 0.97), (0.74, 0.78)], "#8f9aa5", 0.1)
    front.both("poly", [(0.62, 0.99), (0.65, 1.045), (0.9, 1.07), (0.9, 1.0)], AMBER, 0.15)
    side.poly([(0.10, 0.72), (0.27, 0.72), (0.295, 1.085), (0.18, 1.06), (0.12, 0.95)], LAMP, 0.12, "#30343a", 0.014)
    side.poly([(0.13, 0.99), (0.285, 1.0), (0.29, 1.075), (0.18, 1.055)], AMBER, 0.15)
    # Side windows, the door and its handle.
    side.poly([(0.46, 1.30), (0.62, 1.24), (0.75, 1.31), (1.06, 1.40), (1.60, 1.44), (1.60, 1.885), (1.17, 1.865), (0.98, 1.80), (0.88, 1.74)], GLASS, 0.06, "#0d0f12", 0.02)
    side.poly([(1.68, 1.45), (1.83, 1.48), (1.90, 1.60), (1.90, 1.80), (1.85, 1.89), (1.68, 1.89)], GLASS, 0.06, "#0d0f12", 0.02)
    side.line([(0.46, 1.29), (0.43, 1.13), (0.425, 0.36)], width=0.013)
    side.line([(1.665, 1.9), (1.665, 0.98), (1.61, 0.82), (1.44, 0.7)], width=0.013)
    side.line([(0.44, 1.17), (1.6, 1.2)], shade(blue, 0.78), 0.02)
    side.poly([(0, 0.0), (0, 0.72), (0.43, 0.72), (0.7, 0.76), (0.86, 0.8), (1.1, 0.83), (1.4, 0.83), (1.62, 0.76), (1.8, 0.71), (2.3, 0.7), (2.3, 0.0)], grey, 0.5)
    side.line([(0.425, 0.72), (0.425, 0.36)], width=0.013)
    side.poly([(0.55, 1.03), (0.55, 1.065), (1.5, 1.1), (1.5, 1.05)], "#dfe4ea", 0.35)
    side.ellipse(0.58, 0.955, 0.055, 0.028, AMBER, 0.2)
    side.ellipse(1.625, 1.14, 0.055, 0.075, "#15171b", 0.4)
    for k in range(4):
        side.line([(1.865 + k * 0.045, 0.55), (1.885 + k * 0.045, 0.63)], "#15171b", 0.014)
    rear.poly([(-0.5, 1.5), (0.5, 1.5), (0.53, 1.56), (0.5, 1.82), (-0.5, 1.82), (-0.53, 1.56)], GLASS, 0.06, "#0d0f12", 0.025)
    shell([
        (0.40, 0.17, 2.09, 0.855, 0.24, 0.24, 0.02, 0.05), (0.7, 0.13, 2.095, 0.868, 0.26, 0.27, 0.03, 0.06), (0.95, 0.125, 2.095, 0.868, 0.28, 0.28, 0.04, 0.06),
        (1.1, 0.16, 2.09, 0.866, 0.30, 0.28, 0.05, 0.07), (1.2, 0.235, 2.085, 0.862, 0.30, 0.25, 0.06, 0.07), (1.3, 0.34, 2.08, 0.855, 0.28, 0.2, 0.08, 0.08),
        (1.6, 0.61, 2.06, 0.80, 0.24, 0.17, 0.09, 0.1), (1.84, 0.86, 2.02, 0.735, 0.24, 0.17, 0.08, 0.12), (1.92, 1.0, 1.95, 0.69, 0.26, 0.2, 0.06, 0.16), (1.965, 1.25, 1.80, 0.58, 0.26, 0.24, 0.03, 0.2),
    ], front, side, rear, arches=[(1.24, 0.325, 0.405)])
    both(lambda s: arch(1.24, 0.325, 0.415, s * 0.858, (grey, 0.5), 5, 182))
    # Bumper with its dark mouth, round fog lamps and plate.
    b_front, b_side = Skin(-1, 1, 0, 1, grey, 0.5), Skin(-0.1, 0.7, 0, 1, grey, 0.5)
    b_front.poly([(-0.45, 0.4), (-0.36, 0.36), (0.36, 0.36), (0.45, 0.4), (0.47, 0.55), (-0.47, 0.55)], "#15171a", 0.7)
    b_front.both("poly", [(0.24, 0.3), (0.3, 0.7), (0.36, 0.7), (0.32, 0.3)], shade(grey, 1.12), 0.5)
    for s in (1, -1):
        b_front.ellipse(s * 0.62, 0.47, 0.065, 0.065, "#24272b", 0.5)
        b_front.ellipse(s * 0.62, 0.47, 0.048, 0.048, LAMP, 0.1)
    shell([(0.33, 0.05, 0.44, 0.84, 0.24, 0.26, 0.03, 0.02), (0.4, 0.0, 0.44, 0.868, 0.26, 0.28, 0.04, 0.02), (0.6, 0.0, 0.44, 0.872, 0.26, 0.28, 0.04, 0.02), (0.68, 0.03, 0.44, 0.872, 0.26, 0.28, 0.04, 0.02), (0.7, 0.08, 0.44, 0.868, 0.26, 0.28, 0.04, 0.02)],
          b_front, b_side, b_side, rows=24)
    box(-0.012, 0.02, -0.26, 0.26, 0.55, 0.665, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.62, 0.86, 1.27, 0.28, 0.17, BLACK, s=s, arm=0.05, thick=0.12))
    wiper(0.35, 0.05, 1.3, 0.6, 1.33, 0.9)
    wiper(0.35, -0.55, 1.3, 0.0, 1.33, 0.9)
    chassis(0.9, 5.0, 0.42, 0.6)
    box(1.6, 2.6, -0.62, 0.62, 0.3, 0.52, BLACK, 0.03)
    both(lambda s: across([(s * 0.8, 0.56), (s * 0.84, 0.56), (s * 0.84, 0.68), (s * 0.8, 0.68)], 2.12, 2.5, (blue, 0.35)))
    box(4.45, 4.75, 0.55, 0.84, 0.5, 0.7, BLACK, 0.02)
    for s in (1, -1):
        wheel(1.24, s, 0.84, 0.325, 0.195, face="steel")
        wheel(3.88, s, 0.83, 0.3, 0.145, pair=True, face="dish")
        mudguard(3.88, 0.3, s * 0.48, s * 0.84)
    flatbed(2.2, 5.13, 0.835, 0.78, 1.08, blue, bed, frame=1.97)
    tail(5.12, 0.835, 0.58)
    return {"length": 5.155, "load": (2.25, 5.08, 0.8, 0.78, 1.08)}


def bongo():
    """Kia Bongo III, King Cab: 5115 x 1740 x 1995, wheelbase 2615. Told from a Porter by its upright face, the dark lamps,
    the slim bright grille, the wide mouth below, black mirrors and round tail lamps."""
    white = "#dadde0"
    trim = (white, 0.3, 0, 0.12)
    front, side, rear = Skin(-1, 1, 0, 2.1, white), Skin(0, 2.3, 0, 2.1, white), Skin(-1, 1, 0, 2.1, white)
    front.poly([(-0.76, 1.27), (-0.4, 1.245), (0.4, 1.245), (0.76, 1.27), (0.79, 1.34), (0.69, 1.86), (0.62, 1.9), (-0.62, 1.9), (-0.69, 1.86), (-0.79, 1.34)], GLASS, 0.06, "#0d0f12", 0.02)
    front.line([(-0.66, 1.1), (0.66, 1.1)], width=0.013)
    front.line([(-0.8, 0.7), (0.8, 0.7)], width=0.016)
    front.both("line", [(0.78, 1.24), (0.72, 1.1)], width=0.01)
    front.both("poly", [(0.5, 0.715), (0.58, 1.07), (0.7, 1.09), (0.9, 1.09), (0.9, 0.73)], "#191c21", 0.1, "#0d0f12", 0.012)
    front.both("poly", [(0.61, 0.98), (0.62, 1.06), (0.9, 1.07), (0.9, 0.985)], "#dfe5ea", 0.12)
    for s in (1, -1):
        front.ellipse(s * 0.68, 0.865, 0.088, 0.088, "#cdd6dd", 0.08)
        front.ellipse(s * 0.68, 0.865, 0.04, 0.04, "#7d8891", 0.05)
        front.poly([(s * 0.56, 0.735), (s * 0.57, 0.765), (s * 0.74, 0.765), (s * 0.74, 0.735)], "#dfe5ea", 0.12)
    grille = [(-0.47, 0.885), (-0.17, 0.865), (-0.12, 0.85), (0.12, 0.85), (0.17, 0.865), (0.47, 0.885), (0.48, 0.8), (0.46, 0.785), (0.16, 0.785), (0.1, 0.77), (-0.1, 0.77), (-0.16, 0.785), (-0.46, 0.785), (-0.48, 0.8)]
    front.poly(grille, "#3a3f46", 0.5, "#e6eaee", 0.022)
    side.poly([(0.08, 0.735), (0.27, 0.745), (0.27, 1.06), (0.2, 1.09), (0.1, 1.09)], "#191c21", 0.1, "#0d0f12", 0.012)
    side.poly([(0.1, 0.99), (0.24, 0.99), (0.23, 1.06), (0.12, 1.07)], "#dfe5ea", 0.12)
    side.poly([(0.38, 1.24), (0.56, 1.22), (0.75, 1.28), (1.0, 1.36), (1.56, 1.4), (1.56, 1.89), (1.02, 1.87), (0.86, 1.8)], GLASS, 0.06, "#0d0f12", 0.025)
    side.poly([(1.64, 1.41), (1.8, 1.43), (1.87, 1.52), (1.87, 1.82), (1.82, 1.89), (1.64, 1.89)], GLASS, 0.06, "#0d0f12", 0.02)
    side.line([(0.38, 1.24), (0.37, 1.1), (0.37, 0.4)], width=0.013)
    side.line([(1.62, 1.92), (1.62, 0.95), (1.56, 0.8), (1.42, 0.7)], width=0.013)
    side.line([(0.4, 1.12), (2.0, 1.14)], shade(white, 0.82), 0.02)
    side.ellipse(1.53, 1.1, 0.045, 0.09, "#15171b", 0.4)
    side.ellipse(0.5, 0.86, 0.045, 0.025, AMBER, 0.2)
    rear.poly([(-0.56, 1.45), (0.56, 1.45), (0.6, 1.52), (0.57, 1.82), (-0.57, 1.82), (-0.6, 1.52)], GLASS, 0.06, "#0d0f12", 0.025)
    shell([
        (0.40, 0.12, 2.02, 0.855, 0.2, 0.22, 0.02, 0.05), (0.7, 0.07, 2.025, 0.868, 0.22, 0.25, 0.03, 0.06), (0.95, 0.09, 2.025, 0.868, 0.24, 0.25, 0.04, 0.06),
        (1.12, 0.14, 2.02, 0.866, 0.26, 0.24, 0.05, 0.07), (1.25, 0.24, 2.015, 0.86, 0.26, 0.2, 0.06, 0.07), (1.35, 0.33, 2.01, 0.85, 0.24, 0.17, 0.07, 0.08),
        (1.6, 0.53, 1.99, 0.81, 0.22, 0.16, 0.08, 0.1), (1.86, 0.76, 1.95, 0.75, 0.22, 0.16, 0.07, 0.12), (1.94, 0.9, 1.88, 0.7, 0.24, 0.2, 0.05, 0.16), (1.985, 1.15, 1.74, 0.58, 0.24, 0.24, 0.03, 0.2),
    ], front, side, rear, arches=[(1.2, 0.325, 0.405)])
    both(lambda s: arch(1.2, 0.325, 0.415, s * 0.858, BLACK, -8, 188, 0.028, 0.012))
    low, corner = Skin(-1, 1, 0, 1, white), Skin(-0.1, 0.7, 0, 1, white)
    low.poly([(-0.52, 0.4), (-0.46, 0.36), (0.46, 0.36), (0.52, 0.4), (0.53, 0.56), (-0.53, 0.56)], "#15171a", 0.7)
    low.line([(-0.52, 0.46), (0.52, 0.46)], white, 0.022)
    low.both("poly", [(0.66, 0.42), (0.78, 0.42), (0.79, 0.57), (0.67, 0.57)], "#e4eaee", 0.1, "#22262b", 0.012)
    shell([(0.31, 0.05, 0.4, 0.83, 0.24, 0.3, 0.04, 0.02), (0.38, 0.0, 0.4, 0.868, 0.24, 0.3, 0.05, 0.02), (0.6, -0.01, 0.4, 0.872, 0.24, 0.3, 0.05, 0.02), (0.68, 0.02, 0.4, 0.872, 0.24, 0.3, 0.05, 0.02), (0.7, 0.06, 0.4, 0.868, 0.24, 0.3, 0.05, 0.02)],
          low, corner, corner, rows=24)
    box(-0.03, 0.02, -0.26, 0.26, 0.545, 0.66, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.5, 0.86, 1.26, 0.27, 0.16, BLACK, s=s, arm=0.04, thick=0.12))
    wiper(0.25, 0.05, 1.28, 0.55, 1.36, 0.85)
    wiper(0.25, -0.6, 1.28, -0.05, 1.36, 0.85)
    chassis(0.9, 4.95, 0.42, 0.6)
    box(1.6, 2.6, -0.62, 0.62, 0.3, 0.52, BLACK, 0.03)
    for s in (1, -1):
        wheel(1.2, s, 0.84, 0.325, 0.195)
        wheel(3.815, s, 0.83, 0.3, 0.145, pair=True)
        mudguard(3.815, 0.3, s * 0.48, s * 0.84)
        box(5.0, 5.06, s * 0.36, s * 0.82, 0.48, 0.7, trim, 0.012)
        round_lamps(5.06, s * 0.73, 0.59, 0.065, (RED, "#e8e4e2"))
    flatbed(2.15, 5.1, 0.835, 0.8, 1.15, white, "#aab4bd", frame=1.99, grooves=(0.16, 0.36, 0.44))
    box(5.03, 5.05, -0.22, 0.22, 0.53, 0.64, ("#eef0f2", 0.4))
    return {"length": 5.115, "load": (2.2, 5.05, 0.8, 0.8, 1.15)}


def amjirgaa():
    """Subaru Sambar Truck from 2014, the same truck as the Daihatsu Hijet: 3395 x 1475 x 1780, wheelbase 1900. White, with the
    wheels far back under the doors, large clear lamps, a ribbed panel between them and a wide mouth in the bumper."""
    white = "#d9dcdf"
    trim, seam = (white, 0.3, 0, 0.12), shade(white, 0.8)
    front, side, rear = Skin(-0.85, 0.85, 0, 1.95, white), Skin(0, 1.6, 0, 1.95, white), Skin(-0.85, 0.85, 0, 1.95, white)
    front.poly([(-0.64, 1.15), (-0.3, 1.125), (0.3, 1.125), (0.64, 1.15), (0.655, 1.2), (0.565, 1.61), (0.52, 1.645), (-0.52, 1.645), (-0.565, 1.61), (-0.655, 1.2)], GLASS, 0.06, "#0d0f12", 0.018)
    # The bonnet lid and the ribbed panel below it.
    front.line([(-0.44, 0.985), (-0.2, 0.955), (0.2, 0.955), (0.44, 0.985)], width=0.013)
    front.both("line", [(0.43, 0.83), (0.4, 0.585)], width=0.011)
    for z in (0.855, 0.76, 0.665):
        front.line([(-0.385, z), (0.385, z)], seam, 0.022)
        front.line([(-0.385, z + 0.02), (0.385, z + 0.02)], "#eef0f2", 0.014)
    # Lamps: a round reflector inside, the dark turn signal at the corner.
    front.both("poly", [(0.42, 0.835), (0.445, 0.95), (0.5, 1.035), (0.8, 1.1), (0.8, 0.835)], "#d3dbe1", 0.08, "#2a2e33", 0.014)
    for s in (1, -1):
        front.ellipse(s * 0.545, 0.93, 0.078, 0.078, "#8b97a1", 0.05)
        front.ellipse(s * 0.545, 0.93, 0.05, 0.05, "#e8eef2", 0.05)
    front.both("poly", [(0.645, 0.86), (0.645, 1.04), (0.8, 1.075), (0.8, 0.86)], "#4a4f55", 0.12)
    front.both("line", [(0.74, 0.82), (0.74, 0.3)], width=0.008)
    side.poly([(0.0, 0.835), (0.185, 0.85), (0.19, 1.115), (0.1, 1.09), (0.0, 1.07)], "#d3dbe1", 0.08, "#2a2e33", 0.014)
    side.poly([(0.06, 0.865), (0.15, 0.87), (0.155, 1.06), (0.07, 1.04)], "#3a3f45", 0.12)
    side.poly([(0.09, 0.92), (0.14, 0.92), (0.14, 0.98), (0.09, 0.98)], AMBER, 0.15)
    side.line([(0.185, 0.84), (0.185, 0.24)], width=0.01)
    # The door: its window comes to a point at the front, the panel is cut round the wheel arch.
    side.poly([(0.27, 1.13), (0.45, 1.135), (1.18, 1.205), (1.2, 1.24), (1.17, 1.6), (1.13, 1.64), (0.76, 1.64), (0.66, 1.6)], GLASS, 0.06, "#0d0f12", 0.02)
    side.line([(0.62, 1.68), (0.235, 1.14), (0.195, 1.11)], width=0.01)
    side.line([(1.245, 1.69), (1.275, 1.2), (1.275, 0.62), (1.2, 0.5)], width=0.013)
    side.line([(0.44, 0.6), (0.54, 0.7), (0.7, 0.765), (0.98, 0.765), (1.12, 0.7), (1.21, 0.56)], seam, 0.024)
    side.line([(0.45, 0.635), (0.55, 0.725), (0.7, 0.785), (0.98, 0.785)], "#eef0f2", 0.014)
    side.poly([(1.1, 1.045), (1.23, 1.05), (1.23, 1.09), (1.1, 1.085)], "#2b2e33", 0.4)
    side.ellipse(1.2, 0.975, 0.012, 0.012, "#2b2e33", 0.4)
    rear.poly([(-0.52, 1.14), (0.52, 1.14), (0.55, 1.19), (0.51, 1.58), (-0.51, 1.58), (-0.55, 1.19)], GLASS, 0.06, "#0d0f12", 0.022)
    shell([
        (0.3, 0.05, 1.33, 0.725, 0.15, 0.2, 0.04, 0.03), (0.42, 0.02, 1.33, 0.7345, 0.16, 0.22, 0.045, 0.03), (0.62, 0.02, 1.33, 0.7375, 0.16, 0.22, 0.045, 0.04),
        (0.8, 0.045, 1.33, 0.7375, 0.17, 0.2, 0.05, 0.04), (0.98, 0.08, 1.33, 0.7365, 0.17, 0.18, 0.055, 0.04), (1.12, 0.15, 1.33, 0.73, 0.16, 0.14, 0.055, 0.04),
        (1.35, 0.33, 1.32, 0.695, 0.15, 0.12, 0.055, 0.05), (1.62, 0.54, 1.3, 0.645, 0.14, 0.12, 0.05, 0.07), (1.7, 0.62, 1.27, 0.61, 0.15, 0.14, 0.045, 0.09), (1.75, 0.8, 1.16, 0.5, 0.15, 0.15, 0.02, 0.12),
    ], front, side, rear, arches=[(0.84, 0.27, 0.335)])
    both(lambda s: arch(0.84, 0.27, 0.34, s * 0.722, trim, -4, 184, 0.03, 0.016))
    low, corner = Skin(-0.85, 0.85, 0, 1, white), Skin(-0.1, 0.5, 0, 1, white)
    mouth = [(-0.4, 0.4), (0.4, 0.4), (0.43, 0.55), (-0.43, 0.55)]
    low.poly(mouth, "#17191c", 0.7, "#c9cdd1", 0.012)
    low.line([(-0.415, 0.475), (0.415, 0.475)], "#c9cdd1", 0.012)
    for i in range(1, 6):
        y = -0.42 + 0.14 * i
        low.line([(y * 0.96, 0.4), (y, 0.55)], "#c9cdd1", 0.012)
    low.both("line", [(0.47, 0.54), (0.56, 0.24)], seam, 0.016)
    low.both("line", [(0.5, 0.56), (0.72, 0.6)], seam, 0.014)
    shell([(0.21, 0.05, 0.24, 0.69, 0.15, 0.22, 0.04, 0.02), (0.27, 0.01, 0.24, 0.725, 0.16, 0.24, 0.045, 0.02), (0.42, 0.0, 0.24, 0.737, 0.16, 0.24, 0.045, 0.02), (0.55, 0.005, 0.24, 0.739, 0.16, 0.24, 0.045, 0.02), (0.59, 0.025, 0.24, 0.737, 0.16, 0.24, 0.045, 0.02)],
          low, corner, corner, rows=24)
    box(-0.025, 0.01, -0.165, 0.165, 0.235, 0.385, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.44, 0.71, 1.12, 0.2, 0.13, BLACK, s=s, arm=0.05, thick=0.1))
    wiper(0.14, 0.0, 1.155, 0.42, 1.2, 0.7)
    wiper(0.14, -0.5, 1.155, -0.06, 1.2, 0.7)
    chassis(0.9, 3.3, 0.36, 0.52, 0.32)
    box(1.75, 2.3, -0.3, 0.3, 0.27, 0.5, BLACK, 0.04)
    for s in (1, -1):
        wheel(0.84, s, 0.72, 0.27, 0.145, face="steel", rim=0.62)
        wheel(2.74, s, 0.715, 0.27, 0.145, face="steel", rim=0.62)
        mudguard(2.74, 0.27, s * 0.55, s * 0.715, 0.05)
        box(3.02, 3.04, s * 0.55, s * 0.71, 0.24, 0.52, BLACK, 0.004)
        box(1.37, 1.45, s * 0.5, s * 0.7, 0.36, 0.64, trim, 0.012)
        box(1.55, 2.2, s * 0.66, s * 0.4, 0.36, 0.56, BLACK, 0.03)
        # The rear: a lamp under each corner of the bed, on the cross member with the plate.
        box(3.31, 3.335, s * 0.4, s * 0.705, 0.45, 0.6, BLACK, 0.008)
        for a, b, colour in ((0.6, 0.695, RED), (0.505, 0.595, AMBER), (0.41, 0.5, "#e4e8ea")):
            box(3.33, 3.352, s * a, s * b, 0.465, 0.585, (colour, 0.2, 0, 0.6), 0.006)
        box(1.5, 1.52, s * 0.66, s * 0.7, 0.6, 0.64, BLACK)
    box(3.28, 3.325, -0.62, 0.62, 0.42, 0.6, trim, 0.012)
    box(3.32, 3.345, -0.165, 0.165, 0.435, 0.575, ("#eef0f2", 0.4), 0.004)
    flatbed(1.4, 3.385, 0.72, 0.66, 0.945, white, "#c4cacf", frame=1.56, grooves=(0.24, 0.31, 0.74), hinges=4, cap=False, planks=0.12, low=0.06)
    return {"length": 3.395, "load": (1.45, 3.34, 0.68, 0.66, 0.945)}


def cab_sides(side, body, *, front, back, low, waist, top, lean, wheel, handle):
    """Window, door gap and handle of an upright cab. `front` and `back`: where the door begins and ends."""
    glass = [(front + 0.1, waist - 0.02), (front + 0.2, waist - 0.08), (front + (back - front) * 0.55, waist - 0.02), (back - 0.09, waist + 0.01), (back - 0.07, waist + 0.06),
             (back - 0.07, top - 0.05), (back - 0.12, top), (front + 0.12 + lean, top), (front + 0.03 + lean * 0.75, top - 0.1)]
    side.poly(glass, GLASS, 0.06, "#0d0f12", 0.03)
    x, z, r = wheel
    side.line([(front + lean * 0.95, top + 0.08), (front + 0.03, waist - 0.05), (front, waist - 0.3), (front, low)], width=0.016)
    side.line([(back, top + 0.08), (back, z + r * 0.75)], width=0.016)
    side.line([(front + lean * 0.95, top + 0.08), (back, top + 0.08)], width=0.012)
    side.line([(front, waist - 0.24), (back, waist - 0.2)], shade(body, 0.82), 0.02)
    side.poly([(back - 0.24, handle), (back - 0.06, handle), (back - 0.06, handle + 0.075), (back - 0.24, handle + 0.075)], "#1b1d21", 0.5)


def mighty_cab(blue):
    """Hyundai Mighty of the second generation (HD65, HD72), the common one in Mongolia: 1990 wide, about 2280 high."""
    front, side, rear = Skin(-1.1, 1.1, 0, 2.5, blue), Skin(-0.1, 2, 0, 2.5, blue), Skin(-1.1, 1.1, 0, 2.5, blue)
    front.poly([(-0.87, 1.39), (-0.4, 1.36), (0.4, 1.36), (0.87, 1.39), (0.9, 1.46), (0.78, 2.06), (0.71, 2.11), (-0.71, 2.11), (-0.78, 2.06), (-0.9, 1.46)], GLASS, 0.06, "#0d0f12", 0.03)
    front.both("line", [(0.55, 0.98), (0.98, 1.09)], width=0.014)
    front.both("line", [(0.82, 1.35), (0.79, 1.05)], width=0.01)
    front.both("poly", [(0.52, 0.76), (0.53, 0.97), (0.8, 1.04), (0.8, 0.76)], LAMP, 0.1, "#30343a", 0.014)
    front.both("poly", [(0.8, 0.8), (0.8, 1.045), (1.05, 1.09), (1.05, 0.8)], AMBER, 0.15, "#5b3a12", 0.01)
    for s in (1, -1):
        front.ellipse(s * 0.665, 0.87, 0.085, 0.085, "#9ba7b1", 0.06)
        front.ellipse(s * 0.665, 0.87, 0.045, 0.045, "#dfe6ec", 0.06)
    side.poly([(-0.1, 0.8), (0.19, 0.8), (0.19, 1.09), (-0.1, 1.05)], AMBER, 0.15, "#5b3a12", 0.012)
    side.poly([(-0.1, 0.4), (-0.1, 0.72), (0.62, 0.72), (0.62, 0.4)], "#1c1e22", 0.6)
    side.poly([(0.27, 0.84), (0.42, 0.84), (0.42, 0.91), (0.27, 0.91)], AMBER, 0.2)
    side.poly([(0.36, 1.42), (0.55, 1.33), (0.75, 1.4), (1.26, 1.44), (1.3, 1.5), (1.3, 1.98), (1.24, 2.04), (0.82, 2.04), (0.72, 1.98)], GLASS, 0.06, "#0d0f12", 0.03)
    side.line([(0.68, 2.1), (0.3, 1.45), (0.22, 1.2), (0.2, 0.72)], width=0.016)
    side.line([(1.4, 2.1), (1.41, 0.95), (1.36, 0.8)], width=0.016)
    side.line([(0.22, 1.12), (1.6, 1.16)], shade(blue, 0.8), 0.02)
    side.poly([(1.32, 1.12), (1.37, 1.12), (1.37, 1.3), (1.32, 1.3)], "#17191c", 0.5)
    rear.poly([(-0.6, 1.5), (0.6, 1.5), (0.62, 1.95), (-0.62, 1.95)], GLASS, 0.06, "#0d0f12", 0.03)
    upright(front, side, rear, 1.66, 0.985, 2.28, low=0.52, waist=1.37, lean=0.46, wheel=(1.11, 0.39, 0.5), corner=0.2, narrow=0.88)
    both(lambda s: arch(1.11, 0.39, 0.51, s * 0.975, BLACK, -5, 178, 0.03))
    grille([(-0.47, 0.72), (0.47, 0.72), (0.5, 0.98), (0.44, 1.02), (-0.44, 1.02), (-0.5, 0.98)], [(0.79, 0.41), (0.87, 0.42), (0.95, 0.42)], bar="#8d949c")
    low, end = Skin(-1.1, 1.1, 0.2, 0.9, blue), Skin(-0.2, 0.4, 0.2, 0.9, blue)
    low.poly([(-0.52, 0.5), (0.52, 0.5), (0.57, 0.61), (-0.57, 0.61)], "#15171a", 0.6)
    for s in (1, -1):
        low.ellipse(s * 0.73, 0.555, 0.075, 0.075, "#25282c", 0.4)
        low.ellipse(s * 0.73, 0.555, 0.056, 0.056, LAMP, 0.1)
    bumper(low, end, 0.42, 0.71, 0.995, 0.24)
    box(-0.075, -0.04, -0.22, 0.22, 0.49, 0.61, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.36, 0.98, 1.5, 0.34, 0.18, BLACK, s=s, arm=0.08, stalk="bar", thick=0.12))
    wiper(0.05, 0.1, 1.41, 0.7, 1.46, 0.62)
    wiper(0.05, -0.6, 1.41, 0.0, 1.46, 0.62)


def mighty(length, bed, rear_axle, boom=False):
    blue = "#1a4c95"
    mighty_cab(blue)
    chassis(1.2, length - 0.1, 0.62, 0.84, 0.4)
    box(1.75, 2.3, 0.45, 0.95, 0.42, 0.84, BLACK, 0.02)
    cylinder(2.3, 3.2, -0.72, 0.66, 0.23, STEEL)
    for s in (1, -1):
        wheel(1.11, s, 0.95, 0.385, 0.21, face="steel", rim=0.6)
        wheel(rear_axle, s, 0.98, 0.385, 0.2, pair=True, face="dish", rim=0.6)
        mudguard(rear_axle, 0.385, s * 0.52, s * 0.99, 0.07)
    if boom:
        crane(bed - 0.42, 1.03, 1.41, length - bed)
    flatbed(bed, length - 0.03, 1.03, 1.03, 1.41, blue, "#5b7fa8", frame=None if boom else 2.3, panels=2, hinges=3, cap=False, grooves=(0.22, 0.62), low=0.12)
    tail(length - 0.03, 1.0, 0.74, wide=0.36, high=0.13)
    return {"length": length, "load": (bed + 0.05, length - 0.08, 0.99, 1.03, 1.41), "tall": 0.55 if boom else 1}  # clear of the boom


def mayati():
    """2.5 tonnes: 6210 x 2080 x 2345, wheelbase 3400."""
    return mighty(6.21, 1.82, 4.51)


def kran():
    """The same truck with a crane behind its cab."""
    return mighty(6.9, 2.62, 5.0, boom=True)


def tonn5():
    """Hyundai Mega Truck (HD120), the five-tonne class: 2400 wide, 2660 high."""
    white, blue = "#d6dadd", "#24589f"
    front, side, rear = Skin(-1.25, 1.25, 0, 2.9, white), Skin(-0.1, 2.3, 0, 2.9, white), Skin(-1.25, 1.25, 0, 2.9, white)
    wheel_at = (1.32, 0.48, 0.6)
    front.poly([(-0.99, 1.66), (-0.5, 1.61), (0.5, 1.61), (0.99, 1.66), (1.03, 1.73), (0.97, 2.35), (0.9, 2.42), (-0.9, 2.42), (-0.97, 2.35), (-1.03, 1.73)], GLASS, 0.06, "#0d0f12", 0.035)
    front.both("line", [(0.86, 1.52), (0.78, 1.2)], width=0.014)
    front.line([(-0.86, 1.52), (0.86, 1.52)], width=0.012)
    front.both("poly", [(0.95, 1.26), (0.99, 1.26), (1.01, 1.48), (0.96, 1.48)], "#17191c", 0.5)
    front.both("poly", [(0.53, 0.93), (0.5, 1.13), (0.84, 1.13), (0.84, 0.93)], LAMP, 0.1, "#30343a", 0.014)
    front.both("poly", [(0.86, 0.93), (0.86, 1.13), (1.2, 1.13), (1.2, 0.93)], "#f3f0ea", 0.1, "#30343a", 0.012)
    for s in (1, -1):
        for y in (0.61, 0.75):
            front.ellipse(s * y, 1.03, 0.06, 0.07, "#9ba7b1", 0.06)
        front.poly([(s * 0.5, 1.535), (s * 0.78, 1.535), (s * 0.78, 1.57), (s * 0.5, 1.57)], "#1b1d21", 0.5)
    side.poly([(-0.1, 0.93), (0.16, 0.93), (0.16, 1.13), (-0.1, 1.13)], "#f3f0ea", 0.1, "#30343a", 0.012)
    side.poly([(-0.1, 0.4), (-0.1, 0.88), (0.74, 0.88), (0.9, 1.0), (1.2, 1.1), (1.5, 1.1), (1.75, 0.98), (2.3, 0.94), (2.3, 0.4)], "#1c1e22", 0.6)
    side.poly([(0.27, 1.06), (0.42, 1.06), (0.42, 1.13), (0.27, 1.13)], AMBER, 0.2)
    cab_sides(side, white, front=0.21, back=1.42, low=0.88, waist=1.68, top=2.36, lean=0.2, wheel=wheel_at, handle=1.38)
    side.poly([(1.52, 1.7), (1.78, 1.7), (1.8, 1.75), (1.8, 2.3), (1.76, 2.36), (1.52, 2.36)], GLASS, 0.06, "#0d0f12", 0.025)
    side.line([(0.21, 1.6), (1.95, 1.62)], shade(white, 0.86), 0.025)
    rear.poly([(-0.6, 1.75), (0.6, 1.75), (0.62, 2.25), (-0.62, 2.25)], GLASS, 0.06, "#0d0f12", 0.03)
    upright(front, side, rear, 1.95, 1.12, 2.66, low=0.62, waist=1.62, lean=0.24, wheel=wheel_at, corner=0.2, roof=0.17, narrow=0.95)
    both(lambda s: arch(1.32, 0.48, 0.61, s * 1.11, BLACK, 0, 180, 0.035))
    grille([(-0.42, 0.9), (0.42, 0.9), (0.5, 1.13), (0.5, 1.2), (-0.5, 1.2), (-0.5, 1.13)], [(0.97, 0.4), (1.04, 0.43), (1.11, 0.46)], bar="#3f444b")
    low, end = Skin(-1.25, 1.25, 0.3, 1.1, white), Skin(-0.2, 0.4, 0.3, 1.1, white)
    low.both("poly", [(0.28, 0.6), (0.43, 0.6), (0.43, 0.74), (0.28, 0.74)], "#15171a", 0.6)
    low.both("poly", [(0.7, 0.62), (0.92, 0.62), (0.93, 0.73), (0.7, 0.73)], LAMP, 0.1, "#30343a", 0.014)
    bumper(low, end, 0.5, 0.86, 1.14, 0.24, 0.07)
    box(-0.095, -0.06, -0.24, 0.24, 0.6, 0.74, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.14, 1.13, 1.72, 0.46, 0.22, BLACK, s=s, arm=0.1, stalk="bar", thick=0.12))
    wiper(0.03, 0.1, 1.66, 0.85, 1.72, 0.33)
    wiper(0.03, -0.75, 1.66, 0.0, 1.72, 0.33)
    chassis(1.4, 7.75, 0.75, 1.0, 0.42)
    box(2.2, 2.9, 0.5, 1.08, 0.5, 0.98, BLACK, 0.02)
    cylinder(2.2, 3.5, -0.8, 0.78, 0.29, STEEL)
    guard_rail(3.0, 5.0, 1.12)
    for s in (1, -1):
        wheel(1.32, s, 1.08, 0.48, 0.24, face="steel", rim=0.58)
        wheel(5.72, s, 1.12, 0.48, 0.23, pair=True, face="dish", rim=0.58)
        mudguard(5.72, 0.48, s * 0.6, s * 1.13, 0.08)
    flatbed(2.12, 7.87, 1.18, 1.2, 1.72, blue, "#7f97ad", frame=2.6, panels=3, hinges=2, cap=False, grooves=(0.16, 0.45, 0.72), low=0.14)
    tail(7.87, 1.12, 0.88, wide=0.42, high=0.15)
    return {"length": 7.9, "load": (2.2, 7.8, 1.14, 1.2, 1.72)}


def trago_cab(color, high=2.95):
    """The cab of Hyundai's heavy trucks (HD270, HD600): a broad face, a black grille in two parts, lamps above the bumper."""
    front, side, rear = Skin(-1.35, 1.35, 0, 3.4, color), Skin(-0.1, 2.4, 0, 3.4, color), Skin(-1.35, 1.35, 0, 3.4, color)
    wheel_at = (1.45, 0.53, 0.66)
    front.poly([(-1.08, 1.93), (-0.5, 1.88), (0.5, 1.88), (1.08, 1.93), (1.13, 2.0), (1.07, 2.65), (1.0, 2.72), (-1.0, 2.72), (-1.07, 2.65), (-1.13, 2.0)], GLASS, 0.06, "#0d0f12", 0.035)
    front.line([(-1.1, 1.77), (1.1, 1.77)], width=0.014)
    front.line([(-1.2, 1.38), (1.2, 1.38)], width=0.018)
    front.both("line", [(0.93, 1.77), (0.9, 1.38)], width=0.012)
    front.both("poly", [(1.0, 1.48), (1.06, 1.48), (1.07, 1.74), (1.01, 1.74)], "#17191c", 0.5)
    front.both("poly", [(0.7, 1.05), (0.72, 1.31), (1.3, 1.31), (1.3, 1.05)], LAMP, 0.1, "#30343a", 0.016)
    for s in (1, -1):
        for y in (0.81, 0.98):
            front.ellipse(s * y, 1.17, 0.072, 0.085, "#9ba7b1", 0.06)
        front.poly([(s * 0.52, 1.8), (s * 0.86, 1.8), (s * 0.86, 1.84), (s * 0.52, 1.84)], "#1b1d21", 0.5)
    side.poly([(-0.1, 1.05), (0.14, 1.05), (0.14, 1.31), (-0.1, 1.31)], LAMP, 0.1, "#30343a", 0.014)
    side.poly([(-0.1, 0.4), (-0.1, 1.0), (0.8, 1.0), (0.95, 1.15), (1.25, 1.28), (1.65, 1.28), (1.95, 1.12), (2.4, 1.08), (2.4, 0.4)], "#1c1e22", 0.6)
    side.poly([(0.27, 1.42), (0.42, 1.42), (0.42, 1.49), (0.27, 1.49)], AMBER, 0.2)
    cab_sides(side, color, front=0.2, back=1.42, low=1.0, waist=1.94, top=2.64, lean=0.15, wheel=wheel_at, handle=1.58)
    side.poly([(1.54, 1.96), (1.78, 1.96), (1.8, 2.0), (1.8, 2.56), (1.76, 2.62), (1.54, 2.62)], GLASS, 0.06, "#0d0f12", 0.03)
    side.line([(0.2, 1.84), (2.1, 1.86)], shade(color, 0.84), 0.03)
    upright(front, side, rear, 2.12, 1.23, high, low=0.75, waist=1.88, lean=0.18, wheel=wheel_at, corner=0.17, roof=0.17, narrow=0.96)
    both(lambda s: arch(1.45, 0.53, 0.67, s * 1.215, BLACK, 5, 175, 0.04))
    grille([(-0.52, 1.42), (0.52, 1.42), (0.55, 1.56), (0.52, 1.62), (-0.52, 1.62), (-0.55, 1.56)], [(1.52, 0.46)], bar="#3f444b")
    grille([(-0.42, 1.04), (0.42, 1.04), (0.5, 1.12), (0.54, 1.36), (-0.54, 1.36), (-0.5, 1.12)], [(1.12, 0.44), (1.28, 0.48)], bar="#3f444b")
    low, end = Skin(-1.35, 1.35, 0.4, 1.2, color), Skin(-0.2, 0.4, 0.4, 1.2, color)
    low.poly([(-0.62, 0.72), (0.62, 0.72), (0.66, 0.86), (-0.66, 0.86)], "#15171a", 0.6)
    low.both("poly", [(0.76, 0.72), (1.02, 0.72), (1.03, 0.85), (0.74, 0.85)], LAMP, 0.1, "#1b1d21", 0.03)
    bumper(low, end, 0.58, 1.0, 1.245, 0.24, 0.07)
    box(-0.1, -0.06, -0.25, 0.25, 0.71, 0.86, ("#eef0f2", 0.4), 0.004)
    both(lambda s: mirror(0.12, 1.24, 2.0, 0.56, 0.23, BLACK, s=s, arm=0.1, stalk="bar", thick=0.13))
    for y in (-0.8, -0.1, 0.55):
        wiper(0.03, y - 0.15, 1.93, y + 0.4, 1.99, 0.25)


def samosval():
    """Hyundai HD270 6x4 tipper, about 7700 x 2495 x 3200."""
    red = "#a8201a"
    trago_cab(red)
    chassis(1.4, 7.7, 0.85, 1.2, 0.42)
    box(2.35, 3.0, 0.5, 1.15, 0.6, 1.15, BLACK, 0.02)
    cylinder(2.4, 3.7, -0.85, 0.85, 0.32, STEEL)
    box(2.18, 2.42, -0.9, 0.9, 1.1, 2.3, BLACK, 0.03)
    for s in (1, -1):
        wheel(1.45, s, 1.2, 0.53, 0.29, face="steel", rim=0.56)
        for x in (5.05, 6.4):
            wheel(x, s, 1.21, 0.53, 0.28, pair=True, face="dish", rim=0.56)
    tipper(2.55, 7.85, 1.18, 1.35, 2.5, red, 1.5)
    tail(7.75, 1.1, 0.98, wide=0.45, high=0.15)
    return {"length": 8.03, "load_up": lambda: heap(2.6, 7.9, 1.12, 1.35, 2.5)}


def shlanz():
    """A tractor with a covered trailer, shortened so that it still reads at the size of a map marker. Loaded, the cover is off."""
    white, blue, length = "#d6dadd", "#24589f", 12.6
    trago_cab(white)
    fairing(0.6, 2.2, 1.12, 2.86, 3.72, (white, 0.3, 0, 0.12))
    chassis(1.4, 5.9, 0.8, 1.08, 0.42)
    cylinder(2.35, 3.5, -0.85, 0.85, 0.33, STEEL)
    box(2.35, 3.0, 0.5, 1.15, 0.55, 1.1, BLACK, 0.02)
    lathe_up(4.3, 0, 1.08, [(0.45, 0), (0.45, 0.16), (0, 0.16)], BLACK)
    for s in (1, -1):
        wheel(1.45, s, 1.2, 0.52, 0.29, face="steel", rim=0.58)
        for x in (3.95, 5.25):
            wheel(x, s, 1.21, 0.52, 0.28, pair=True, face="dish", rim=0.58)
            mudguard(x, 0.52, s * 0.6, s * 1.22, 0.06, start=30, end=150)
        for x in (8.95, 10.2, 11.45):
            wheel(x, s, 1.21, 0.52, 0.28, pair=True, face="dish", rim=0.58)
        box(6.9, 7.05, s * 0.75, s * 0.9, 0.25, 1.2, STEEL, 0.01)
    chassis(2.95, length - 0.1, 1.22, 1.36, 0.45)
    guard_rail(7.2, 8.35, 1.2, (0.62, 0.86))
    tail(length - 0.02, 1.15, 1.12, wide=0.45, high=0.15)
    return {"length": length, "body": lambda loaded: flatbed(2.75, length, 1.22, 1.45, 2.1, blue, "#8a9aa8", frame=2.9, panels=5, hinges=2, cap=False, low=0.12) if loaded else curtain(2.75, length, 1.22, 1.42, 3.75, blue),
            "load": (2.85, length - 0.1, 1.17, 1.45, 2.1)}


TRUCKS = {t.__name__: t for t in (porter, bongo, amjirgaa, mayati, kran, tonn5, samosval, shlanz)}


def studio():
    """Camera and light turn together around the truck, so that on the screen the light always comes from the upper left."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.render.film_transparent = True
    scene.render.use_persistent_data = True
    scene.render.threads_mode, scene.render.threads = "FIXED", 4 if "--look" in sys.argv else 1
    scene.view_settings.view_transform = "Standard"
    world = scene.world = bpy.data.worlds.new("sky")
    n, l = world.node_tree.nodes, world.node_tree.links
    where, split, ramp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (0.3, 0.31, 0.33, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.75, (0.95, 0.98, 1.0, 1)
    l.new(where.outputs["Generated"], split.inputs[0])
    l.new(split.outputs["Z"], ramp.inputs[0])
    l.new(ramp.outputs[0], n["Background"].inputs[0])
    n["Background"].inputs[1].default_value = 0.72

    link = scene.collection.objects.link
    rig = bpy.data.objects.new("rig", None)
    link(rig)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    camera.data.clip_end = 200
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 2.4, math.radians(9)
    sun.rotation_euler = (math.radians(-16), math.radians(-28), 0)
    for o in (camera, sun):
        o.parent = rig
        link(o)
    scene.camera = camera
    bpy.ops.mesh.primitive_plane_add(size=80)
    bpy.context.object.is_shadow_catcher = True
    return rig, camera


def shoot(rig, camera, heading, size, across_m, tilt, ground, slanted=False, samples=12, fine=1.5, right=0.0):
    """The truck pointing `heading` radians clockwise from the top of the screen."""
    t = math.radians(tilt)
    # Seen at a slant, north-south is shortened. Turn the truck so that it lines up with the street on the flat map.
    turn = heading if slanted else math.atan2(math.sin(heading), math.cos(heading) / math.sin(t))
    rig.rotation_euler = (0, 0, turn - math.pi / 2)
    camera.location = (0, -50 * math.cos(t), 50 * math.sin(t))
    camera.rotation_euler = (math.pi / 2 - t, 0, 0)
    camera.data.ortho_scale = across_m
    camera.data.shift_y = ground - 0.5
    camera.data.shift_x = right
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.resolution_x = scene.render.resolution_y = round(size * fine)
    with tempfile.NamedTemporaryFile(suffix=".png") as f:
        scene.render.filepath = f.name
        bpy.ops.render.render(write_still=True)
        picture = Image.open(f.name).convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")
    return clean(picture)


def clean(picture):
    """Takes off the faint haze around the shadow, which would show as a square on the map and triple the size of the file.
    A long truck's shadow reaches past the picture: there it fades out instead of ending in a straight line."""
    pixels = np.array(picture).astype(float)
    alpha = np.clip((pixels[..., 3] - 22) * 255 / 233, 0, 255)
    fade = np.clip((picture.width - 1 - np.arange(picture.width)) / (picture.width * 0.16), 0, 1)
    shadow = (pixels[..., :3].max(axis=2) < 30) & (alpha < 200)
    pixels[..., 3] = np.where(shadow, alpha * (fade * fade * (3 - 2 * fade)), alpha)
    return Image.fromarray(pixels.round().astype(np.uint8), "RGBA")


def build(name, loaded):
    clear()
    truck = TRUCKS[name]()
    if "body" in truck:
        truck["body"](loaded)
    if loaded:
        truck.get("load_up", lambda: cargo(*truck["load"], scale=truck["load"][2] / 0.8, tall=truck.get("tall", 1)))()
    for o in bpy.context.scene.collection.objects:
        o.location.x += truck["length"] / 2
    return truck, *studio()


def look(name):
    folder = Path("/tmp/trucks")
    folder.mkdir(exist_ok=True)
    truck, rig, camera = build(name, "--full" in sys.argv)
    wide = truck["length"] * 1.12
    views = [(118, 24, 0.62), (90, 2, 0.75), (180, 2, 0.75), (0, 6, 0.75), (300, 30, 0.6), (140, 12, 0.7)]
    sheet = Image.new("RGB", (2100, 1400), "#dfe3e6")
    for i, (heading, tilt, ground) in enumerate(views[:int(os.environ.get("VIEWS", 6))]):
        close = wide * (0.62 if i in (2, 3) else 1)
        p = shoot(rig, camera, math.radians(heading), 700, close, tilt, ground, slanted=True, samples=12, fine=1)
        sheet.paste(p, (i % 3 * 700, i // 3 * 700), p)
    sheet.save(folder / f"{name}.png")


WEB = Path(__file__).resolve().parent.parent / "public/trucks"
APP = Path(__file__).resolve().parent.parent.parent / "driver/assets/trucks"
VERSION = Path(__file__).resolve().parent.parent / "lib/truck-pictures.json"


def stamp():
    """Goes into the pictures' addresses on the site, so that a page never shows an old picture beside a new one."""
    digest = hashlib.sha256(b"".join(f.read_bytes() for f in sorted(WEB.glob("*.webp")))).hexdigest()
    VERSION.write_text(json.dumps({"version": digest[:8]}) + "\n")


def draw(name, loaded):
    """All the pictures of one truck."""
    truck, rig, camera = build(name, loaded)
    folder, stem = (APP, f"{name}-full") if loaded else (WEB, name)
    for end, tilt, slanted in () if "--photo" in sys.argv else (("", MAP_TILT, False), ("-3d", SLANTED_TILT, True)):
        sheet = Image.new("RGBA", (COLUMNS * SIZE, FRAMES // COLUMNS * SIZE))
        for i in range(FRAMES):
            frame = shoot(rig, camera, i / FRAMES * 2 * math.pi, SIZE, span(truck["length"]), tilt, GROUND, slanted)
            sheet.paste(frame, (i % COLUMNS * SIZE, i // COLUMNS * SIZE))
        sheet.save(folder / f"{stem}{end}.webp", quality=80, alpha_quality=75, method=6)
    # The picture in lists; each truck fills it, with room for its shadow at the right.
    portrait = shoot(rig, camera, math.radians(118), PORTRAIT, max(truck["length"] * 1.14 + 0.1, 4.4), 24, 0.62, True, samples=48, right=0.045)
    portrait.save(folder / f"{stem}-photo.webp", quality=88, alpha_quality=92, method=6)
    if not loaded:
        for end in ("", "-3d", "-photo"):
            shutil.copyfile(folder / f"{stem}{end}.webp", APP / f"{stem}{end}.webp")
    print("drawn", stem, flush=True)


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("-")] or list(TRUCKS)
    if "--look" in sys.argv:
        for name in names:
            look(name)
    elif "--one" in sys.argv:
        draw(names[0], "--full" in sys.argv)
    else:
        for folder in (WEB, APP):
            folder.mkdir(parents=True, exist_ok=True)
        # Each in a process of its own, as many at once as there are processors.
        waiting = [[sys.executable, __file__, name, "--one", *full, *(a for a in sys.argv if a == "--photo")] for name in names for full in ([], ["--full"])]
        running, failed = [], False
        while waiting or running:
            while waiting and len(running) < (os.cpu_count() or 1):
                running.append(subprocess.Popen(waiting.pop(0), stdout=subprocess.DEVNULL))
            running[0].wait()
            failed |= running.pop(0).returncode != 0
        stamp()
        sys.exit(failed)


if __name__ == "__main__":
    main()
