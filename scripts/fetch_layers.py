#!/usr/bin/env python3
"""
Download the "Existing" map layers from OpenStreetMap and save them as small,
simplified GeoJSON files the site draws at every zoom level.

    python3 scripts/fetch_layers.py            # Metro rail + bike network
    python3 scripts/fetch_layers.py --only metro

Writes
    site/data/layers/metro.geojson      Metro Rail lines (official colors), underground flagged
    site/data/layers/stations.geojson   Metro Rail stations
    site/data/layers/bike.geojson       bike paths, protected lanes, painted lanes

Re-run every few months to pick up new lines. Takes about a minute (OpenStreetMap's
free Overpass service does the heavy lifting; be patient if it's busy).

Map data © OpenStreetMap contributors (ODbL).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "site" / "data" / "layers"
SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
BBOX = "33.70,-118.70,34.35,-117.90"   # south, west, north, east: most of LA County

RAIL_TYPES = {"subway", "light_rail", "rail", "tram"}


# ---------------------------------------------------------------- helpers

def overpass(query: str) -> dict:
    last = None
    for attempt in range(3):
        for url in SERVERS:
            try:
                req = urllib.request.Request(
                    url, data=urllib.parse.urlencode({"data": query}).encode(),
                    headers={"User-Agent": "future-la-site/0.2 (personal project)"})
                with urllib.request.urlopen(req, timeout=240) as r:
                    data = json.load(r)  # busy servers sometimes answer with an HTML error page
                if data.get("remark", "").startswith("runtime error"):
                    raise ValueError(data["remark"][:120])
                return data
            except (urllib.error.URLError, TimeoutError, ValueError) as e:  # JSONDecodeError is a ValueError
                last = e
                print(f"   … {url.split('/')[2]} didn't answer ({e}); trying again", file=sys.stderr)
        time.sleep(15 * (attempt + 1))
    raise SystemExit(f"Couldn't reach OpenStreetMap's Overpass service: {last}")


def simplify(coords, tol_m):
    """Douglas–Peucker in meters on a local flat projection."""
    if len(coords) < 3:
        return coords
    lat0 = math.radians(coords[0][1])
    kx, ky = 111_320 * math.cos(lat0), 110_540
    pts = [((c[0] - coords[0][0]) * kx, (c[1] - coords[0][1]) * ky) for c in coords]

    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        a, b = pts[i], pts[j]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1e-9
        idx, dmax = -1, tol_m
        for k in range(i + 1, j):
            d = abs(dy * pts[k][0] - dx * pts[k][1] + b[0] * a[1] - b[1] * a[0]) / L
            if d > dmax:
                idx, dmax = k, d
        if idx >= 0:
            keep[idx] = True
            stack += [(i, idx), (idx, j)]
    return [[round(c[0], 5), round(c[1], 5)] for c, k in zip(coords, keep) if k]


def geom_of(way, tol):
    return simplify([[p["lon"], p["lat"]] for p in way.get("geometry", [])], tol)


def write(name, features):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")))
    print(f"✓ {len(features):>5} features → site/data/layers/{name}  ({path.stat().st_size / 1024:.0f} KB)")


# ---------------------------------------------------------------- Metro

def fetch_metro():
    print("Downloading Metro Rail lines…")
    data = overpass(f"""
      [out:json][timeout:180];
      relation["route"~"^(subway|light_rail)$"]["network"="Metro Rail"]({BBOX})->.r;
      .r out body;
      way(r.r)["railway"];
      out tags geom;
      node["railway"="station"]["station"~"subway|light_rail"]({BBOX});
      out;
    """)
    rels = [e for e in data["elements"] if e["type"] == "relation"]
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}

    # which line(s) each track segment belongs to
    lines_of_way: dict[int, dict] = {}
    for r in rels:
        ref = r["tags"].get("ref", "")
        line = {"ref": ref, "name": f"{ref} Line" if ref else r["tags"].get("name", "Metro"),
                "color": r["tags"].get("colour", "#5b4bc4")}
        for m in r.get("members", []):
            if m["type"] == "way" and m["ref"] in ways:
                lines_of_way.setdefault(m["ref"], line)  # shared track: first line wins

    features = []
    for wid, way in ways.items():
        t = way.get("tags", {})
        if t.get("railway") not in RAIL_TYPES or wid not in lines_of_way:
            continue
        coords = geom_of(way, 6)
        if len(coords) < 2:
            continue
        try:
            layer = int(t.get("layer", "0"))
        except ValueError:
            layer = 0
        underground = t.get("tunnel") in ("yes", "building_passage") or layer < 0
        line = lines_of_way[wid]
        features.append({"type": "Feature",
                         "properties": {**line, "underground": underground},
                         "geometry": {"type": "LineString", "coordinates": coords}})
    write("metro.geojson", features)

    stations = []
    seen = set()
    for e in data["elements"]:
        if e["type"] != "node":
            continue
        name = e.get("tags", {}).get("name")
        key = (name, round(e["lat"], 3), round(e["lon"], 3))
        if not name or key in seen:
            continue
        seen.add(key)
        stations.append({"type": "Feature", "properties": {"name": name},
                         "geometry": {"type": "Point", "coordinates": [round(e["lon"], 5), round(e["lat"], 5)]}})
    write("stations.geojson", stations)


# ---------------------------------------------------------------- bikes

def bike_kind(t: dict) -> str | None:
    """path = off-street; protected = separated lane; lane = painted lane."""
    if t.get("highway") == "cycleway":
        return "path"
    values = {t.get(k, "") for k in ("cycleway", "cycleway:both", "cycleway:right", "cycleway:left")}
    if "track" in values:
        return "protected"
    if "lane" in values:
        return "lane"
    return None


def tiles(bbox: str, n: int):
    """Split 'south,west,north,east' into an n×n grid of smaller boxes."""
    s, w, nn, e = (float(v) for v in bbox.split(","))
    dy, dx = (nn - s) / n, (e - w) / n
    for i in range(n):
        for j in range(n):
            yield f"{s + i * dy:.4f},{w + j * dx:.4f},{s + (i + 1) * dy:.4f},{w + (j + 1) * dx:.4f}"


def fetch_bike(grid: int = 3):
    print(f"Downloading the bike network in {grid * grid} pieces (the slow one)…")
    seen, groups = set(), {"path": [], "protected": [], "lane": []}
    for k, box in enumerate(tiles(BBOX, grid), 1):
        data = overpass(f"""
          [out:json][timeout:180];
          (
            way["highway"="cycleway"]({box});
            way["highway"]["cycleway"~"^(lane|track)$"]({box});
            way["highway"]["cycleway:both"~"^(lane|track)$"]({box});
            way["highway"]["cycleway:right"~"^(lane|track)$"]({box});
            way["highway"]["cycleway:left"~"^(lane|track)$"]({box});
          );
          out tags geom;
        """)
        added = 0
        for way in data["elements"]:
            if way["type"] != "way" or way["id"] in seen:  # ways crossing tile edges come back twice
                continue
            seen.add(way["id"])
            kind = bike_kind(way.get("tags", {}))
            coords = geom_of(way, 8) if kind else []
            if len(coords) >= 2:
                groups[kind].append(coords)
                added += 1
        print(f"   piece {k}/{grid * grid}: {added} segments")
        time.sleep(1)
    # one MultiLineString per kind keeps the file small
    write("bike.geojson", [
        {"type": "Feature", "properties": {"kind": k}, "geometry": {"type": "MultiLineString", "coordinates": v}}
        for k, v in groups.items() if v
    ])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", choices=["metro", "bike"])
    args = ap.parse_args()
    if args.only in (None, "metro"):
        fetch_metro()
    if args.only in (None, "bike"):
        fetch_bike()
    print("Done. Refresh the site to see the layers.")
