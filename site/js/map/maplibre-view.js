// MapLibre engine: a free, open-source map that renders flat (2D) or tilted with
// extruded buildings (3D). Basemap tiles: OpenFreeMap (free, no API key), data © OpenStreetMap.
import { STATUS_COLORS, STRUCTURE_COLORS, CONTEXT_COLORS } from "./colors.js";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const LAYERS_URL = "data/layers/"; // written by scripts/fetch_layers.py
const LA_VIEW = { center: [-118.36, 34.04], zoom: 10.2 };
const VIEW_3D = { pitch: 58, bearing: -18 };
const FONT = ["Noto Sans Regular"];
const GHOST = 0.16; // opacity of non-selected projects while one is spotlighted

const statusColor = ["match", ["get", "status"],
  "built", STATUS_COLORS.built,
  "construction", STATUS_COLORS.construction,
  "planned", STATUS_COLORS.planned,
  "idea", STATUS_COLORS.idea,
  "#888"];

export class MapLibreView {
  constructor(container, { mode = "2d", interactive = true, initialView = LA_VIEW, cooperative = false } = {}) {
    this.mode = mode;
    this.handlers = {};
    this.data = { projects: [], shapes: empty(), structures: empty() };
    this.padding = { top: 40, right: 40, bottom: 40, left: 40 };
    this.hovered = null;
    this.selected = null;
    this.statuses = null; // null = all
    this.context = { rail: false, bike: false };

    this.map = new maplibregl.Map({
      container,
      style: STYLE_URL,
      ...initialView,
      ...(mode === "3d" ? VIEW_3D : {}),
      maxPitch: 75,
      interactive,
      cooperativeGestures: cooperative, // embedded maps: page scroll stays page scroll
      attributionControl: { compact: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    this.tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "fl-tip" });
    this.ready = new Promise((resolve) => this.map.on("load", async () => {
      await this._setup();
      // Small maps (phones, embedded boxes): start with the map credits folded into the ⓘ button.
      if (container.clientWidth < 520) {
        container.querySelectorAll(".maplibregl-ctrl-attrib").forEach((el) => el.classList.remove("maplibregl-compact-show"));
      }
      resolve(this);
    }));
  }

  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  _emit(event, ...args) { (this.handlers[event] || []).forEach((fn) => fn(...args)); }

  // ------------------------------------------------------------ setup
  async _setup() {
    const m = this.map;
    const style = m.getStyle();
    const vectorId = style.sources.openmaptiles ? "openmaptiles"
      : Object.keys(style.sources).find((id) => style.sources[id].type === "vector");
    const firstSymbol = style.layers.find((l) => l.type === "symbol")?.id;

    // 3D buildings from OpenStreetMap height data
    if (vectorId) {
      m.addLayer({
        id: "fl-buildings", type: "fill-extrusion", source: vectorId, "source-layer": "building", minzoom: 12.5,
        layout: { visibility: this.mode === "3d" ? "visible" : "none" },
        paint: {
          "fill-extrusion-color": "#e6e6e1",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.82,
        },
      }, firstSymbol);
    }

    await this._addContextLayers(vectorId);
    this._addProjectLayers();
    this._wireEvents();
    this._applyData();
    this._applyFilters();
    window.__flMap = m; // handy for poking at the map from the browser console
  }

  // Existing Metro rail + bike network. Prefers our own files (every zoom, official
  // colors); falls back to the basemap's data if fetch_layers.py hasn't been run.
  async _addContextLayers(vectorId) {
    const m = this.map;
    const have = async (f) => { try { return (await fetch(LAYERS_URL + f, { method: "HEAD" })).ok; } catch { return false; } };
    const [hasMetro, hasBike] = await Promise.all([have("metro.geojson"), have("bike.geojson")]);
    const vis = (on) => ({ visibility: on ? "visible" : "none" });

    // ---- bike
    if (hasBike) {
      // ~1 MB, so it's only downloaded the first time the bike layer is switched on
      m.addSource("ctx-bike", { type: "geojson", data: empty() });
      this._lazy = { "ctx-bike": LAYERS_URL + "bike.geojson" };
      // Bike lines: both bike layers below use opacity 0.5 (painted lanes, then paths/protected)
      m.addLayer({ id: "ctx-bike-lane", type: "line", source: "ctx-bike", minzoom: 10.5,
        filter: ["==", ["get", "kind"], "lane"], layout: { ...vis(false), "line-cap": "round" },
        paint: { "line-color": CONTEXT_COLORS.bikeLane, "line-opacity": 0.5,
          "line-width": ["interpolate", ["linear"], ["zoom"], 10.5, 0.6, 13, 1.4, 17, 3] } });
      m.addLayer({ id: "ctx-bike", type: "line", source: "ctx-bike", minzoom: 8.5,
        filter: ["in", ["get", "kind"], ["literal", ["path", "protected"]]], layout: { ...vis(false), "line-cap": "round" },
        paint: { "line-color": CONTEXT_COLORS.bike, "line-opacity": 0.5,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8.5, 0.8, 12, 1.8, 17, 4] } });
    } else if (vectorId) {
      m.addLayer({ id: "ctx-bike", type: "line", source: vectorId, "source-layer": "transportation", minzoom: 11,
        filter: ["all", ["==", ["get", "class"], "path"], ["==", ["get", "subclass"], "cycleway"]],
        layout: { ...vis(false), "line-cap": "round" },
        paint: { "line-color": CONTEXT_COLORS.bike, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 3.5], "line-opacity": 0.5 } });
    }

