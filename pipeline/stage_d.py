# stage_d.py: the ice-age world.
#
#   data/depth.png        for every sea pixel of the land mask, how far below today's sea level the
#                         sea floor lies, in metres (1..150; 255 = deeper or never dry; 0 = land today)
#   data/paleo.json       sea level through time, and the ice sheets every 2,500 years as run lengths
#
# Sources (all public, fetched from GitHub mirrors):
#   ETOPO5 5-minute relief (NOAA 1988)                 work/raw_paleo/ferret/data/etopo5.cdf
#   ice margins of PaleoMIST 1.0 (Gowan et al. 2021)   work/raw_paleo/icesheet/global/<region>/margins/<years>.gmt
#   sea-level stack (Spratt & Lisiecki 2016)           work/raw_paleo/folio/data-raw/spratt2016.txt
import json, base64, os, numpy as np
from PIL import Image, ImageDraw
from scipy.io import netcdf_file
from common import WORK, BUILD, SITE

RAW = os.path.join(WORK, 'raw_paleo', '')    # clones of NOAA-PMEL/FerretDatasets, evangowan/icesheet, tesselle/folio
os.makedirs(BUILD + 'paleo', exist_ok=True)
ICE_REGIONS = ['North_America', 'Eurasia', 'Antarctica', 'Patagonia']
ICE_STEP, ICE_OLDEST = 2500, 80000
DEEPEST = 150                      # metres; nothing deeper is ever exposed

def varint_runs(mask_flat):
    change = np.flatnonzero(np.diff(mask_flat)) + 1
    runs = np.diff(np.concatenate([[0], change, [len(mask_flat)]]))
    assert mask_flat[0] == 0       # runs alternate sea/blank, then filled, starting with blank
    out = bytearray()
    for r in runs.tolist():
        while r >= 128: out.append((r & 127) | 128); r >>= 7
        out.append(r)
    return base64.b64encode(bytes(out)).decode()

# ---------------------------------------------------------------- today's land mask, as the page has it
world = json.load(open(SITE + 'world.json'))
W, H = world['mask_width'], world['mask_height']
blob = base64.b64decode(world['mask_runs'])
land = np.zeros(W * H, np.uint8); at = 0; value = 0; i = 0
while i < len(blob):
    run = 0; shift = 0
    while True:
        byte = blob[i]; i += 1; run |= (byte & 127) << shift; shift += 7
        if not byte & 128: break
    if value: land[at:at + run] = 1
    at += run; value ^= 1
land = land.reshape(H, W)

# ---------------------------------------------------------------- sea-floor depth on the same grid
f = netcdf_file(RAW + 'ferret/data/etopo5.cdf', 'r', mmap=False)
relief = np.array(f.variables['ROSE'][:], np.float32)          # [lat south->north, lon 0..360)
lon = -180 + (np.arange(W) + 0.5) * 360.0 / W
lat = 90 - (np.arange(H) + 0.5) * 180.0 / H
fx = (lon % 360) * 12.0; x0 = np.floor(fx).astype(int) % 4320; x1 = (x0 + 1) % 4320; tx = (fx - np.floor(fx)).astype(np.float32)
fy = (lat + 90) * 12.0;  y0 = np.clip(np.floor(fy).astype(int), 0, 2159); y1 = y0 + 1; ty = (fy - y0).astype(np.float32)[:, None]
elevation = (relief[y0][:, x0] * (1 - tx) + relief[y0][:, x1] * tx) * (1 - ty) + (relief[y1][:, x0] * (1 - tx) + relief[y1][:, x1] * tx) * ty

depth = np.clip(np.round(-elevation), 1, None)                 # a sea pixel is at least 1 m deep
depth[depth > DEEPEST] = 255
depth = depth.astype(np.uint8)
depth[land == 1] = 0
# The Caspian is a lake below sea level, cut off from the ocean: the global sea level does not drain it.
LON, LAT = np.meshgrid(lon, lat)
depth[(land == 0) & (LON > 45.5) & (LON < 55.5) & (LAT > 36) & (LAT < 47.8)] = 255
Image.fromarray(depth, 'L').save(SITE + 'depth.png', optimize=True)
check = int(depth.astype(np.int64).sum())

