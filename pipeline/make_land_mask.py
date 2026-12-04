# Rasterize land polygons into an equirectangular bitmap, then run-length encode it.
# Browser side: mask[y*W + x] is 1 on land. Runs alternate sea, land, sea, ... per image.
import json, base64, numpy as np
from PIL import Image, ImageDraw

W, H = 4096, 2048
land = json.load(open('/home/user/adna/build/land.geojson'))
img = Image.new('L', (W, H), 0)
draw = ImageDraw.Draw(img)

# A ring that crosses the 180th meridian (Chukotka, Fiji) jumps from +180 to -180 between two
# points. Drawn as-is that jump becomes a stripe across the whole map. So: make the longitudes
# continuous, then draw the ring three times, shifted by a whole turn, and let the image clip it.
def unwrapped(ring):
    out, shift, last = [], 0.0, None
    for lon, lat in ring:
        if last is not None:
            if lon - last > 180: shift -= 360
            elif lon - last < -180: shift += 360
        last = lon
        out.append((lon + shift, lat))
    return out

def draw_ring(ring, fill):
    ring = unwrapped(ring)
    for turn in (-360.0, 0.0, 360.0):
        draw.polygon([((lon + turn + 180.0) / 360.0 * W, (90.0 - lat) / 180.0 * H) for lon, lat in ring], fill=fill)

features = land['features'] if land['type'] == 'FeatureCollection' else [land]
for f in features:
    g = f['geometry']
    polygons = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for polygon in polygons:
        draw_ring(polygon[0], 1)
        for hole in polygon[1:]: draw_ring(hole, 0)

mask = np.array(img).reshape(-1)
change = np.flatnonzero(np.diff(mask)) + 1
edges = np.concatenate([[0], change, [len(mask)]])
runs = np.diff(edges)                      # first run is sea (value 0 at top-left)
assert mask[0] == 0
out = []                                   # varint: 7 bits per byte, high bit = more
for r in runs.tolist():
    while r >= 128: out.append((r & 127) | 128); r >>= 7
    out.append(r)
blob = base64.b64encode(bytes(out)).decode()
lines = json.load(open('/home/user/adna/build/world_lines.json'))
json.dump(dict(mask_width=W, mask_height=H, mask_runs=blob, lines=lines),
          open('/home/user/adna/site/data/world.json', 'w'), separators=(',', ':'))
print('land fraction', mask.mean(), 'runs', len(runs), 'b64 bytes', len(blob))
img.point(lambda v: v * 255).resize((1024, 512)).save('/home/user/adna/build/land_preview.png')
