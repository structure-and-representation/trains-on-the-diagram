# 国土地理院ベクトルタイル（experimental_bvmap）の水域（waterarea: 海・川・湖）から、
# 紙工作版の地図に刷る範囲だけを取り出して papercraft/water.json を作る。
#   python3 scripts/build_water.py papercraft/water.json
# 必要なもの: pip install mapbox-vector-tile shapely
import json, math, sys, urllib.request
import mapbox_vector_tile
from shapely.geometry import shape, box
from shapely.ops import unary_union

Z = 10
W, S, E, N = 139.48, 35.48, 140.08, 35.92            # 刷る範囲（経度・緯度）
def tile(lon, lat): n = 2 ** Z; return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
def lonlat(tx, ty, px, py, ext):
    n = 2 ** Z; x = (tx + px / ext) / n; y = (ty + py / ext) / n
    return x * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))
(x0, y0), (x1, y1) = tile(W, N), tile(E, S)
polys = []
for tx in range(x0, x1 + 1):
    for ty in range(y0, y1 + 1):
        url = f'https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/{Z}/{tx}/{ty}.pbf'
        d = mapbox_vector_tile.decode(urllib.request.urlopen(url, timeout=30).read(), default_options={'y_coord_down': True})
        layer = d.get('waterarea', {'features': [], 'extent': 4096}); ext = layer.get('extent', 4096)
        for f in layer['features']:
            g = shape(f['geometry'])
            for q in (g.geoms if hasattr(g, 'geoms') else [g]):
                q = shape({'type': 'Polygon', 'coordinates': [[lonlat(tx, ty, px, py, ext) for px, py in ring] for ring in [q.exterior.coords, *[i.coords for i in q.interiors]]]})
                polys.append(q if q.is_valid else q.buffer(0))
        print(url, len(layer['features']), file=sys.stderr)
u = unary_union(polys).intersection(box(W, S, E, N)).simplify(0.00025)       # タイルの継ぎ目をつなぎ、約25mで間引く
out = []
for q in (u.geoms if hasattr(u, 'geoms') else [u]):
    if q.area < 2e-7: continue                                              # ごく小さな池は省く
    out.append([[[round(x, 5), round(y, 5)] for x, y in r.coords] for r in [q.exterior, *q.interiors]])
json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'))
print('polygons', len(out), 'points', sum(len(r) for p in out for r in p), file=sys.stderr)