    // ---- Metro
    if (hasMetro) {
      m.addSource("ctx-metro", { type: "geojson", data: LAYERS_URL + "metro.geojson" });
      const width = ["interpolate", ["linear"], ["zoom"], 8, 2, 11, 3, 14, 4.8, 17, 7.5];
      const casing = ["interpolate", ["linear"], ["zoom"], 8, 3.4, 11, 5, 14, 7.5, 17, 10.5];
      m.addLayer({ id: "ctx-rail-casing", type: "line", source: "ctx-metro", layout: { ...vis(false), "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": casing, "line-opacity": ["case", ["get", "underground"], 0.5, 0.5] } });
      // underground: same color, dashed and a little lighter
      // Underground Metro lines: opacity 0.5 (dashed so they still read differently)
      m.addLayer({ id: "ctx-rail-under", type: "line", source: "ctx-metro", filter: ["==", ["get", "underground"], true],
        layout: { ...vis(false), "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": width, "line-opacity": 0.5, "line-dasharray": [1.6, 1.1] } });
      m.addLayer({ id: "ctx-rail", type: "line", source: "ctx-metro", filter: ["!=", ["get", "underground"], true],
        layout: { ...vis(false), "line-cap": "round", "line-join": "round" },
        // Above-ground Metro lines: opacity 0.5 keeps them soft so projects stand out
        paint: { "line-color": ["get", "color"], "line-width": width, "line-opacity": 0.5 } });
      if (await have("stations.geojson")) {
        m.addSource("ctx-stations", { type: "geojson", data: LAYERS_URL + "stations.geojson" });
        m.addLayer({ id: "ctx-stations", type: "circle", source: "ctx-stations", minzoom: 11, layout: vis(false),
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.2, 15, 5], "circle-color": "#ffffff",
            "circle-stroke-color": "#3a3a44", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 1, 15, 2] } });
        m.addLayer({ id: "ctx-station-labels", type: "symbol", source: "ctx-stations", minzoom: 13.5, layout: {
          ...vis(false), "text-field": ["get", "name"], "text-font": FONT, "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true },
          paint: { "text-color": "#3a3a44", "text-halo-color": "#fff", "text-halo-width": 1.4 } });
      }
    } else if (vectorId) {
      m.addLayer({ id: "ctx-rail", type: "line", source: vectorId, "source-layer": "transportation",
        filter: ["all", ["==", ["get", "class"], "transit"], ["in", ["get", "subclass"], ["literal", ["subway", "light_rail", "monorail"]]]],
        layout: { ...vis(false), "line-cap": "round" },
        paint: { "line-color": CONTEXT_COLORS.rail, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.6, 16, 5], "line-opacity": 0.5 } });
    }
  }

  _addProjectLayers() {
    const m = this.map;
    m.addSource("fl-shapes", { type: "geojson", data: empty(), promoteId: "slug" });
    m.addSource("fl-pins", { type: "geojson", data: empty(), promoteId: "slug" });
    m.addSource("fl-structures", { type: "geojson", data: empty() });
    const isLine = ["==", ["geometry-type"], "LineString"];

    m.addLayer({ id: "fl-area", type: "fill", source: "fl-shapes", filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": statusColor, "fill-opacity": 0.14 } });
    // soft glow under the spotlighted project's line
    m.addLayer({ id: "fl-line-glow", type: "line", source: "fl-shapes", filter: ["==", ["get", "slug"], ""],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": statusColor, "line-blur": 6, "line-opacity": 0.45,
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 16, 16, 30] } });
    m.addLayer({ id: "fl-line-casing", type: "line", source: "fl-shapes", filter: isLine,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 6, 16, 14] } });
    m.addLayer({ id: "fl-line", type: "line", source: "fl-shapes", filter: isLine,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": statusColor, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3.2, 16, 8] } });

    m.addLayer({ id: "fl-structures", type: "fill-extrusion", source: "fl-structures",
      layout: { visibility: this.mode === "3d" ? "visible" : "none" },
      paint: {
        "fill-extrusion-color": ["match", ["get", "kind"],
          "deck", STRUCTURE_COLORS.deck, "rail", STRUCTURE_COLORS.rail, "pillar", STRUCTURE_COLORS.pillar,
          "podium", STRUCTURE_COLORS.podium, "tower", STRUCTURE_COLORS.tower,
          "landmark", STRUCTURE_COLORS.landmark, "crown", STRUCTURE_COLORS.crown, "#999"],
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.96,
      } });

    // pulsing halo under the spotlighted project's pin
    m.addLayer({ id: "fl-pin-halo", type: "circle", source: "fl-pins", filter: ["==", ["get", "slug"], ""],
      paint: { "circle-color": statusColor, "circle-radius": 16, "circle-opacity": 0.25, "circle-pitch-alignment": "viewport" } });
    m.addLayer({ id: "fl-pins", type: "circle", source: "fl-pins",
      paint: { "circle-color": statusColor, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5, "circle-pitch-alignment": "viewport" } });
    m.addLayer({ id: "fl-pin-labels", type: "symbol", source: "fl-pins", minzoom: 10.8,
      layout: { "text-field": ["get", "title"], "text-font": FONT, "text-size": 12.5,
        "text-offset": [0, 1.25], "text-anchor": "top", "text-max-width": 11, "text-optional": true },
      paint: { "text-color": "#2a2a30", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });
  }

  _wireEvents() {
    const m = this.map;
    for (const layer of ["fl-pins", "fl-line", "fl-area"]) {
      m.on("mousemove", layer, (e) => {
        const f = e.features[0];
        m.getCanvas().style.cursor = "pointer";
        this.highlight(f.properties.slug);
        const p = this._project(f.properties.slug);
        if (p) this.tooltip.setLngLat(e.lngLat).setHTML(`${escapeHtml(p.title)}<small>${escapeHtml(p.status_label)}</small>`).addTo(m);
        this._emit("hover", f.properties.slug);
      });
      m.on("mouseleave", layer, () => {
        m.getCanvas().style.cursor = "";
        this.highlight(null);
        this.tooltip.remove();
        this._emit("hover", null);
      });
      m.on("click", layer, (e) => this._emit("select", e.features[0].properties.slug));
    }
    // Metro line names on hover
    for (const layer of ["ctx-rail", "ctx-rail-under"]) {
      if (!m.getLayer(layer) || m.getLayer(layer).source !== "ctx-metro") continue;
      m.on("mousemove", layer, (e) => {
        if (this.hovered) return; // projects win
        const pr = e.features[0].properties;
        this.tooltip.setLngLat(e.lngLat).setHTML(`${escapeHtml(pr.name)}<small>Metro Rail${pr.underground ? " · underground" : ""}</small>`).addTo(m);
      });
      m.on("mouseleave", layer, () => { if (!this.hovered) this.tooltip.remove(); });
    }
  }

  // ------------------------------------------------------------ public API
  setData({ projects, shapes, structures }) {
    this.data = { projects, shapes, structures };
    // Our sources exist once the map has loaded; isStyleLoaded() can briefly report false
    // while tiles stream in, so check for the source itself instead.
    if (this.map.getSource("fl-pins")) { this._applyData(); this._applyFilters(); }
  }

  _applyData() {
    const { projects, shapes, structures } = this.data;
    this.map.getSource("fl-shapes").setData(shapes);
    this.map.getSource("fl-structures").setData(structures);
    this.map.getSource("fl-pins").setData({
      type: "FeatureCollection",
      features: projects.map((p) => ({
        type: "Feature",
        properties: { slug: p.slug, title: p.title, status: p.status },
        geometry: { type: "Point", coordinates: p.location },
      })),
    });
  }

  setMode(mode, { animate = true } = {}) {
    this.mode = mode;
    const vis = mode === "3d" ? "visible" : "none";
    for (const id of ["fl-buildings", "fl-structures"]) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", vis);
    const cam = mode === "3d" ? VIEW_3D : { pitch: 0, bearing: 0 };
    animate ? this.map.easeTo({ ...cam, duration: 1100 }) : this.map.jumpTo(cam);
    this._emit("mode", mode);
  }

  setFilter(statuses) { this.statuses = new Set(statuses); this._applyFilters(); }

  // Spotlight one project (others fade to ghosts), or pass null to show all equally.
  setSelected(slug) { this.selected = slug || null; this._applyFilters(); }

  _applyFilters() {
    const m = this.map;
    if (!m.getLayer("fl-pins")) return;
    const sel = this.selected;
    const statusOk = this.statuses ? ["in", ["get", "status"], ["literal", [...this.statuses]]] : ["==", 1, 1];
    const isSel = ["==", ["get", "slug"], sel || ""];
    const isLine = ["==", ["geometry-type"], "LineString"];
    const hover = (a, b) => ["case", ["boolean", ["feature-state", "hover"], false], a, b];
    const ghost = (full) => (sel ? ["case", isSel, full, GHOST] : full);

    // a spotlighted project stays visible even if its status is filtered out
    const visible = sel ? ["any", isSel, statusOk] : statusOk;
    m.setFilter("fl-pins", visible);
    m.setFilter("fl-pin-labels", visible);
    m.setFilter("fl-line", ["all", isLine, visible]);
    m.setFilter("fl-line-casing", ["all", isLine, visible]);
    m.setFilter("fl-area", ["all", ["==", ["geometry-type"], "Polygon"], visible]);
    m.setFilter("fl-line-glow", ["all", isLine, isSel]);
    m.setFilter("fl-pin-halo", isSel);

    const okSlugs = this.data.projects
      .filter((p) => (sel ? p.slug === sel : !this.statuses || this.statuses.has(p.status)))
      .map((p) => p.slug);
    m.setFilter("fl-structures", ["in", ["get", "slug"], ["literal", okSlugs]]);

    m.setPaintProperty("fl-line", "line-opacity", ghost(0.95));
    m.setPaintProperty("fl-line-casing", "line-opacity", ghost(1));
    m.setPaintProperty("fl-line", "line-width", ["interpolate", ["linear"], ["zoom"],
      10, sel ? ["case", isSel, 6, 2.5] : hover(5, 3.2), 16, sel ? ["case", isSel, 12, 6] : hover(11, 8)]);
    m.setPaintProperty("fl-area", "fill-opacity", sel ? ["case", isSel, 0.32, 0.04] : hover(0.28, 0.14));
    m.setPaintProperty("fl-pins", "circle-opacity", ghost(1));
    m.setPaintProperty("fl-pins", "circle-stroke-opacity", ghost(1));
    m.setPaintProperty("fl-pins", "circle-radius", sel ? ["case", isSel, 10, hover(8, 6)] : hover(10, 7));
    m.setPaintProperty("fl-pin-labels", "text-opacity", ghost(1));
    this._pulse(!!sel);
  }

  _pulse(on) {
    cancelAnimationFrame(this._pulseRaf);
    if (!on) return;
    const tick = (t) => {
      const k = (Math.sin(t / 420) + 1) / 2; // 0..1
      this.map.setPaintProperty("fl-pin-halo", "circle-radius", 14 + k * 12);
      this.map.setPaintProperty("fl-pin-halo", "circle-opacity", 0.35 - k * 0.25);
      this._pulseRaf = requestAnimationFrame(tick);
    };
    this._pulseRaf = requestAnimationFrame(tick);
  }

  // Turn a context layer ("rail" | "bike") on or off.
  setContextLayer(name, visible) {
    this.context[name] = visible;
    const src = name === "bike" ? "ctx-bike" : null;
    if (visible && src && this._lazy?.[src]) {
      this.map.getSource(src).setData(this._lazy[src]);
      delete this._lazy[src];
    }
    const ids = name === "rail" ? ["ctx-rail-casing", "ctx-rail-under", "ctx-rail", "ctx-stations", "ctx-station-labels"]
      : ["ctx-bike", "ctx-bike-lane"];
    for (const id of ids) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }

  setPadding(padding) { this.padding = { ...this.padding, ...padding }; }

  highlight(slug) {
    if (this.hovered === slug || !this.map.getSource("fl-pins")) return;
    for (const src of ["fl-pins", "fl-shapes"]) {
      if (this.hovered) this.map.setFeatureState({ source: src, id: this.hovered }, { hover: false });
      if (slug) this.map.setFeatureState({ source: src, id: slug }, { hover: true });
    }
    this.hovered = slug;
  }

  focus(slug, { duration = 2000 } = {}) {
    const p = this._project(slug);
    if (!p) return;
    const is3d = this.mode === "3d";
    const [w, s, e, n] = p.bbox;
    const isPoint = Math.abs(e - w) < 1e-4 && Math.abs(n - s) < 1e-4;
    let target;
    const cam = is3d ? VIEW_3D : { pitch: 0, bearing: 0 };
    if (isPoint) {
      target = { center: p.location, zoom: is3d ? 15 : 13.6 };
    } else {
      // Fit the project's box into the space left after padding (panel etc.).
      // Done by hand: MapLibre's cameraForBounds also adds padding the map already
      // remembers, which counted the panel twice and zoomed far out on long projects.
      target = { center: [(w + e) / 2, (s + n) / 2], zoom: this._fitZoom(p.bbox, cam.bearing) - (is3d ? 0.2 : 0) };
    }
    this.map.flyTo({ ...target, ...cam, padding: this.padding, duration, essential: true });
  }

  // Zoom level at which a [west, south, east, north] box fits the padded map area,
  // allowing for the map's rotation (bearing).
  _fitZoom([w, s, e, n], bearing = 0) {
    const el = this.map.getContainer();
    const pad = this.padding;
    const availW = Math.max(80, el.clientWidth - pad.left - pad.right);
    const availH = Math.max(80, el.clientHeight - pad.top - pad.bottom);
    const mx = (lng) => (lng + 180) / 360;                         // Web Mercator, 0..1
    const my = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2;
    const cx = (mx(w) + mx(e)) / 2, cy = (my(s) + my(n)) / 2;
    const r = (bearing * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    let xs = [], ys = [];
    for (const [x, y] of [[mx(w), my(n)], [mx(e), my(n)], [mx(e), my(s)], [mx(w), my(s)]]) {
      const dx = x - cx, dy = y - cy;                               // rotate corners into screen space
      xs.push(dx * cos + dy * sin);
      ys.push(-dx * sin + dy * cos);
    }
    const spanX = Math.max(...xs) - Math.min(...xs) || 1e-9;
    const spanY = Math.max(...ys) - Math.min(...ys) || 1e-9;
    const zoom = Math.log2(Math.min(availW / (spanX * 512), availH / (spanY * 512)));
    return Math.max(3, Math.min(16, zoom));
  }

  // Move the camera to an explicit view (used by story chapters).
  flyToCamera({ center, zoom, pitch = 60, bearing = 0 }, { duration = 2400 } = {}) {
    if (pitch > 0 && this.mode !== "3d") this.setMode("3d", { animate: false });
    this.map.flyTo({ center, zoom, pitch, bearing, padding: this.padding, duration, essential: true, curve: 1.2 });
  }

  // Ride the camera along a project's line in 3D. Any drag/scroll stops it.
  flyRoute(slug, { speedKmPerSec = 0.9, zoom = 16.2, pitch = 66 } = {}) {
    const line = this.data.shapes.features.find((f) => f.properties.slug === slug && f.geometry.type === "LineString");
    if (!line) return Promise.resolve();
    if (this.mode !== "3d") this.setMode("3d", { animate: false });

    const path = buildPath(line.geometry.coordinates);
    const durationMs = Math.min(60000, Math.max(12000, (path.total / 1000 / speedKmPerSec) * 1000));
    const m = this.map;
    this.stopFlight?.();

    return new Promise((resolve) => {
      let raf, start, bearing = bearingBetween(path.at(0), path.at(400));
      const stop = () => {
        cancelAnimationFrame(raf);
        ["mousedown", "wheel", "touchstart"].forEach((ev) => m.getCanvas().removeEventListener(ev, stop));
        this.stopFlight = null;
        this._emit("flight", false);
        resolve();
      };
      this.stopFlight = stop;
      ["mousedown", "wheel", "touchstart"].forEach((ev) => m.getCanvas().addEventListener(ev, stop, { passive: true }));

      m.flyTo({ center: path.at(0), zoom, pitch, bearing, padding: { top: 0, right: 0, bottom: 0, left: 0 }, duration: 2200 });
      m.once("moveend", () => {
        if (this.stopFlight !== stop) return;
        this._emit("flight", true);
        const step = (t) => {
          start ??= t;
          const k = Math.min(1, (t - start) / durationMs);
          const d = easeInOut(k) * path.total;
          const target = bearingBetween(path.at(d), path.at(d + 450));
          bearing = lerpAngle(bearing, target, 0.04);
          m.jumpTo({ center: path.at(d), bearing, pitch, zoom });
          if (k < 1) raf = requestAnimationFrame(step); else stop();
        };
        raf = requestAnimationFrame(step);
      });
    });
  }

  // Future: load a SketchUp-exported .glb (project.model) with a three.js custom layer.
  // The data already carries `model`; this engine simply ignores it for now.

  _project(slug) { return this.data.projects.find((p) => p.slug === slug); }
}

// ------------------------------------------------------------ helpers
function empty() { return { type: "FeatureCollection", features: [] }; }

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function buildPath(coords) {
  const lat0 = coords[0][1] * Math.PI / 180;
  const kx = 111320 * Math.cos(lat0), ky = 110540;
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    const dx = (coords[i][0] - coords[i - 1][0]) * kx, dy = (coords[i][1] - coords[i - 1][1]) * ky;
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const total = cum[cum.length - 1];
  return {
    total,
    at(d) {
      d = Math.max(0, Math.min(total, d));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const seg = cum[i] - cum[i - 1] || 1, f = (d - cum[i - 1]) / seg;
      return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f];
    },
  };
}

function bearingBetween(a, b) {
  const dx = (b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), dy = b[1] - a[1];
  return Math.atan2(dx, dy) * 180 / Math.PI;
}
function lerpAngle(a, b, t) { let d = ((b - a + 540) % 360) - 180; return a + d * t; }
function easeInOut(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
