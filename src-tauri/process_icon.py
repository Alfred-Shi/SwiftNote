# -*- coding: utf-8 -*-
"""
SwiftNote 图标处理 v4 (形态学闭运算密封泄漏通道):
- core = 深蓝主体连通块(lum<70)
- outside = 从边框泛洪 ~core -> 背景区域(棋盘格+光晕+大圆弧缺口区)
- closing(outside, k) 密封细通道: 文档轮廓线与外部连通的泄漏被切断,
  大圆弧边界(半径~97)远大于结构元, 不受影响, 同时抹平边界锯齿
- filled = ~outside_closed = 图标完整形状(含内部全部图形)
- 4x 超采样膨胀 2px + 高斯平滑 S 曲线 -> AA alpha
- 边缘 defringe -> 裁剪 -> 方形补边 -> 1024 主图 + 预览
"""
import numpy as np
from PIL import Image, ImageFilter
from collections import deque
import sys

SRC = r"C:\Users\HP\.workbuddy\blobs\71\716bec21140723823b5f6332792f7c9b188b69f5c14ba9b2e77f496f6dca6d14.jpg"
OUT_MASTER = r"E:\pythonProject\SwiftNote\src-tauri\app-icon-master.png"
OUT_PREVIEW = r"E:\pythonProject\SwiftNote\src-tauri\icon-preview.png"
K_CLOSE = int(sys.argv[1]) if len(sys.argv) > 1 else 6  # 闭运算半径(px)

img = Image.open(SRC).convert("RGB")
arr = np.asarray(img).astype(np.float32)
h, w = arr.shape[:2]
lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
print(f"source: {w}x{h}, K_CLOSE={K_CLOSE}")

# --- 1. core 最大连通块 ---
core_raw = lum < 70
cy, cx = h // 2, w // 2
seed = None
for r in range(0, 300):
    for dy in range(-r, r + 1):
        for dx in (-r, r + 1):
            y, x = cy + dy, cx + dx
            if 0 <= y < h and 0 <= x < w and core_raw[y, x]:
                seed = (y, x); break
        if seed: break
    if seed: break
core = np.zeros((h, w), dtype=bool)
dq = deque([seed]); core[seed] = True
while dq:
    y, x = dq.popleft()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and core_raw[ny, nx] and not core[ny, nx]:
                core[ny, nx] = True; dq.append((ny, nx))

# --- 2. outside 泛洪 ---
outside = np.zeros((h, w), dtype=bool)
dq = deque()
for x in range(w):
    for y in (0, h - 1):
        if not core[y, x] and not outside[y, x]:
            outside[y, x] = True; dq.append((y, x))
for y in range(h):
    for x in (0, w - 1):
        if not core[y, x] and not outside[y, x]:
            outside[y, x] = True; dq.append((y, x))
while dq:
    y, x = dq.popleft()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not outside[ny, nx] and not core[ny, nx]:
                outside[ny, nx] = True; dq.append((ny, nx))

# --- 3. 闭运算密封泄漏通道 (腐蚀 K + 膨胀 K) ---
def erode(m, k):
    r = m.copy()
    for _ in range(k):
        n = r.copy()
        n[1:, :] &= r[:-1, :]; n[:-1, :] &= r[1:, :]
        n[:, 1:] &= r[:, :-1]; n[:, :-1] &= r[:, 1:]
        r = n
    return r

def dilate(m, k):
    r = m.copy()
    for _ in range(k):
        n = r.copy()
        n[1:, :] |= r[:-1, :]; n[:-1, :] |= r[1:, :]
        n[:, 1:] |= r[:, :-1]; n[:, :-1] |= r[:, 1:]
        r = n
    return r

outside_c = dilate(erode(outside, K_CLOSE), K_CLOSE)
filled = ~outside_c
ys, xs = np.where(filled)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
print(f"icon shape bbox: x[{x0}:{x1}] y[{y0}:{y1}] -> {x1-x0}x{y1-y0}")

# 掩膜可视化(调试)
vis = np.where(filled, 30, 225).astype(np.uint8)
Image.fromarray(np.dstack([vis, vis, vis]).astype(np.uint8)).save(
    r"E:\pythonProject\SwiftNote\src-tauri\diag_mask_full.png")

