#!/usr/bin/env python3
"""Build transparent PI bubble WebP assets from the orb-emotions reference jpgs.

The source jpgs stay on branch ref/orb-emotions and are not committed.
Run from the repo root:
  python3 scripts/build-pi-bubble-assets.py
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "pi"
REF_BRANCH = "origin/ref/orb-emotions"
GLASS_SIZE = 768
PROP_MAX = 512
WEBP_QUALITY = 85
SPACE_MAX_BYTES = 250_000
GLASS_MAX_BYTES = 200_000


def fetch_ref(name: str) -> Path:
    local = ROOT / "docs" / "ref" / name
    if local.exists():
        return local
    dest = Path("/tmp/orb-ref") / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.check_call(["git", "fetch", "origin", "ref/orb-emotions"], cwd=ROOT)
    data = subprocess.check_output(["git", "show", f"{REF_BRANCH}:docs/ref/{name}"], cwd=ROOT)
    dest.write_bytes(data)
    return dest


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def key_luma(rgb: np.ndarray, low: float, high: float, floor: float = 0.0) -> np.ndarray:
    """Black -> transparent. Un-premultiply colour that was drawn over black."""
    lum = rgb.max(axis=2).astype(np.float32)
    alpha = smoothstep(low, high, lum)
    alpha = np.where(lum <= floor, 0.0, alpha)
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = np.clip(rgb.astype(np.float32) / a, 0, 255)
    colour = np.where(alpha[..., None] < 0.01, 0, colour)
    out = np.dstack([colour, alpha * 255.0]).astype(np.uint8)
    return out


def content_bbox(alpha: np.ndarray, thr: int = 8, pad: int = 10) -> tuple[int, int, int, int]:
    ys, xs = np.where(alpha > thr)
    h, w = alpha.shape
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(w, int(xs.max()) + pad + 1)
    y1 = min(h, int(ys.max()) + pad + 1)
    return x0, y0, x1, y1


def save_webp(rgba: np.ndarray, path: Path, quality: int = WEBP_QUALITY) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, "RGBA").save(path, "WEBP", quality=quality, method=6)
    print(f"{path.relative_to(ROOT)} {path.stat().st_size} bytes {rgba.shape[1]}x{rgba.shape[0]}")


def estimate_sphere(rgb: np.ndarray) -> tuple[float, float, float]:
    """Fit the glass sphere from its luminous silhouette, not the specular highlight."""
    lum = rgb.max(axis=2).astype(np.float32)
    mask = lum > 48
    ys, xs = np.where(mask)
    cx = float((xs.min() + xs.max()) / 2)
    cy = float((ys.min() + ys.max()) / 2)
    h, w = lum.shape
    best_r, best_lum = 0.0, -1.0
    # Outer glass rim is the brightest circle around the silhouette centre.
    span = min(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    for r in np.linspace(span * 0.86, span * 1.02, 40):
        ang = np.linspace(0, 2 * np.pi, 360, endpoint=False)
        sx = np.clip((cx + np.cos(ang) * r).astype(int), 0, w - 1)
        sy = np.clip((cy + np.sin(ang) * r).astype(int), 0, h - 1)
        mean_lum = float(lum[sy, sx].mean())
        if mean_lum > best_lum:
            best_lum = mean_lum
            best_r = float(r)
    return cx, cy, best_r


def box_blur(img: np.ndarray, radius: int) -> np.ndarray:
    pad = np.pad(img, radius, mode="edge")
    integ = np.pad(pad, ((1, 0), (1, 0)), mode="constant").cumsum(0).cumsum(1)
    k = radius * 2 + 1
    total = integ[k:, k:] - integ[:-k, k:] - integ[k:, :-k] + integ[:-k, :-k]
    return total / float(k * k)


def erase_top_ring(rgb: np.ndarray, cx: float, cy: float, radius: float) -> np.ndarray:
    """Remove the baked inner ellipse at the top of the glass. Keep the bottom base."""
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    lum = rgb.max(axis=2).astype(np.float32)
    sat = lum - rgb.min(axis=2).astype(np.float32)
    # The lip sits on the upper glass, inset from the outer rim.
    rcx = cx
    rcy = cy - radius * 0.838
    rx = radius * 0.54
    ry = radius * 0.17
    ell = ((xx - rcx) / rx) ** 2 + ((yy - rcy) / ry) ** 2
    # Keep the bright outer rim and the left specular. The bottom base ellipse is outside this band.
    protect = (dist > radius * 0.968) | ((dist > radius * 0.935) & (lum > 175) & (sat < 70))
    protect |= (yy < cy - radius * 0.98) & (dist > radius * 0.90)
    mask = (ell < 1.48) & (yy >= cy - radius * 0.98) & (yy <= cy - radius * 0.62) & ~protect
    cyan = (
        (rgb[:, :, 2] > rgb[:, :, 0] + 32)
        & (lum > 100)
        & (yy >= cy - radius * 0.98)
        & (yy <= cy - radius * 0.68)
        & (dist < radius * 0.966)
        & ~protect
    )
    mask |= cyan
    mask_img = Image.fromarray((mask.astype(np.uint8) * 255), "L").filter(ImageFilter.MaxFilter(9))
    mask = (
        (np.array(mask_img) > 40)
        & ~protect
        & (dist < radius * 0.964)
        & (yy >= cy - radius * 1.0)
        & (yy <= cy - radius * 0.58)
    )
    if not mask.any():
        return rgb

    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    hole = mask.astype(np.uint8) * 255
    filled = cv2.inpaint(bgr, hole, 7, cv2.INPAINT_TELEA)
    filled = cv2.inpaint(filled, hole, 5, cv2.INPAINT_NS)
    out = cv2.cvtColor(filled, cv2.COLOR_BGR2RGB).astype(np.float32)
    feather = np.array(
        Image.fromarray(hole, "L").filter(ImageFilter.GaussianBlur(1.4))
    ).astype(np.float32) / 255.0
    feather = np.where(protect, 0.0, feather)
    mixed = rgb.astype(np.float32) * (1.0 - feather[..., None]) + out * feather[..., None]
    mixed = np.where(protect[..., None], rgb.astype(np.float32), mixed)
    return np.clip(mixed, 0, 255).astype(np.uint8)


def key_glass(rgb: np.ndarray) -> np.ndarray:
    """Keep a dark glass core for the face. Drop the black surround and halo."""
    h, w = rgb.shape[:2]
    cx, cy, radius = estimate_sphere(rgb)
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    lum = rgb.max(axis=2).astype(np.float32)
    # Interior stays dark so the eyes read. The rim is keyed inside the glass
    # edge. The noring base has no orbit, so nothing luminous should survive
    # past the glass rim.
    core = smoothstep(radius * 0.90, radius * 0.78, dist) * 0.94
    rim_zone = dist <= radius * 1.02
    rim = smoothstep(18.0, 70.0, lum)
    outer = smoothstep(56.0, 130.0, lum)
    alpha = np.where(rim_zone, np.maximum(core, rim), outer * smoothstep(radius * 1.06, radius * 1.01, dist))
    alpha = np.where(dist > radius * 1.012, 0.0, alpha)
    # Drop the dark fringe just outside the rim so petals stay visible.
    alpha = np.where((dist > radius * 0.992) & (lum < 42.0), 0.0, alpha)
    # Contact shadow under the sphere is part of the black plate, not the glass.
    below = (yy > cy + radius * 0.78) & (dist > radius * 0.90)
    alpha = np.where(below, alpha * smoothstep(58.0, 128.0, lum), alpha)
    alpha = np.where((yy > cy + radius * 0.92) & (lum < 88.0), 0.0, alpha)
    # Soften the outer rim so light and petal backgrounds do not pick up a dark ring.
    rim_fade = (dist > radius * 0.985) & (lum < 86.0)
    alpha = np.where(rim_fade, alpha * smoothstep(28.0, 86.0, lum), alpha)
    alpha = np.where((dist > radius * 1.04) & (lum < 70.0), 0.0, alpha)
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = rgb.astype(np.float32)
    bright = lum >= 36.0
    colour = np.where(bright[..., None], np.clip(colour / a, 0, 255), colour)
    colour = np.where(alpha[..., None] < 0.01, 0, colour)
    return np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)


def estimate_glow_sphere(rgb: np.ndarray) -> tuple[float, float, float]:
    """Fit the luminous soap bubble. The rim falls off sharply onto black."""
    lum = rgb.max(axis=2).astype(np.float32)
    mask = lum > 28
    ys, xs = np.where(mask)
    cx = float((xs.min() + xs.max()) / 2)
    cy = float((ys.min() + ys.max()) / 2)
    h, w = lum.shape
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    best_r, best = 0.0, -1.0
    span = min(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    for r in np.linspace(span * 0.90, span * 1.04, 48):
        ring = (dist >= r - 1.2) & (dist <= r + 1.2)
        mean_lum = float(lum[ring].mean()) if ring.any() else 0.0
        if mean_lum > best:
            best = mean_lum
            best_r = float(r)
    return cx, cy, best_r


def key_glow_glass(rgb: np.ndarray) -> tuple[np.ndarray, tuple[float, float, float]]:
    """Keep the luminous interior fully opaque. Key only the outer glow."""
    h, w = rgb.shape[:2]
    cx, cy, radius = estimate_glow_sphere(rgb)
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    lum = rgb.max(axis=2).astype(np.float32)
    inside = dist <= radius * 0.985
    rim = (dist > radius * 0.985) & (dist <= radius * 1.045)
    glow = dist > radius * 1.045
    alpha = np.zeros((h, w), dtype=np.float32)
    alpha = np.where(inside, 1.0, alpha)
    # Soft rim: stay opaque while the glass edge is bright, then fall with luminance.
    rim_a = np.maximum(smoothstep(radius * 1.045, radius * 0.985, dist), smoothstep(10.0, 48.0, lum))
    alpha = np.where(rim, np.clip(rim_a, 0.0, 1.0), alpha)
    glow_a = smoothstep(8.0, 42.0, lum) * smoothstep(radius * 1.12, radius * 1.02, dist)
    alpha = np.where(glow, glow_a, alpha)
    alpha = np.where(dist > radius * 1.14, 0.0, alpha)
    colour = rgb.astype(np.float32)
    # Un-premultiply only the keyed fringe. The interior is already the lit bubble.
    fringe = (alpha > 0.02) & (alpha < 0.98) & ~inside
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = np.where(fringe[..., None], np.clip(colour / a, 0, 255), colour)
    colour = np.where(alpha[..., None] < 0.01, 0, colour)
    rgba = np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)
    return rgba, (cx, cy, radius)


def fit_glow_glass(src: Path) -> dict:
    rgb = np.array(Image.open(src).convert("RGB"))
    keyed, (cx, cy, radius) = key_glow_glass(rgb)
    x0, y0, x1, y1 = content_bbox(keyed[:, :, 3], thr=8, pad=6)
    crop = keyed[y0:y1, x0:x1]
    im = Image.fromarray(crop, "RGBA")
    scale = GLASS_SIZE / max(im.size)
    nw, nh = max(1, round(im.size[0] * scale)), max(1, round(im.size[1] * scale))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (GLASS_SIZE, GLASS_SIZE), (0, 0, 0, 0))
    ox = (GLASS_SIZE - nw) // 2
    oy = (GLASS_SIZE - nh) // 2
    canvas.paste(im, (ox, oy), im)
    arr = np.array(canvas)
    alpha = arr[:, :, 3]
    solid = alpha > 80
    ys, xs = np.where(solid)
    cx2 = float((xs.min() + xs.max()) / 2)
    cy2 = float((ys.min() + ys.max()) / 2)
    radius2 = float(min(xs.max() - xs.min(), ys.max() - ys.min()) / 2)
    shift_x = int(round(GLASS_SIZE / 2 - cx2))
    shift_y = int(round(GLASS_SIZE / 2 - cy2))
    if shift_x or shift_y:
        shifted = Image.new("RGBA", (GLASS_SIZE, GLASS_SIZE), (0, 0, 0, 0))
        shifted.paste(canvas, (shift_x, shift_y), canvas)
        canvas = shifted
        arr = np.array(canvas)
        cx2 += shift_x
        cy2 += shift_y
    # Quality search so the luminous bubble stays under the ship budget.
    arr = clean_glass_rim(arr)
    quality = 86
    path = OUT / "glass.webp"
    while quality >= 62:
        save_webp(arr, path, quality=quality)
        if path.stat().st_size <= GLASS_MAX_BYTES:
            break
        quality -= 4
    meta = {
        "size": GLASS_SIZE,
        "cx": round(cx2 / GLASS_SIZE, 4),
        "cy": round(cy2 / GLASS_SIZE, 4),
        "radius": round(radius2 / GLASS_SIZE, 4),
    }
    (OUT / "glass-meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("glow glass meta", meta, "q", quality)
    return meta


def key_glow_sprite(crop: np.ndarray, low: float = 10.0, high: float = 46.0) -> np.ndarray:
    """Black surround drops out. Bright glass, eyes, and droplets stay."""
    lum = crop.max(axis=2).astype(np.float32)
    alpha = smoothstep(low, high, lum)
    alpha = np.where(lum < low * 0.55, 0.0, alpha)
    # Soften the matte without eating the bright core.
    alpha_img = Image.fromarray(np.clip(alpha * 255.0, 0, 255).astype(np.uint8), "L")
    alpha = np.array(alpha_img.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) / 255.0
    alpha = np.where(lum > high + 30, np.maximum(alpha, 0.96), alpha)
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = crop.astype(np.float32)
    fringe = (alpha > 0.03) & (alpha < 0.97)
    colour = np.where(fringe[..., None], np.clip(colour / a, 0, 255), colour)
    colour = np.where(alpha[..., None] < 0.015, 0, colour)
    return np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)


def save_sprite(rgba: np.ndarray, path: Path, max_side: int, quality: int = 86) -> dict:
    x0, y0, x1, y1 = content_bbox(rgba[:, :, 3], thr=10, pad=6)
    sprite = rgba[y0:y1, x0:x1]
    im = Image.fromarray(sprite, "RGBA")
    scale = min(1.0, max_side / max(im.size))
    if scale < 1:
        im = im.resize(
            (max(1, round(im.size[0] * scale)), max(1, round(im.size[1] * scale))),
            Image.Resampling.LANCZOS,
        )
    arr = np.array(im)
    save_webp(arr, path, quality=quality)
    return {"w": int(arr.shape[1]), "h": int(arr.shape[0])}


def split_droplets(rgb: np.ndarray) -> list[np.ndarray]:
    """Cut each soap bubble on its own radius. Neighbours stay out of the crop."""
    lum = rgb.max(axis=2).astype(np.float32)
    mask = (lum > 18).astype(np.uint8)
    dist = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    kernel = np.ones((15, 15), np.uint8)
    peaks = (dist >= cv2.dilate(dist, kernel) - 0.1) & (dist > 10)
    n, lab, st, cent = cv2.connectedComponentsWithStats(peaks.astype(np.uint8), 8)
    found = []
    for i in range(1, n):
        cx, cy = cent[i]
        r = float(dist[int(round(cy)), int(round(cx))])
        found.append((r, float(cx), float(cy)))
    found.sort(reverse=True)
    # Drop peaks that sit inside a larger bubble.
    kept = []
    for r, cx, cy in found:
        if any((cx - kx) ** 2 + (cy - ky) ** 2 < (kr * 0.72) ** 2 for kr, kx, ky in kept):
            continue
        kept.append((r, cx, cy))
    sprites = []
    h, w = lum.shape
    yy, xx = np.mgrid[0:h, 0:w]
    for r, cx, cy in kept:
        rad = r * 1.18
        x0 = max(0, int(cx - rad - 4))
        y0 = max(0, int(cy - rad - 4))
        x1 = min(w, int(cx + rad + 5))
        y1 = min(h, int(cy + rad + 5))
        crop = rgb[y0:y1, x0:x1]
        keyed = key_glow_sprite(crop, low=8.0, high=34.0)
        ly, lx = np.mgrid[0 : crop.shape[0], 0 : crop.shape[1]]
        d = np.sqrt((lx - (cx - x0)) ** 2 + (ly - (cy - y0)) ** 2)
        fade = np.clip((rad - d) / 3.2, 0.0, 1.0)
        drop_a = keyed[:, :, 3].astype(np.float32) * fade
        lum_d = keyed[:, :, :3].max(axis=2).astype(np.float32)
        drop_a = np.where(d > r * 0.92, drop_a * smoothstep(28.0, 78.0, lum_d), drop_a)
        keyed[:, :, 3] = np.clip(drop_a, 0, 255).astype(np.uint8)
        sprites.append(keyed)
    return sprites


def extract_face(src: Path) -> dict:
    rgb = np.array(Image.open(src).convert("RGB"))
    # Regions measured from eye-droplets.jpg (1280x720).
    eye_crop = rgb[170:510, 110:460]
    eye = key_glow_sprite(eye_crop, low=14.0, high=52.0)
    eh, ew = eye.shape[:2]
    ey, ex = np.mgrid[0:eh, 0:ew]
    # Drop the dark blue halo outside the glass rim.
    ecx, ecy, er = ew * 0.50, eh * 0.50, min(ew, eh) * 0.455
    ed = np.sqrt((ex - ecx) ** 2 + (ey - ecy) ** 2)
    eye_a = eye[:, :, 3].astype(np.float32) * np.clip((er + 3 - ed) / 4.0, 0, 1)
    # The outer halo is a dark blue plate. Keep only the bright rim and its glow.
    lum_e = eye[:, :, :3].max(axis=2).astype(np.float32)
    outside = ed > er * 0.90
    eye_a = np.where(outside, eye_a * smoothstep(36.0, 88.0, lum_e), eye_a)
    eye[:, :, 3] = np.clip(eye_a, 0, 255).astype(np.uint8)
    lid_l = key_glow_sprite(rgb[270:400, 520:690], low=12.0, high=50.0)
    lid_r = key_glow_sprite(rgb[270:400, 670:840], low=12.0, high=50.0)
    drops = split_droplets(rgb[200:470, 920:1160])
    meta = {
        "eye": save_sprite(eye, OUT / "eye-galaxy.webp", 384, 88),
        "lidL": save_sprite(lid_l, OUT / "eye-lid-l.webp", 220, 88),
        "lidR": save_sprite(lid_r, OUT / "eye-lid-r.webp", 220, 88),
        "drops": [],
    }
    for i, drop in enumerate(drops[:6]):
        meta["drops"].append(save_sprite(drop, OUT / f"drop-{i}.webp", 160, 86))
    (OUT / "face-meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("face meta", meta)
    return meta


def clean_ear_sprite(rgba: np.ndarray) -> np.ndarray:
    """Drop the dark outline and lift the glass toward the lavender bubble."""
    out = rgba.copy()
    rgb = out[:, :, :3].astype(np.float32)
    lum = rgb.max(axis=2)
    alpha = out[:, :, 3].astype(np.float32)
    alpha = np.where(lum < 56.0, alpha * smoothstep(16.0, 56.0, lum), alpha)
    rgb = np.clip(rgb * 1.22 + 26.0, 0, 255)
    out[:, :, :3] = rgb.astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return out


def clean_glass_rim(rgba: np.ndarray) -> np.ndarray:
    """Fade the dark outer ring so the bubble blooms instead of sitting on a disc."""
    out = rgba.copy()
    h, w = out.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - w / 2) ** 2 + (yy - h / 2) ** 2)
    lum = out[:, :, :3].max(axis=2).astype(np.float32)
    alpha = out[:, :, 3].astype(np.float32)
    rim = dist > w * 0.455
    alpha = np.where(rim & (lum < 90.0), alpha * smoothstep(28.0, 90.0, lum), alpha)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return out


def tint_lavender(rgba: np.ndarray) -> np.ndarray:
    """Shift glass ears toward the pink-lavender bubble."""
    out = rgba.copy()
    rgb = out[:, :, :3].astype(np.float32)
    a = out[:, :, 3]
    # Lift cyan glass toward lavender while leaving the pink inner ear.
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    pink = (r > g + 12) & (r > 80)
    live = a > 8
    nr = np.clip(r * 1.08 + 18, 0, 255)
    ng = np.clip(g * 0.78 + 8, 0, 255)
    nb = np.clip(b * 0.92 + 22, 0, 255)
    rgb[:, :, 0] = np.where(live & ~pink, nr, r)
    rgb[:, :, 1] = np.where(live & ~pink, ng, g)
    rgb[:, :, 2] = np.where(live & ~pink, nb, b)
    out[:, :, :3] = rgb.astype(np.uint8)
    return out


def retint_ears() -> None:
    for name in ("up", "fold"):
        path = OUT / f"ear-{name}.webp"
        arr = np.array(Image.open(path).convert("RGBA"))
        save_webp(tint_lavender(arr), path, quality=86)


def build_space(src: Path) -> None:
    im = Image.open(src).convert("RGB")
    # Source is already 9:16. Keep a phone-sized plate.
    target_w, target_h = 720, 1280
    if im.size != (target_w, target_h):
        im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    path = OUT / "space-bg.webp"
    quality = 78
    while quality >= 52:
        im.save(path, "WEBP", quality=quality, method=6)
        print(f"{path.relative_to(ROOT)} {path.stat().st_size} bytes {im.size[0]}x{im.size[1]} q{quality}")
        if path.stat().st_size <= SPACE_MAX_BYTES:
            return
        quality -= 4
    raise SystemExit(f"space-bg.webp is {path.stat().st_size} bytes, over {SPACE_MAX_BYTES}")


def fit_glass(src: Path) -> dict:
    rgb = np.array(Image.open(src).convert("RGB"))
    cx, cy, radius = estimate_sphere(rgb)
    # The noring base has no orbit and no top lip ellipse. Keep its specular intact.
    if "noring" not in src.name:
        rgb = erase_top_ring(rgb, cx, cy, radius)
    keyed = key_glass(rgb)
    x0, y0, x1, y1 = content_bbox(keyed[:, :, 3], thr=10, pad=8)
    crop = keyed[y0:y1, x0:x1]
    im = Image.fromarray(crop, "RGBA")
    # Keep the long side at GLASS_SIZE so the glass rim stays sharp.
    scale = GLASS_SIZE / max(im.size)
    nw, nh = max(1, round(im.size[0] * scale)), max(1, round(im.size[1] * scale))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (GLASS_SIZE, GLASS_SIZE), (0, 0, 0, 0))
    ox = (GLASS_SIZE - nw) // 2
    oy = (GLASS_SIZE - nh) // 2
    canvas.paste(im, (ox, oy), im)
    arr = np.array(canvas)

    # Place the glass centre on the canvas centre so face placement stays stable.
    alpha = arr[:, :, 3]
    solid = alpha > 48
    ys, xs = np.where(solid)
    cx = float((xs.min() + xs.max()) / 2)
    cy = float((ys.min() + ys.max()) / 2)
    radius = float(min(xs.max() - xs.min(), ys.max() - ys.min()) / 2)
    shift_x = int(round(GLASS_SIZE / 2 - cx))
    shift_y = int(round(GLASS_SIZE / 2 - cy))
    if shift_x or shift_y:
        shifted = Image.new("RGBA", (GLASS_SIZE, GLASS_SIZE), (0, 0, 0, 0))
        shifted.paste(canvas, (shift_x, shift_y), canvas)
        canvas = shifted
        arr = np.array(canvas)
        cx += shift_x
        cy += shift_y
    save_webp(arr, OUT / "glass.webp")

    meta = {
        "size": GLASS_SIZE,
        "cx": round(cx / GLASS_SIZE, 4),
        "cy": round(cy / GLASS_SIZE, 4),
        "radius": round(radius / GLASS_SIZE, 4),
    }
    (OUT / "glass-meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("glass meta", meta)
    return meta


def flood_background(lum: np.ndarray, thr: float) -> np.ndarray:
    """Mark dark pixels connected to the crop border."""
    h, w = lum.shape
    bg = np.zeros((h, w), dtype=bool)
    stack = [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)]
    stack += [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]
    while stack:
        y, x = stack.pop()
        if y < 0 or y >= h or x < 0 or x >= w or bg[y, x] or lum[y, x] > thr:
            continue
        bg[y, x] = True
        stack.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    return bg


def feather_mask(mask: np.ndarray, erode: int = 3) -> np.ndarray:
    img = Image.fromarray((mask.astype(np.uint8) * 255), "L")
    if erode > 1:
        img = img.filter(ImageFilter.MinFilter(erode))
    img = img.filter(ImageFilter.GaussianBlur(1.05))
    return np.array(img).astype(np.float32) / 255.0


def key_glove(crop: np.ndarray, bg_thr: float) -> np.ndarray:
    """White gloves stay opaque. Black becomes transparent. Not screen blending."""
    lum = crop.max(axis=2).astype(np.float32)
    bg = flood_background(lum, bg_thr)
    alpha = feather_mask(~bg, erode=5)
    r = crop[:, :, 0].astype(np.float32)
    b = crop[:, :, 2].astype(np.float32)
    glow = smoothstep(58.0, 120.0, lum) * ((b > r + 10) & (b > 72))
    alpha = np.maximum(alpha, glow * 0.88)
    alpha = np.where((lum >= 150.0) & (~bg), 1.0, alpha)
    alpha = np.where(lum < 26.0, 0.0, alpha)
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = crop.astype(np.float32)
    fringe = (alpha > 0.04) & (alpha < 0.96) & (lum < 165.0)
    colour = np.where(fringe[..., None], np.clip(colour / a, 0, 255), colour)
    colour = np.where(alpha[..., None] < 0.02, 0, colour)
    return np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)


def key_fire(crop: np.ndarray) -> np.ndarray:
    lum = crop.max(axis=2).astype(np.float32)
    heat = crop[:, :, 0].astype(np.float32) * 0.72 + crop[:, :, 1].astype(np.float32) * 0.28
    # Heat-keyed matte: black surround and the empty hole drop out, flame cores stay opaque.
    alpha = smoothstep(34.0, 108.0, np.maximum(lum, heat))
    hole = np.zeros(lum.shape, dtype=bool)
    cy, cx = lum.shape[0] // 2, lum.shape[1] // 2
    stack = [(cy, cx)]
    h, w = lum.shape
    while stack:
        y, x = stack.pop()
        if y < 0 or y >= h or x < 0 or x >= w or hole[y, x] or lum[y, x] > 92:
            continue
        hole[y, x] = True
        stack.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    alpha = np.where(hole, 0.0, alpha)
    alpha = np.where((lum < 28.0) | ((heat < 42.0) & (lum < 56.0)), 0.0, alpha)
    alpha_img = Image.fromarray(np.clip(alpha * 255.0, 0, 255).astype(np.uint8), "L")
    alpha_img = alpha_img.filter(ImageFilter.GaussianBlur(0.85))
    alpha = np.array(alpha_img).astype(np.float32) / 255.0
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = np.where((lum >= 48.0)[..., None], np.clip(crop.astype(np.float32) / a, 0, 255), crop.astype(np.float32))
    colour = np.where(alpha[..., None] < 0.02, 0, colour)
    return np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)


def key_ear(crop: np.ndarray) -> np.ndarray:
    """Same glass key: black drops out, dark glass stays translucent, rim and pink stay."""
    lum = crop.max(axis=2).astype(np.float32)
    bg = flood_background(lum, 14.0)
    body = smoothstep(8.0, 42.0, lum)
    rim = smoothstep(18.0, 70.0, lum)
    alpha = np.maximum(body * 0.78, rim)
    alpha = np.where(bg, 0.0, alpha)
    alpha = np.where((~bg) & (lum < 28.0), np.maximum(alpha, 0.42), alpha)
    alpha_img = Image.fromarray(np.clip(alpha * 255.0, 0, 255).astype(np.uint8), "L")
    alpha = np.array(alpha_img.filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255.0
    alpha = np.where(bg, alpha * 0.12, alpha)
    a = np.clip(alpha, 1e-4, 1.0)[..., None]
    colour = crop.astype(np.float32)
    colour = np.where((lum >= 28.0)[..., None], np.clip(colour / a, 0, 255), colour)
    colour = np.where(alpha[..., None] < 0.02, 0, colour)
    return np.dstack([colour, np.clip(alpha, 0.0, 1.0) * 255.0]).astype(np.uint8)


def ear_anchor(alpha: np.ndarray) -> tuple[float, float]:
    """Base of the ear is the centre of the bottom stem."""
    ys, xs = np.where(alpha > 20)
    y1 = int(ys.max())
    band = alpha[max(0, y1 - 18) : y1 + 1] > 20
    _, bx = np.where(band)
    return float(bx.mean()), float(y1)


def extract_ears(src: Path) -> dict:
    rgb = np.array(Image.open(src).convert("RGB"))
    h, w = rgb.shape[:2]
    mid = w // 2
    crops = {
        "up": rgb[:, :mid],
        "fold": rgb[:, mid:],
    }
    meta = {}
    for name, crop in crops.items():
        keyed = key_ear(crop)
        x0, y0, x1, y1 = content_bbox(keyed[:, :, 3], thr=12, pad=10)
        sprite = keyed[y0:y1, x0:x1]
        im = Image.fromarray(sprite, "RGBA")
        scale = min(1.0, PROP_MAX / max(im.size))
        if scale < 1:
            im = im.resize(
                (max(1, round(im.size[0] * scale)), max(1, round(im.size[1] * scale))),
                Image.Resampling.LANCZOS,
            )
        arr = np.array(im)
        ax, ay = ear_anchor(arr[:, :, 3])
        arr = clean_ear_sprite(arr)
        save_webp(arr, OUT / f"ear-{name}.webp", quality=86)
        meta[name] = {
            "w": int(arr.shape[1]),
            "h": int(arr.shape[0]),
            "ax": round(ax, 2),
            "ay": round(ay, 2),
        }
    meta["upLen"] = round(meta["up"]["ay"] - 8, 2)
    (OUT / "ear-meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("ear meta", meta)
    return meta


def extract_props(src: Path) -> None:
    rgb = np.array(Image.open(src).convert("RGB"))
    # 3x2 sheet. Bands measured from the source jpg.
    cells = [
        ("thumb", (40, 230, 270, 500), False, 52.0),
        ("wave", (280, 230, 575, 510), False, 50.0),
        ("point", (560, 230, 850, 510), False, 52.0),
        ("pray", (40, 530, 280, 900), False, 46.0),
        ("heart", (270, 530, 580, 900), False, 42.0),
        ("fire", (560, 520, 860, 920), True, 0.0),
    ]
    for name, (x0, y0, x1, y1), is_fire, bg_thr in cells:
        crop = rgb[y0:y1, x0:x1]
        keyed = key_fire(crop) if is_fire else key_glove(crop, bg_thr)
        bx0, by0, bx1, by1 = content_bbox(keyed[:, :, 3], thr=12, pad=8)
        sprite = keyed[by0:by1, bx0:bx1]
        im = Image.fromarray(sprite, "RGBA")
        scale = min(1.0, PROP_MAX / max(im.size))
        if scale < 1:
            im = im.resize((max(1, round(im.size[0] * scale)), max(1, round(im.size[1] * scale))), Image.Resampling.LANCZOS)
        save_webp(np.array(im), OUT / f"prop-{name}.webp", quality=86)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    glass = fetch_ref("glow-bubble-base.jpg")
    props = fetch_ref("bubble-props.jpg")
    ears = fetch_ref("bunny-ears.jpg")
    face = fetch_ref("eye-droplets.jpg")
    space = fetch_ref("space-bg.jpg")
    fit_glow_glass(glass)
    extract_props(props)
    extract_ears(ears)
    retint_ears()
    extract_face(face)
    build_space(space)
    glass_size = (OUT / "glass.webp").stat().st_size
    if glass_size > GLASS_MAX_BYTES:
        print(f"glass.webp is {glass_size} bytes, over {GLASS_MAX_BYTES}", file=sys.stderr)
        return 1
    if not (OUT / "drop-0.webp").exists():
        print("droplet sprites missing", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
