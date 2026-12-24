"""Traces public/wgf-symbol-3d.png into the vector data used by the Christmas page (/natal).

Writes src/natal/symbol.json (outline, holes, light positions) and src/natal/symbol.webp (texture).
Coordinates are normalised: x in [-1, 1], y up, centred on the symbol.
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "natal"

rgba = np.array(Image.open(ROOT / "public" / "wgf-symbol-3d.png").convert("RGBA"))
alpha = rgba[..., 3]
ys, xs = np.where(alpha > 127)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
cx, cy, half = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2

K = 4  # trace on an upscaled, smoothed mask for sub-pixel edges
mask = cv2.resize(alpha, None, fx=K, fy=K, interpolation=cv2.INTER_CUBIC)
mask = (cv2.GaussianBlur(mask, (0, 0), 3) > 127).astype(np.uint8)


def norm(px, py):
    return [round(float((px - cx) / half), 4), round(float((cy - py) / half), 4)]


contours, tree = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
shapes = {}
for i, c in enumerate(contours):
    if cv2.contourArea(c) < 60 * K * K:
        continue
    pts = cv2.approxPolyDP(c, 0.45 * K, True)[:, 0, :]
    ring = [norm((p[0] + 0.5) / K - 0.5, (p[1] + 0.5) / K - 0.5) for p in pts]
    parent = tree[0][i][3]
    if parent < 0:
        shapes.setdefault(i, {"holes": []})["outline"] = ring
    else:
        shapes.setdefault(parent, {"holes": []})["holes"].append(ring)

# Discs are the only places much thicker than the bars: peaks of the distance transform.
dist = cv2.distanceTransform((alpha > 127).astype(np.uint8), cv2.DIST_L2, 5)
nodes, work = [], dist.copy()
while True:
    _, r, _, (px, py) = cv2.minMaxLoc(work)
    if r < 13:
        break
    patch = rgba[py - 4 : py + 5, px - 4 : px + 5, :3].reshape(-1, 3).mean(0)
    nodes.append({"p": norm(px, py), "r": round(r / half, 4), "c": "#%02x%02x%02x" % tuple(int(v) for v in patch)})
    cv2.circle(work, (px, py), int(r * 1.5), 0, -1)
nodes.sort(key=lambda n: n["p"][0])

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "symbol.json").write_text(json.dumps({"shapes": [s for s in shapes.values() if "outline" in s], "lights": nodes}, separators=(",", ":")))

# Square texture covering x, y in [-1, 1]; colours bleed past the edge so bevels never sample transparent pixels.
crop = cv2.warpAffine(rgba, np.float32([[1, 0, half - cx], [0, 1, half - cy]]), (int(2 * half) + 1,) * 2)
rgb = crop[..., :3].copy()
hole = (crop[..., 3] < 250).astype(np.uint8)
hole = cv2.dilate(hole, np.ones((3, 3), np.uint8))
small = cv2.inpaint(cv2.resize(rgb, (512, 512), interpolation=cv2.INTER_AREA), cv2.resize(hole, (512, 512), interpolation=cv2.INTER_NEAREST), 3, cv2.INPAINT_TELEA)
Image.fromarray(small).save(OUT / "symbol.webp", quality=86)

print("shapes", [(len(s["outline"]), len(s["holes"])) for s in shapes.values()], "lights", len(nodes))
print("json", (OUT / "symbol.json").stat().st_size, "webp", (OUT / "symbol.webp").stat().st_size)