# --- 4. 4x 超采样 + 膨胀 2px + 盒式滤波 + 高斯平滑 S 曲线 ---
S = 4
big = np.kron(filled, np.ones((S, S), dtype=bool))
R = 2 * S
dil = big.copy()
for _ in range(R):
    nd = dil.copy()
    nd[1:, :] |= dil[:-1, :]; nd[:-1, :] |= dil[1:, :]
    nd[:, 1:] |= dil[:, :-1]; nd[:, :-1] |= dil[:, 1:]
    dil = nd
small = dil.reshape(h, S, w, S).mean(axis=(1, 3))
sm = Image.fromarray((small * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.5))
smf = np.asarray(sm).astype(np.float32)
alpha_full = np.clip((smf - 80.0) * 255.0 / 120.0, 0, 255).astype(np.uint8)

# --- 5. defringe ---
deep = erode(filled, 5)
col = np.where(deep[:, :, None], arr, 0.0)
wgt = deep.astype(np.float32)
for _ in range(8):
    for axx in (0, 1):
        col = (col + np.roll(col, 1, axis=axx) + np.roll(col, -1, axis=axx)) / 3.0
        wgt = (wgt + np.roll(wgt, 1, axis=axx) + np.roll(wgt, -1, axis=axx)) / 3.0
    wgt = np.clip(wgt, 0, 1)
band = (alpha_full > 0) & ~deep
rgb_out = arr.copy()
rgb_out[band] = col[band] / np.maximum(wgt[band][:, None], 1e-6)

rgba = np.dstack([rgb_out, alpha_full[:, :, None].astype(np.float32)]).astype(np.uint8)
cut = Image.fromarray(rgba, "RGBA").crop((x0 - 4, y0 - 4, x1 + 4, y1 + 4))

# --- 6. 方形补边 + 1024 ---
cw, ch = cut.size
side = max(cw, ch)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(cut, ((side - cw) // 2, (side - ch) // 2), cut)
master = canvas.resize((1024, 1024), Image.LANCZOS)
master.save(OUT_MASTER)
am = np.asarray(master)[:, :, 3]
print(f"opaque: {(am > 200).mean()*100:.1f}%, semi: {((am >= 5) & (am <= 200)).mean()*100:.1f}%")
print("corners alpha:", [int(master.getpixel(p)[3]) for p in [(0, 0), (1023, 0), (0, 1023), (1023, 1023)]])
semi_rgb = np.asarray(master)[(am >= 5) & (am < 250)][:, :3]
if len(semi_rgb):
    print("semi rgb p50:", np.percentile(semi_rgb, 50, axis=0).round(0))

# --- 7. 预览 ---
icon256 = master.resize((256, 256), Image.LANCZOS)
def make_bg(size, mode):
    if mode == "light": return Image.new("RGB", (size, size), (240, 240, 240))
    if mode == "dark": return Image.new("RGB", (size, size), (30, 30, 34))
    b = Image.new("RGB", (size, size), (255, 255, 255)); px = b.load()
    for yy in range(0, size, 16):
        for xx in range(0, size, 16):
            for dy in range(16):
                for dx in range(16):
                    if (xx // 16 + yy // 16) % 2 and yy + dy < size and xx + dx < size:
                        px[xx + dx, yy + dy] = (204, 204, 204)
    return b
panel = Image.new("RGB", (256 * 3 + 40, 256 + 20), (128, 128, 128))
for i, mode in enumerate(["light", "dark", "checker"]):
    tile = make_bg(256, mode).convert("RGBA"); tile.alpha_composite(icon256)
    panel.paste(tile.convert("RGB"), (10 + i * 266, 10))
panel.save(OUT_PREVIEW)
dk = Image.new("RGBA", (256, 256), (30, 30, 34, 255)); dk.alpha_composite(icon256)
dk.convert("RGB").resize((1024, 1024), Image.NEAREST).save(r"E:\pythonProject\SwiftNote\src-tauri\diag_dark256.png")
print("done")
