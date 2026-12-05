# Future of LA

A map-first portfolio of projects reshaping Los Angeles: real ones under construction or in planning, plus my own ideas (like the Olympic E-Bike Skyway), with a 2D map that tilts into 3D.

## Run it locally

```bash
cd ~/Desktop/"swe projects"/future-la
python3 scripts/build.py --serve
```

Then open **http://localhost:8000**. Leave it running: every time you save a file in `content/`, the site rebuilds itself. Refresh the browser to see the change. Press `Ctrl+C` to stop.

> Python 3.11+ is required (`python3 --version`). Nothing to install: no npm and no pip packages.

## Add a project (the 2-minute version)

1. Copy any file in `content/projects/`, for example `la-river-path.md`, and rename it to `my-new-thing.md`. The file name becomes the URL.
2. Edit the settings block between the `+++` lines:
   ```toml
   title    = "My New Thing"
   status   = "idea"            # built | construction | planned | idea
   category = "Housing"
   summary  = "One sentence shown in the list."
   year     = "2030"
   location = [-118.2437, 34.0522]   # [longitude, latitude]. Longitude comes first!
   ```
   To get coordinates, right-click a spot in Google Maps. It shows `34.05, -118.24` (lat, lng), so **swap the order**.
3. Write the article below the second `+++` in Markdown (`## Heading`, `- bullet`, `**bold**`, `[link](https://...)`).
4. Save. If something is wrong, the terminal tells you which file and why.

Hide a project without deleting it: add `draft = true`.

Card icon: it's picked from the category automatically. To choose one yourself, add `icon = "bike"`. The options are `bike`, `train`, `walk`, `building`, `tree`, `water`, `plane`, `idea` and `pin`; they're defined in `site/js/icons.js`.

## Lines and areas (routes, districts)

Point a project at a GeoJSON file in `content/geo/`:

```toml
geometry = "my-route.geojson"
```

