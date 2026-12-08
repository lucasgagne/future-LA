#!/usr/bin/env python3
"""
Future of LA — site builder.

Reads your content (Markdown project files + map shapes) and writes the JSON/GeoJSON
files the website reads. All the "business logic" lives here, in Python.

    python3 scripts/build.py            # build once
    python3 scripts/build.py --serve    # build, serve at http://localhost:8000, rebuild on save

Inputs
    content/site.toml            site title, your name, tagline, about text
    content/projects/*.md        one file per project (TOML front matter between +++ lines)
    content/geo/*.geojson        optional lines/areas, referenced by a project's `geometry`

Outputs (generated — don't edit by hand)
    site/data/projects.json      list of projects + site info
    site/data/shapes.geojson     project lines/areas for the map
    site/data/structures.geojson 3D pieces (raised decks, pillars) computed from `[elevated]`

Needs Python 3.11+ (uses the built-in tomllib). No third-party packages.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import math
import socketserver
import sys
import threading
import time
from pathlib import Path

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover
    sys.exit("Python 3.11 or newer is required (for tomllib). You have " + sys.version.split()[0])

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
PROJECTS_DIR = CONTENT / "projects"
GEO_DIR = CONTENT / "geo"
SITE = ROOT / "site"
DATA_OUT = SITE / "data"

STATUSES = {
    "built": "Built",
    "construction": "Under construction",
    "planned": "Planned",
    "idea": "My idea",
}


class ContentError(Exception):
    pass


# ---------------------------------------------------------------- parsing

def split_front_matter(text: str, path: Path) -> tuple[dict, str]:
    """Split '+++ <toml> +++ <markdown>' into (dict, markdown)."""
    lines = text.lstrip("﻿").splitlines()
    if not lines or lines[0].strip() != "+++":
        raise ContentError(f"{path.name}: must start with a line containing only +++")
    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "+++")
    except StopIteration:
        raise ContentError(f"{path.name}: missing the closing +++ line")
    try:
        meta = tomllib.loads("\n".join(lines[1:end]))
    except tomllib.TOMLDecodeError as e:
        raise ContentError(f"{path.name}: front matter is not valid TOML — {e}")
    return meta, "\n".join(lines[end + 1:]).strip() + "\n"


def load_geometry(name: str, owner: str) -> list[dict]:
    path = GEO_DIR / name
    if not path.exists():
        raise ContentError(f"{owner}: geometry file content/geo/{name} not found")
    gj = json.loads(path.read_text())
    if gj.get("type") == "FeatureCollection":
        feats = gj["features"]
    elif gj.get("type") == "Feature":
        feats = [gj]
    else:  # bare geometry
        feats = [{"type": "Feature", "properties": {}, "geometry": gj}]
    for f in feats:
        if f["geometry"]["type"] not in {"LineString", "MultiLineString", "Polygon", "MultiPolygon", "Point"}:
            raise ContentError(f"{owner}: unsupported geometry type {f['geometry']['type']}")
    return feats


# ---------------------------------------------------------------- geometry helpers

def iter_coords(geom: dict):
    t, c = geom["type"], geom["coordinates"]
    if t == "Point":
        yield c
    elif t == "LineString":
        yield from c
    elif t in ("MultiLineString", "Polygon"):
        for ring in c:
            yield from ring
    elif t == "MultiPolygon":
        for poly in c:
            for ring in poly:
                yield from ring


def lines_of(geom: dict) -> list[list[list[float]]]:
    if geom["type"] == "LineString":
        return [geom["coordinates"]]
    if geom["type"] == "MultiLineString":
        return geom["coordinates"]
    return []


class LocalProjection:
    """Flat x/y in meters around a reference latitude — accurate enough at city scale."""

    def __init__(self, lng0: float, lat0: float):
        self.lng0, self.lat0 = lng0, lat0
        self.kx = 111_320.0 * math.cos(math.radians(lat0))
        self.ky = 110_540.0

    def fwd(self, p):
        return ((p[0] - self.lng0) * self.kx, (p[1] - self.lat0) * self.ky)

    def inv(self, q):
        return [round(self.lng0 + q[0] / self.kx, 7), round(self.lat0 + q[1] / self.ky, 7)]


def line_length_m(coords) -> float:
    proj = LocalProjection(*coords[0])
    pts = [proj.fwd(p) for p in coords]
    return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def offset_line(pts, d):
    """Offset a polyline (meters) sideways by d using mitered joints."""
    out = []
    n = len(pts)
    for i in range(n):
        if i == 0:
            dx, dy = pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]
            L = math.hypot(dx, dy) or 1
            nx, ny = -dy / L, dx / L
            out.append((pts[0][0] + nx * d, pts[0][1] + ny * d))
        elif i == n - 1:
            dx, dy = pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]
            L = math.hypot(dx, dy) or 1
            nx, ny = -dy / L, dx / L
            out.append((pts[-1][0] + nx * d, pts[-1][1] + ny * d))
        else:
            ax, ay = pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]
            bx, by = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
            La, Lb = math.hypot(ax, ay) or 1, math.hypot(bx, by) or 1
            n1 = (-ay / La, ax / La)
            n2 = (-by / Lb, bx / Lb)
            mx, my = n1[0] + n2[0], n1[1] + n2[1]
            Lm = math.hypot(mx, my)
            if Lm < 1e-6:
                mx, my, scale = n1[0], n1[1], 1
            else:
                mx, my = mx / Lm, my / Lm
                cos_half = mx * n1[0] + my * n1[1]
                scale = min(1 / max(cos_half, 1e-6), 3.0)  # miter limit
            out.append((pts[i][0] + mx * d * scale, pts[i][1] + my * d * scale))
    return out


def points_along(pts, spacing):
    """Points every `spacing` meters along a polyline (meters)."""
    result, carry = [pts[0]], 0.0
    for a, b in zip(pts, pts[1:]):
        seg = math.dist(a, b)
        t = spacing - carry
        while t <= seg:
            f = t / seg
            result.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            t += spacing
        carry = (carry + seg) % spacing
    return result


def square(center, size):
    h = size / 2
    x, y = center
    return [(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h), (x - h, y - h)]


def elevated_structures(slug: str, coords, cfg: dict) -> list[dict]:
    """Turn a centerline into a raised deck (one extruded quad per segment) + pillars."""
    height = float(cfg.get("height_m", 7))
    width = float(cfg.get("deck_width_m", 8))
    thick = float(cfg.get("deck_thickness_m", 1.2))
    spacing = float(cfg.get("pillar_spacing_m", 80))
    pillar = float(cfg.get("pillar_size_m", 1.8))
    rail = float(cfg.get("rail_height_m", 1.1))

    proj = LocalProjection(*coords[0])
    pts = [proj.fwd(p) for p in coords]
    # drop duplicate consecutive points
    pts = [p for i, p in enumerate(pts) if i == 0 or math.dist(p, pts[i - 1]) > 0.05]
    left, right = offset_line(pts, width / 2), offset_line(pts, -width / 2)
    left_rail_in, right_rail_in = offset_line(pts, width / 2 - 0.3), offset_line(pts, -width / 2 + 0.3)

    feats = []

    def poly(ring, kind, base, top):
        ring = [proj.inv(q) for q in ring]
        feats.append({
            "type": "Feature",
            "properties": {"slug": slug, "kind": kind, "base": round(base, 2), "height": round(top, 2)},
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })

    deck_base, deck_top = height, height + thick
    for i in range(len(pts) - 1):
        quad = [left[i], left[i + 1], right[i + 1], right[i], left[i]]
        poly(quad, "deck", deck_base, deck_top)
        # thin side rails along both edges
        poly([left[i], left[i + 1], left_rail_in[i + 1], left_rail_in[i], left[i]], "rail", deck_top, deck_top + rail)
        poly([right[i], right[i + 1], right_rail_in[i + 1], right_rail_in[i], right[i]], "rail", deck_top, deck_top + rail)

    for c in points_along(pts, spacing):
        poly(square(c, pillar), "pillar", 0, deck_base)
    return feats


# ---------------------------------------------------------------- massing (proposed towers along a line)

def massing_structures(slug: str, coords, cfg: dict, owner: str) -> list[dict]:
    """Line a route with simple tower blocks: a low podium plus a tower on top.

    Settings (all optional) come from the project's [massing] section. See the
    Wilshire project file for a commented example. Uses a fixed random seed per
    project, so the same settings always produce the same skyline.
    """
    import random
    rng = random.Random(slug)

    proj = LocalProjection(*coords[0])
    pts = [proj.fwd(p) for p in coords]
    pts = [p for i, p in enumerate(pts) if i == 0 or math.dist(p, pts[i - 1]) > 0.05]
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.dist(a, b))
    total = cum[-1]

    def along_of(lnglat):
        return snap_to_line(coords, lnglat)[0]

    def frame(d):
        """Point and unit direction of the route at distance d."""
        d = max(0.0, min(total, d))
        i = next((k for k in range(1, len(cum)) if cum[k] >= d), len(cum) - 1)
        a, b = pts[i - 1], pts[i]
        seg = math.dist(a, b) or 1e-9
        f = (d - cum[i - 1]) / seg
        return (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f), ((b[0] - a[0]) / seg, (b[1] - a[1]) / seg)

    start, end = 0.0, total
    if "between" in cfg:
        start, end = sorted(along_of(p) for p in cfg["between"])

    spacing = float(cfg.get("spacing_m", 75))
    setback = float(cfg.get("setback_m", 32))
    story = float(cfg.get("story_m", 3.5))
    lo, hi = cfg.get("stories", [15, 25])
    tw, td = cfg.get("tower_m", [24, 24])        # along street, deep
    pw, pd = cfg.get("podium_m", [40, 34])
    podium_h = float(cfg.get("podium_height_m", 12))
    sides = {"both": (1, -1), "north": ("north",), "south": ("south",)}.get(cfg.get("sides", "both"), (1, -1))

    existing = [(proj.fwd(z["near"]), float(z.get("radius_m", 600)), float(z.get("fill", 0.3)))
                for z in cfg.get("existing", [])]
    landmarks = []
    for lm in cfg.get("landmark", []):
        if "near" not in lm:
            raise ContentError(f"{owner}: each [[massing.landmark]] needs near = [lng, lat]")
        landmarks.append({**lm, "d": along_of(lm["near"])})

    feats = []

    def rect(center, t, n, half_along, half_deep):
        c = center
        corners = [(c[0] + t[0] * sa * half_along + n[0] * sd * half_deep,
                    c[1] + t[1] * sa * half_along + n[1] * sd * half_deep)
                   for sa, sd in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
        return [proj.inv(q) for q in corners]

    def add(ring, kind, base, top):
        feats.append({"type": "Feature",
                      "properties": {"slug": slug, "kind": kind, "base": round(base, 1), "height": round(top, 1)},
                      "geometry": {"type": "Polygon", "coordinates": [ring]}})

    def side_sign(n, side):
        if side in (1, -1):
            return side
        north_is_left = n[1] > 0
        return 1 if (side == "north") == north_is_left else -1

    def building(d, side, height, kind="tower", scale=1.0, jitter=True):
        c, t = frame(d)
        n = (-t[1], t[0])                      # left of the line's direction
        s = side_sign(n, side)
        off = setback + (rng.uniform(-4, 4) if jitter else 0)
        center = (c[0] + n[0] * s * off, c[1] + n[1] * s * off)
        if podium_h > 0:
            add(rect(center, t, n, pw * scale / 2, pd * scale / 2), "podium", 0, podium_h)
        if kind == "landmark":
            add(rect(center, t, n, tw * scale / 2, td * scale / 2), "landmark", podium_h, height * 0.86)
            add(rect(center, t, n, tw * scale * 0.34, td * scale * 0.34), "crown", height * 0.86, height)
        else:
            add(rect(center, t, n, tw * scale / 2, td * scale / 2), "tower", podium_h, height)
        return s

    # landmarks first; regular towers keep their distance from them
    taken = []
    for lm in landmarks:
        h = float(lm.get("stories", 42)) * story
        s = building(lm["d"], lm.get("side", "north"), h, kind="landmark", scale=float(lm.get("scale", 1.35)), jitter=False)
        taken.append((lm["d"], s))

    d = start + spacing / 2
    while d < end:
        for side in sides:
            dd = d + rng.uniform(-10, 10)
            c, t = frame(dd)
            n = (-t[1], t[0])
            s = side_sign(n, side)
            if any(abs(dd - ld) < spacing * 0.9 and s == ls for ld, ls in taken):
                continue
            # stretches that already have towers: only fill some of the gaps
            keep = 1.0
            for zc, zr, zf in existing:
                if math.dist(c, zc) < zr:
                    keep = min(keep, zf)
            if rng.random() > keep:
                continue
            building(dd, side, rng.randint(int(lo), int(hi)) * story)
        d += spacing
    return feats


# ---------------------------------------------------------------- story chapters

def snap_to_line(coords, point):
    """Return (distance_along_m, total_m, projection) for the closest spot on the line."""
    proj = LocalProjection(*coords[0])
    pts = [proj.fwd(p) for p in coords]
    q = proj.fwd(point)
    best, along, run = (float("inf"), 0.0), 0.0, 0.0
    for a, b in zip(pts, pts[1:]):
        vx, vy = b[0] - a[0], b[1] - a[1]
        L2 = vx * vx + vy * vy or 1e-9
        t = max(0.0, min(1.0, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / L2))
        d = math.dist(q, (a[0] + vx * t, a[1] + vy * t))
        if d < best[0]:
            best, along = (d, 0), run + t * math.sqrt(L2)
        run += math.sqrt(L2)
    return along, run, proj, pts


def point_at(pts, dist):
    run = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = math.dist(a, b)
        if run + seg >= dist:
            f = (dist - run) / (seg or 1e-9)
            return (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
        run += seg
    return pts[-1]


def chapter_camera(ch: dict, line, owner: str) -> dict:
    """Work out the camera for one story chapter.

    A chapter can give `center = [lng, lat]` directly, or place itself on the project's
    route with `near = [lng, lat]` (snapped to the line) or `along = 0..1` (fraction of
    the way along). On the route, the camera looks down the line in the travel direction.
    """
    cam = {"zoom": float(ch.get("zoom", 15.6)), "pitch": float(ch.get("pitch", 62)),
           "bearing": float(ch.get("bearing", 0))}
    if "center" in ch:
        cam["center"] = ch["center"]
        return cam
    if line is None:
        raise ContentError(f"{owner}: chapter '{ch.get('title')}' uses near/along but the project has no route line")
    if "near" in ch:
        along, total, proj, pts = snap_to_line(line, ch["near"])
    elif "along" in ch:
        _, total, proj, pts = snap_to_line(line, line[0])
        along = max(0.0, min(1.0, float(ch["along"]))) * total
    else:
        raise ContentError(f"{owner}: chapter '{ch.get('title')}' needs center, near or along")
    here = point_at(pts, along)
    a, b = point_at(pts, max(0, along - 150)), point_at(pts, min(total, along + 150))
    heading = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))
    cam["center"] = proj.inv(here)
    if "bearing" not in ch:
        cam["bearing"] = round(heading + float(ch.get("bearing_offset", 0)), 1)
    return cam


# ---------------------------------------------------------------- build

def build(verbose: bool = True) -> bool:
    try:
        site_cfg = tomllib.loads((CONTENT / "site.toml").read_text())
    except FileNotFoundError:
        site_cfg = {}
    except tomllib.TOMLDecodeError as e:
        print(f"\n✗ Build failed: content/site.toml isn't valid TOML: {e}\n"
              "   Common causes: text without quotes (\"like this\"), a missing comma between list items,\n"
              "   or a missing closing ] or \"\"\".", file=sys.stderr)
        return False

    projects, shapes, structures, errors = [], [], [], []

    # Hide lists from content/site.toml: quick A/B toggles without touching project files.
    hide = set(site_cfg.get("hide", []))
    hide_statuses = set(site_cfg.get("hide_statuses", []))
    all_slugs = {f.stem for f in PROJECTS_DIR.glob("*.md")}
    for name in sorted(hide - all_slugs):
        print(f"   ! site.toml hide: no project file named '{name}.md' (typo?)", file=sys.stderr)
    for st in sorted(hide_statuses - set(STATUSES)):
        print(f"   ! site.toml hide_statuses: '{st}' isn't a status ({', '.join(STATUSES)})", file=sys.stderr)
    hidden = 0

    for path in sorted(PROJECTS_DIR.glob("*.md")):
        slug = path.stem
        if slug.startswith("_") or slug in hide:  # _files (templates, scratch) are never published
            hidden += slug in hide
            continue
        try:
            meta, body = split_front_matter(path.read_text(encoding="utf-8"), path)
            if meta.get("draft"):
                continue
            if not meta.get("title"):
                raise ContentError(f"{path.name}: missing `title`")
            status = meta.get("status", "planned")
            if status not in STATUSES:
                raise ContentError(f"{path.name}: status must be one of {', '.join(STATUSES)} (got '{status}')")
            if status in hide_statuses:
                hidden += 1
                continue

            feats = load_geometry(meta["geometry"], path.name) if meta.get("geometry") else []
            all_pts = [p for f in feats for p in iter_coords(f["geometry"])]

            location = meta.get("location")
            if location is None and all_pts:  # pin goes at the middle of the shape
                location = all_pts[len(all_pts) // 2]
            if location is None:
                raise ContentError(f"{path.name}: needs `location = [lng, lat]` or a `geometry` file")
            if not (-119.5 < location[0] < -117 and 33 < location[1] < 35):
                raise ContentError(f"{path.name}: location {location} isn't in LA — is it [longitude, latitude]?")

            pts_for_bbox = all_pts or [location]
            bbox = [min(p[0] for p in pts_for_bbox), min(p[1] for p in pts_for_bbox),
                    max(p[0] for p in pts_for_bbox), max(p[1] for p in pts_for_bbox)]

            length_m, main_line = 0.0, None
            for f in feats:
                f["properties"] = {**f.get("properties", {}), "slug": slug, "status": status}
                shapes.append(f)
                for line in lines_of(f["geometry"]):
                    main_line = main_line or line
                    length_m += line_length_m(line)
                    if meta.get("elevated"):
                        structures.extend(elevated_structures(slug, line, meta["elevated"]))
                    if meta.get("massing") and line is main_line:
                        structures.extend(massing_structures(slug, line, meta["massing"], path.name))

            chapters = []
            for i, ch in enumerate(meta.get("chapters", [])):
                if not ch.get("title"):
                    raise ContentError(f"{path.name}: chapter {i + 1} needs a title")
                chapters.append({"title": ch["title"], "text_md": ch.get("text", ""),
                                 "camera": chapter_camera(ch, main_line, path.name)})

            projects.append({
                "slug": slug,
                "title": meta["title"],
                "status": status,
                "status_label": STATUSES[status],
                "category": meta.get("category", ""),
                "summary": meta.get("summary", ""),
                "year": str(meta.get("year", "")),
                "location": [round(location[0], 6), round(location[1], 6)],
                "bbox": bbox,
                "length_km": round(length_m / 1000, 2) if length_m else None,
                "elevated": bool(meta.get("elevated")),
                "model": meta.get("model", ""),
                "image": meta.get("image", ""),
                "icon": meta.get("icon", ""),
                "links": meta.get("links", []),
                "order": meta.get("order", 100),
                "chapters": chapters,
                "body_md": body,
            })
        except (ContentError, KeyError, ValueError, json.JSONDecodeError) as e:
            errors.append(str(e) if isinstance(e, ContentError) else f"{path.name}: {e!r}")

    if errors:
        print("\n✗ Build failed — fix these and save again:", file=sys.stderr)
        for e in errors:
            print("   •", e, file=sys.stderr)
        return False

    projects.sort(key=lambda p: (p["order"], p["status"] != "idea", p["title"]))
    DATA_OUT.mkdir(parents=True, exist_ok=True)
    (DATA_OUT / "projects.json").write_text(json.dumps({
        "site": {
            "title": site_cfg.get("title", "Future of LA"),
            "author": site_cfg.get("author", ""),
            "tagline": site_cfg.get("tagline", ""),
            "about_md": site_cfg.get("about", ""),
            "statuses": STATUSES,
        },
        "projects": projects,
        "built_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }, indent=1))
    (DATA_OUT / "shapes.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": shapes}))
    (DATA_OUT / "structures.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": structures}))
    if verbose:
        print(f"✓ Built {len(projects)} projects ({hidden} hidden), {len(shapes)} shapes, {len(structures)} 3D pieces "
              f"→ site/data/  ({time.strftime('%H:%M:%S')})")
    return True


# ---------------------------------------------------------------- dev server

def content_fingerprint() -> tuple:
    files = [CONTENT / "site.toml", *PROJECTS_DIR.glob("*.md"), *GEO_DIR.glob("*.geojson")]
    return tuple(sorted((str(f), f.stat().st_mtime) for f in files if f.exists()))


def watch_loop():
    last = content_fingerprint()
    while True:
        time.sleep(0.8)
        now = content_fingerprint()
        if now != last:
            last = now
            build()


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # keep the terminal readable
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # always show the latest build
        super().end_headers()


def serve(port: int):
    threading.Thread(target=watch_loop, daemon=True).start()
    handler = functools.partial(QuietHandler, directory=str(SITE))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"→ Open http://localhost:{port}   (edits in content/ rebuild automatically; Ctrl+C to stop)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Build the Future of LA site data.")
    ap.add_argument("--serve", action="store_true", help="serve the site locally and rebuild on changes")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    ok = build()
    if args.serve:
        serve(args.port)
    elif not ok:
        sys.exit(1)
