// ---------------------------------------------------------------------------
// The map "engine" boundary.
//
// The rest of the site only talks to the map through the methods below. Today the
// engine is MapLibre (2D map that tilts into 3D). Later we can add another engine
// (e.g. Cesium with Google's photorealistic 3D city, or a three.js scene that loads
// SketchUp models) that implements the same methods, and switch with one line:
//
//     createMapView(el, { engine: "cesium" })
//
// Interface every engine implements:
//   ready                      Promise that resolves once the map has loaded
//   setData({projects, shapes, structures})
//   setMode("2d" | "3d")
//   setFilter(Set of statuses)
//   setPadding({top, right, bottom, left})   keep focused things clear of overlays
//   focus(slug)                camera moves to a project
//   highlight(slug | null)     hover emphasis
//   flyRoute(slug)             camera rides along a project's line; returns a Promise
//   flyToCamera({center, zoom, pitch, bearing})   explicit camera (story chapters)
//   setContextLayer("rail" | "bike", visible)
//   on("select" | "hover" | "mode", callback)
// ---------------------------------------------------------------------------
import { MapLibreView } from "./maplibre-view.js";

const ENGINES = {
  maplibre: MapLibreView,
  // cesium: CesiumView,   ← future
};

export function createMapView(container, options = {}) {
  const Engine = ENGINES[options.engine || "maplibre"];
  if (!Engine) throw new Error(`Unknown map engine: ${options.engine}`);
  return new Engine(container, options);
}