- **Draw by hand:** go to [geojson.io](https://geojson.io), draw a line or polygon, then Save → GeoJSON and put the file in `content/geo/`.
- **Trace a real street from OpenStreetMap:**
  ```bash
  python3 scripts/fetch_street.py "Olympic Boulevard" \
    --start -118.2251,34.0256 --end -118.4900,34.0121 \
    --via "-118.2655,34.0451;-118.3100,34.0526;-118.4090,34.0597;-118.4140,34.0545;-118.4580,34.0315" \
    --append "-118.4935,34.0118;-118.4970,34.0115;-118.49804,34.01152" \
    --out content/geo/olympic-skyway.geojson
  ```

Add an `[elevated]` section to raise a line into a 3D deck on pillars (see `olympic-skyway.md`). `build.py` computes the deck from the line.

## Proposed towers (massing)

Add a `[massing]` section to a project with a route line, and `build.py` lines the route with simple tower blocks (a podium plus a tower) in 3D view. You set the height range, spacing and setback, list stretches that already have towers (`[[massing.existing]]`, where only some gaps get filled), and place standout towers (`[[massing.landmark]]`). See `wilshire-corridor-buildup.md` for a commented example. Tower colors are in `site/js/map/colors.js`.

## Scroll stories (chapters)

Give a project `[[chapters]]` blocks and its page becomes a scroll tour: the map stays fixed beside the text and flies to each chapter as you reach it. See `olympic-skyway.md` for a full example. Each chapter places the camera with one of:

```toml
[[chapters]]
title = "Over Downtown"
near  = [-118.2656, 34.0454]   # snaps to the route; camera looks down it
# along = 0.5                  # or: halfway along the route
# center = [-118.25, 34.05]    # or: anywhere (set bearing yourself)
zoom  = 15.6                   # optional; also pitch, bearing, bearing_offset
text  = """Markdown text for this step."""
```

`build.py` works out each camera (position and heading along the route) in Python.

## Map layers (Metro + bikes)

The **Existing** box on the map toggles Metro Rail (official line colors, dashed where underground, station dots) and the bike network (thick = off-street paths and protected lanes, thin = painted lanes). The data comes from OpenStreetMap. Download or refresh it with:

```bash
python3 scripts/fetch_layers.py
```

This takes a minute or two and writes `site/data/layers/`. Re-run it every few months to pick up new lines. If the files are missing, the map falls back to the basemap's built-in rail and bike lines, which only appear when zoomed in.

## Your name, tagline, About page

Edit `content/site.toml`.

## How it's built (and why)

| Piece | What it is | Why |
|---|---|---|
| **Python** (`scripts/build.py`) | The "business logic": reads your Markdown/TOML, validates it, computes lengths and 3D deck geometry, and writes JSON for the site. Also runs the local server. | Your strongest language. Zero dependencies. |
| **HTML** (`site/*.html`) | The skeleton of each page. | Every website is HTML at the bottom. |
| **CSS** (`site/css/style.css`) | The look. Colors and sizes are variables at the top. | Change `--idea` and every "My idea" accent updates. |
| **JavaScript** (`site/js/`) | Runs in the browser: draws the list, handles clicks, drives the map. | Browsers only run JS, so the interactive parts must be JS. |
| **MapLibre GL JS** | Open-source map library. Renders vector maps, tilts to 3D, extrudes buildings. | Free, no API key, and the same map does 2D and 3D. |
| **OpenFreeMap + OpenStreetMap** | The basemap tiles (streets, labels, building heights). | Free and no account needed. |
| **marked** | Converts Markdown to HTML in the browser. | So you write articles in Markdown, not HTML. |

**No framework, no Node.js.** Node.js is JavaScript running outside the browser. Most modern sites use it with build tools (npm, Vite, React, Astro) that compile code before it ships. This site doesn't need that yet: the browser loads plain files, and Python does the build step. If it grows (many pages, search, a CMS), migrating to Astro is straightforward because the content is already separate from the code.

### Folder map

```
content/            ← YOU edit these
  site.toml           site title, your name, about text
  projects/*.md       one file per project
  geo/*.geojson       lines/areas for projects
scripts/
  build.py            content → site/data/*.json (+ local server)
  fetch_street.py     trace a street from OpenStreetMap
site/               ← the actual website (this folder is what gets deployed)
  index.html          map page (home)
  projects.html       projects gallery
  project.html        project page (?p=slug): story + 3D view
  about.html
  css/style.css
  js/app.js           map page logic
  js/project.js       project page logic
  js/projects.js      gallery logic
  js/icons.js         project icons
  js/map/map-view.js  the map "engine" boundary (swap 2D↔3D engines here)
  js/map/maplibre-view.js  current engine
  data/               GENERATED by build.py, don't edit
  models/             future SketchUp exports (.glb)
```

### The 3D roadmap (why `map-view.js` exists)

The site only talks to the map through a small interface in `js/map/map-view.js`: `focus`, `setMode`, `flyRoute`, and so on. Today's engine is MapLibre. Possible next steps, none of which require a rewrite:

1. **SketchUp models:** model the skyway (ramps, stations, canopies) in SketchUp, export as **.glb** (glTF), drop it in `site/models/`, and set `model = "models/olympic-skyway.glb"` in the project. Then add a three.js layer to the MapLibre engine that places the model on the map.
2. **Photorealistic city:** a second engine (CesiumJS with Google Photorealistic 3D Tiles) using the same interface. This needs a Google API key with billing set up.

## Put it online

Push to GitHub, then connect the repo to **Cloudflare Pages**, **Netlify** or **Vercel** (all have free tiers):
- Build command: `python3 scripts/build.py`
- Output / publish directory: `site`

Every push re-deploys. You can also skip the build command and just commit `site/data/`, which is what happens by default.

---
Map data © OpenStreetMap contributors · Basemap © OpenFreeMap / OpenMapTiles · Projects marked "My idea" are personal concepts, not official plans.