# ---------------------------------------------------------------- sea level
rows = [l.split('\t') for l in open(RAW + 'folio/data-raw/spratt2016.txt', encoding='latin-1') if l[:1].isdigit()]
level = {int(r[0]): float(r[1]) for r in rows}
# The stack is pinned to 0 at 5,000 years ago; its small positive values since then are inside
# its own error bars, so we show today's level for them.
sea = [round(min(0.0, level[k]), 1) for k in range(0, ICE_OLDEST // 1000 + 1)]

# ---------------------------------------------------------------- ice sheets
def rings_of(path):
    rings, current, hole = [], None, False
    for line in open(path):
        if line.startswith('>'): current = None; hole = False; continue
        if line.startswith('#'):
            if '@P' in line: current = []; rings.append((current, False))
            elif '@H' in line: current = []; rings.append((current, True))
            continue
        parts = line.split()
        if len(parts) >= 2:
            if current is None: current = []; rings.append((current, False))
            current.append((float(parts[0]), float(parts[1])))
    return [(r, h) for r, h in rings if len(r) >= 3]

def unwrapped(ring):
    out, shift, last = [], 0.0, None
    for x, y in ring:
        if last is not None:
            if x - last > 180: shift -= 360
            elif x - last < -180: shift += 360
        last = x; out.append((x + shift, y))
    # a ring that goes all the way round a pole does not close on the map: walk it down to the pole
    if abs(out[-1][0] - out[0][0]) > 180:
        pole = -90.0 if np.mean([y for _, y in out]) < 0 else 90.0
        out += [(out[-1][0], pole), (out[0][0], pole)]
    return out

frames, cover = [], []
for years in range(0, ICE_OLDEST + 1, ICE_STEP):
    img = Image.new('L', (W, H), 0); draw = ImageDraw.Draw(img)
    for region in ICE_REGIONS:
        for ring, hole in rings_of(RAW + 'icesheet/global/%s/margins/%d.gmt' % (region, years)):
            ring = unwrapped(ring)
            for turn in (-360.0, 0.0, 360.0):
                draw.polygon([((x + turn + 180.0) / 360.0 * W, (90.0 - y) / 180.0 * H) for x, y in ring], fill=0 if hole else 1)
    ice = np.array(img)
    ice[0, :] = 0                                                # keep the first pixel blank for the run-length code
    frames.append(varint_runs(ice.reshape(-1)))
    area = float((ice * np.cos(np.radians(LAT))).sum() / np.cos(np.radians(LAT)).sum())
    cover.append(round(area * 100, 2))
    if years in (0, 20000, 60000): img.point(lambda v: v * 255).resize((1024, 512)).save(BUILD + 'paleo/ice_%d.png' % years)

json.dump({'width': W, 'height': H, 'depth_check': check, 'deepest': DEEPEST,
           'sea_step_years': 1000, 'sea_metres': sea,
           'ice_step_years': ICE_STEP, 'ice_frames': frames},
          open(SITE + 'paleo.json', 'w'), separators=(',', ':'))

import os
print('depth.png', os.path.getsize(SITE + 'depth.png'), 'paleo.json', os.path.getsize(SITE + 'paleo.json'))
print('sea level (m) at 0,5,10,15,20,24,30,40,50 ka:', [sea[k] for k in (0, 5, 10, 15, 20, 24, 30, 40, 50)])
print('ice cover % of globe at each step:', cover)
for drop in (20, 60, 120, 130):
    exposed = ((depth > 0) & (depth <= drop)).astype(np.float64)
    print('drop', drop, 'm exposes', round(float((exposed * np.cos(np.radians(LAT))).sum() / np.cos(np.radians(LAT)).sum()) * 510.0, 1), 'million km2')
# previews: the world at -120 m
show = np.where(land == 1, 120, 20).astype(np.uint8); show[(depth > 0) & (depth <= 120)] = 220
Image.fromarray(show, 'L').resize((1536, 768)).save(BUILD + 'paleo/exposed_120.png')
