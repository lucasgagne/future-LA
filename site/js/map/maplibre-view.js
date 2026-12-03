// MapLibre engine: a free, open-source map that renders flat (2D) or tilted with
// extruded buildings (3D). Basemap tiles: OpenFreeMap (free, no API key), data © OpenStreetMap.
import { STATUS_COLORS, STRUCTURE_COLORS, CONTEXT_COLORS } from "./colors.js";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const LA_VIEW = { center: [-118.36, 34.04], zoom: 10.2 };
const VIEW_3D = { pitch: 58, bearing: -18 };
const FONT = ["Noto Sans Regular"];

const statusColor = ["match", ["get", "status"],
  "built", STATUS_COLORS.built,
  "construction", STATUS_COLORS.construction,
  "planned", STATUS_COLORS.planned,
  "idea", STATUS_COLORS.idea,
  "#888"];

export class MapLibreView {
  constructor(container, { mode = "2d", interactive = true, initialView = LA_VIEW } = {}) {
    this.mode = mode;
    this.handlers = {};
    this.data = { projects: [], shapes: empty(), structures: empty() };
    this.padding = { top: 40, right: 40, bottom: 40, left: 40 };
    this.hovered = null;

    this.map = new maplibregl.Map({
      container,
      style: STYLE_URL,
      ...initialView,
      ...(mode === "3d" ? VIEW_3D : {}),
      maxPitch: 75,
      interactive,
      attributionControl: { compact: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    this.tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: "fl-tip" });
    this.ready = new Promise((resolve) => this.map.on("load", () => { this._setup(); resolve(this); }));
  }

  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  _emit(event, ...args) { (this.handlers[event] || []).forEach((fn) => fn(...args)); }

  // ------------------------------------------------------------ setup
  _setup() {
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

    // Context layers drawn straight from the basemap's OpenStreetMap data (no extra downloads).
    if (vectorId) {
      m.addLayer({ id: "ctx-bike", type: "line", source: vectorId, "source-layer": "transportation", minzoom: 11,
        filter: ["all", ["==", ["get", "class"], "path"], ["==", ["get", "subclass"], "cycleway"]],
        layout: { visibility: "none", "line-cap": "round" },
        paint: { "line-color": CONTEXT_COLORS.bike, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 3.5], "line-opacity": 0.85 } });
      m.addLayer({ id: "ctx-rail", type: "line", source: vectorId, "source-layer": "transportation",
        filter: ["all", ["==", ["get", "class"], "transit"], ["in", ["get", "subclass"], ["literal", ["subway", "light_rail", "monorail"]]]],
        layout: { visibility: "none", "line-cap": "round" },
        paint: {
          "line-color": CONTEXT_COLORS.rail,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.6, 16, 5],
          "line-opacity": ["match", ["get", "brunnel"], "tunnel", 0.55, 0.9],
          "line-dasharray": ["match", ["get", "brunnel"], "tunnel", ["literal", [1.5, 1]], ["literal", [1, 0]]],
        } });
    }

    m.addSource("fl-shapes", { type: "geojson", data: empty(), promoteId: "slug" });
    m.addSource("fl-pins", { type: "geojson", data: empty(), promoteId: "slug" });
    m.addSource("fl-structures", { type: "geojson", data: empty() });

    const hover = (a, b) => ["case", ["boolean", ["feature-state", "hover"], false], a, b];

    m.addLayer({ id: "fl-area", type: "fill", source: "fl-shapes", filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": statusColor, "fill-opacity": hover(0.28, 0.14) } });
    m.addLayer({ id: "fl-line-casing", type: "line", source: "fl-shapes", filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 6, 16, 14] } });
    m.addLayer({ id: "fl-line", type: "line", source: "fl-shapes", filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": statusColor,
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, hover(5, 3.2), 16, hover(11, 8)],
        "line-opacity": 0.95,
      } });

    m.addLayer({ id: "fl-structures", type: "fill-extrusion", source: "fl-structures",
      layout: { visibility: this.mode === "3d" ? "visible" : "none" },
      paint: {
        "fill-extrusion-color": ["match", ["get", "kind"],
          "deck", STRUCTURE_COLORS.deck, "rail", STRUCTURE_COLORS.rail, "pillar", STRUCTURE_COLORS.pillar, "#999"],
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.96,
      } });

    m.addLayer({ id: "fl-pins", type: "circle", source: "fl-pins",
      paint: {
        "circle-color": statusColor,
        "circle-radius": hover(10, 7),
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.5,
        "circle-pitch-alignment": "viewport",
      } });
    m.addLayer({ id: "fl-pin-labels", type: "symbol", source: "fl-pins", minzoom: 10.8,
      layout: {
        "text-field": ["get", "title"], "text-font": FONT, "text-size": 12.5,
        "text-offset": [0, 1.25], "text-anchor": "top", "text-max-width": 11, "text-optional": true,
      },
      paint: { "text-color": "#2a2a30", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } });

    // interaction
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
    this._applyData();
    window.__flMap = m; // handy for poking at the map from the browser console
  }

  // ------------------------------------------------------------ public API
  setData({ projects, shapes, structures }) {
    this.data = { projects, shapes, structures };
    if (this.map.isStyleLoaded() && this.map.getSource("fl-pins")) this._applyData();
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

  setFilter(statuses) {
    const list = [...statuses];
    const statusFilter = ["in", ["get", "status"], ["literal", list]];
    this.map.setFilter("fl-pins", statusFilter);
    this.map.setFilter("fl-pin-labels", statusFilter);
    this.map.setFilter("fl-line", ["all", ["==", ["geometry-type"], "LineString"], statusFilter]);
    this.map.setFilter("fl-line-casing", ["all", ["==", ["geometry-type"], "LineString"], statusFilter]);
    this.map.setFilter("fl-area", ["all", ["==", ["geometry-type"], "Polygon"], statusFilter]);
    const slugs = this.data.projects.filter((p) => statuses.has(p.status)).map((p) => p.slug);
    this.map.setFilter("fl-structures", ["in", ["get", "slug"], ["literal", slugs]]);
  }

  // Turn a context layer ("rail" | "bike") on or off.
  setContextLayer(name, visible) {
    const id = "ctx-" + name;
    if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }

  // Move the camera to an explicit view (used by story chapters).
  flyToCamera({ center, zoom, pitch = 60, bearing = 0 }, { duration = 2400 } = {}) {
    if (pitch > 0 && this.mode !== "3d") this.setMode("3d", { animate: false });
    this.map.flyTo({ center, zoom, pitch, bearing, padding: this.padding, duration, essential: true, curve: 1.2 });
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
    if (isPoint) {
      target = { center: p.location, zoom: is3d ? 15 : 13.6 };
    } else {
      const cam = this.map.cameraForBounds([[w, s], [e, n]], { padding: this.padding });
      target = { center: cam.center, zoom: cam.zoom };
    }
    this.map.flyTo({ ...target, ...(is3d ? VIEW_3D : { pitch: 0, bearing: 0 }), padding: this.padding, duration, essential: true });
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
