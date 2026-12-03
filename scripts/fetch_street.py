#!/usr/bin/env python3
"""
Trace a real street's centerline from OpenStreetMap and save it as a GeoJSON line
you can use as a project's `geometry`.

Example (the Olympic Blvd skyway, LA River → Santa Monica):
    python3 scripts/fetch_street.py "Olympic Boulevard" \
        --start -118.2291,34.0190 --end -118.4930,34.0128 \
        --append "-118.4962,34.0112;-118.4990,34.0104" \
        --out content/geo/olympic-skyway.geojson

How it works: downloads every OSM road segment whose name contains the street name
inside the start/end box, projects each point onto a rough guide line (start → --via
points → end), averages the points in 20 m steps along it (merging the two directions
of divided roads into one centerline), smooths, then simplifies. For curvy streets,
add a few --via points so the guide roughly follows the road. Check the result on the map and tweak by hand
(geojson.io is great for that).

Map data © OpenStreetMap contributors (ODbL).
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import urllib.parse
import urllib.request

OVERPASS = "https://overpass-api.de/api/interpreter"


def parse_pt(s: str) -> tuple[float, float]:
    lng, lat = (float(v) for v in s.split(","))
    return lng, lat


def fetch_ways(name: str, bbox: tuple[float, float, float, float]) -> list[list[tuple[float, float]]]:
    s, w, n, e = bbox[1], bbox[0], bbox[3], bbox[2]
    q = f"""
    [out:json][timeout:60];
    way["highway"]["name"~"{name}",i]({s},{w},{n},{e});
    out geom;
    """
    req = urllib.request.Request(
        OVERPASS, data=urllib.parse.urlencode({"data": q}).encode(),
        headers={"User-Agent": "future-la-site/0.1 (personal project)"})
    with urllib.request.urlopen(req, timeout=90) as r:
        data = json.load(r)
    return [[(g["lon"], g["lat"]) for g in el["geometry"]] for el in data["elements"] if el.get("geometry")]


def simplify(pts, tol):
    """Douglas–Peucker on (x, y) meter coordinates."""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1e-9
    idx, dmax = 0, -1.0
    for i in range(1, len(pts) - 1):
        d = abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L
        if d > dmax:
            idx, dmax = i, d
    if dmax <= tol:
        return [a, b]
    return simplify(pts[: idx + 1], tol)[:-1] + simplify(pts[idx:], tol)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name", help='street name as in OpenStreetMap, e.g. "Olympic Boulevard"')
    ap.add_argument("--start", required=True, help="lng,lat where the line starts")
    ap.add_argument("--end", required=True, help="lng,lat where the line ends")
    ap.add_argument("--via", default="", help='rough points along the way for curvy streets, "lng,lat;lng,lat"')
    ap.add_argument("--append", default="", help='extra points after the end, "lng,lat;lng,lat"')
    ap.add_argument("--step", type=float, default=20, help="averaging step in meters (default 30)")
    ap.add_argument("--corridor", type=float, default=350, help="max distance from the axis in meters")
    ap.add_argument("--tolerance", type=float, default=5, help="simplify tolerance in meters")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    start, end = parse_pt(a.start), parse_pt(a.end)
    lat0 = (start[1] + end[1]) / 2
    kx, ky = 111_320 * math.cos(math.radians(lat0)), 110_540
    fwd = lambda p: ((p[0] - start[0]) * kx, (p[1] - start[1]) * ky)
    inv = lambda q: [round(start[0] + q[0] / kx, 6), round(start[1] + q[1] / ky, 6)]

    pad = 0.01
    bbox = (min(start[0], end[0]) - pad, min(start[1], end[1]) - pad,
            max(start[0], end[0]) + pad, max(start[1], end[1]) + pad)
    ways = fetch_ways(a.name, bbox)
    if not ways:
        raise SystemExit(f'No OpenStreetMap roads named like "{a.name}" in that area.')

    # Guide polyline: start → via points → end. Each road point is projected onto it,
    # which keeps curvy streets (like Olympic through Century City) in order.
    guide = [fwd(start)] + [fwd(parse_pt(v)) for v in filter(None, a.via.split(";"))] + [fwd(end)]
    cum = [0.0]
    for g0, g1 in zip(guide, guide[1:]):
        cum.append(cum[-1] + math.dist(g0, g1))
    total = cum[-1]

    def project(x, y):
        best = (float("inf"), 0.0)
        for i, (g0, g1) in enumerate(zip(guide, guide[1:])):
            vx, vy = g1[0] - g0[0], g1[1] - g0[1]
            L2 = vx * vx + vy * vy or 1e-9
            t = max(0.0, min(1.0, ((x - g0[0]) * vx + (y - g0[1]) * vy) / L2))
            d = math.hypot(x - g0[0] - vx * t, y - g0[1] - vy * t)
            if d < best[0]:
                best = (d, cum[i] + t * math.sqrt(L2))
        return best

    bins: dict[int, list[tuple[float, float]]] = {}
    for way in ways:
        # densify each way so long straight segments still land in every bin
        for p, q in zip(way, way[1:]):
            P, Q = fwd(p), fwd(q)
            n = max(1, int(math.dist(P, Q) // (a.step / 2)))
            for k in range(n + 1):
                x, y = P[0] + (Q[0] - P[0]) * k / n, P[1] + (Q[1] - P[1]) * k / n
                across, along = project(x, y)
                if 0 <= along <= total and across <= a.corridor:
                    bins.setdefault(int(along // a.step), []).append((x, y))

    centre = []
    for k in sorted(bins):
        xs, ys = zip(*bins[k])
        centre.append((statistics.fmean(xs), statistics.fmean(ys)))
    # moving average: blends the two directions of divided roads into one smooth line
    w = 4
    centre = [(statistics.fmean(p[0] for p in centre[max(0, i - w): i + w + 1]),
               statistics.fmean(p[1] for p in centre[max(0, i - w): i + w + 1])) for i in range(len(centre))]
    centre = simplify(centre, a.tolerance)
    coords = [list(start)] + [inv(p) for p in centre] + [list(end)]
    for s in filter(None, a.append.split(";")):
        coords.append(list(parse_pt(s)))

    with open(a.out, "w") as f:
        json.dump({"type": "Feature",
                   "properties": {"source": f'OpenStreetMap: "{a.name}"'},
                   "geometry": {"type": "LineString", "coordinates": coords}}, f, indent=1)
    print(f"✓ {len(coords)} points from {len(ways)} OSM road segments → {a.out}")


if __name__ == "__main__":
    main()
