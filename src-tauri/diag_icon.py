# -*- coding: utf-8 -*-
"""诊断: 放大图标圆角边缘,统计边缘环带像素的亮度/饱和度分布"""
import numpy as np
from PIL import Image
from collections import deque

SRC = r"C:\Users\HP\.workbuddy\blobs\71\716bec21140723823b5f6332792f7c9b188b69f5c14ba9b2e77f496f6dca6d14.jpg"
img = Image.open(SRC).convert("RGB")
arr = np.asarray(img).astype(np.int16)
h, w = arr.shape[:2]
lum = arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
mx = arr.max(axis=2).astype(np.int16); mn = arr.min(axis=2).astype(np.int16)
sat = mx - mn
candidate = (lum > 150) & (sat < 60)

bg = np.zeros((h, w), dtype=bool); dq = deque()
for x in range(w):
    for y in (0, h-1):
        if candidate[y, x] and not bg[y, x]: bg[y, x] = True; dq.append((y, x))
for y in range(h):
    for x in (0, w-1):
        if candidate[y, x] and not bg[y, x]: bg[y, x] = True; dq.append((y, x))
while dq:
    y, x = dq.popleft()
    for dy in (-1,0,1):
        for dx in (-1,0,1):
            ny, nx = y+dy, x+dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and candidate[ny, nx]:
                bg[ny, nx] = True; dq.append((ny, nx))

# 环带: 非bg但与bg的距离 <=6 (用迭代膨胀计算)
cur = bg.copy(); ring = np.zeros_like(bg)
for i in range(6):
    dil = cur.copy()
    dil[1:, :] |= cur[:-1, :]; dil[:-1, :] |= cur[1:, :]
    dil[:, 1:] |= cur[:, :-1]; dil[:, :-1] |= cur[:, 1:]
    new = dil & ~bg & ~ring
    ring |= new; cur = dil
    if not new.any(): break

ys, xs = np.where(bg)
y0, y1, x0, x1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
print("bg bbox:", x0, y0, x1, y1)
ry, rx = np.where(ring)
for label, mask in [("ring(<=6px)", ring), ("core(非bg非ring)", ~bg & ~ring)]:
    l = lum[mask]; s = sat[mask]
    print(f"{label}: n={mask.sum()}, lum p5/25/50/75/95 = {np.percentile(l,[5,25,50,75,95]).round(0)}, sat p50/95 = {np.percentile(s,[50,95]).round(0)}")

# 找到最暗的核心区域起点: 图标左边缘 x 位置
col_dark = (lum < 80).sum(axis=0)
icon_cols = np.where(col_dark > 50)[0]
print("dark cols range:", icon_cols.min() if len(icon_cols) else None, icon_cols.max() if len(icon_cols) else None)

# 放大左上角角区域: x[x0-40, x0+120], y[y0-40, y0+120]
crop = arr[max(0,y0-40):y0+120, max(0,x0-40):x0+120].astype(np.uint8)
Image.fromarray(crop).resize((crop.shape[1]*6, crop.shape[0]*6), Image.NEAREST).save(
    r"E:\pythonProject\SwiftNote\src-tauri\diag_corner.png")
print("corner zoom saved")
