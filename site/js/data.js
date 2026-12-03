// Loads the files that scripts/build.py generates in site/data/.
export async function loadData() {
  const [main, shapes, structures] = await Promise.all([
    fetch("data/projects.json").then((r) => r.json()),
    fetch("data/shapes.geojson").then((r) => r.json()),
    fetch("data/structures.geojson").then((r) => r.json()),
  ]);
  return { site: main.site, projects: main.projects, shapes, structures };
}

// Escape text before putting it into HTML.
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Fill in the shared header (site title, author) on every page.
export function applySiteInfo(site) {
  document.querySelectorAll("[data-site-title]").forEach((el) => (el.textContent = site.title));
  document.querySelectorAll("[data-site-author]").forEach((el) => (el.textContent = site.author ? `by ${site.author}` : ""));
}

export function hasRoute(project, shapes) {
  return shapes.features.some((f) => f.properties.slug === project.slug && /LineString/.test(f.geometry.type));
}
