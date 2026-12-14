// Home page: project list + map + detail panel.
import { loadData, esc, applySiteInfo, hasRoute } from "./data.js";
import { createMapView } from "./map/map-view.js";
import { iconFor, iconSvg } from "./icons.js";

const $ = (sel) => document.querySelector(sel);
const PANEL_WIDTH = 410; // px kept clear on the right when the panel is open
const isPhone = () => window.matchMedia("(max-width: 820px)").matches;

const { site, projects, shapes, structures } = await loadData();
applySiteInfo(site);
document.title = site.title;
$("#tagline").textContent = site.tagline;

const STATUS_ORDER = ["idea", "construction", "planned"]; // add "built" back here if you ever need it
const activeStatuses = new Set(STATUS_ORDER);
let selected = null;

// ---------------------------------------------------------------- map
// On phones the map is "cooperative": one finger scrolls the page, two fingers move the map.
const view = createMapView($("#map"), { cooperative: isPhone() });
await view.ready;
view.setData({ projects, shapes, structures });
view.on("select", (slug) => select(slug));
view.on("hover", (slug) => document.querySelectorAll(".card").forEach((c) => c.classList.toggle("selected", c.dataset.slug === (slug || selected))));
view.on("flight", (on) => $("#fly-hint").classList.toggle("show", on));
view.on("mode", (mode) => document.querySelectorAll(".mode-toggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode)));

document.querySelectorAll(".mode-toggle button").forEach((b) => b.addEventListener("click", () => view.setMode(b.dataset.mode)));

// Phones: the "Layers" button opens/closes the folded map controls.
$("#tools-btn").addEventListener("click", () => {
  const open = $("#map-tools").classList.toggle("open");
  $("#tools-btn").setAttribute("aria-expanded", open);
});
document.querySelectorAll(".layers-box input").forEach((box) => box.addEventListener("change", () => {
  view.setContextLayer(box.dataset.layer, box.checked);
  const rail = $('[data-layer="rail"]').checked, bike = $('[data-layer="bike"]').checked;
  const hint = [rail && "Dashed = underground", bike && "Thin = painted lanes"].filter(Boolean).join(" · ");
  $("#layer-hint").hidden = !hint;
  $("#layer-hint").textContent = hint;
}));

// ---------------------------------------------------------------- legend + filter chips
$("#legend").innerHTML = STATUS_ORDER.map((s) => `<div><span class="dot ${s}"></span>${esc(site.statuses[s])}</div>`).join("");

function renderChips() {
  $("#chips").innerHTML = STATUS_ORDER.map((s) => {
    const n = projects.filter((p) => p.status === s).length;
    if (!n) return "";
    return `<button class="chip ${activeStatuses.has(s) ? "" : "off"}" data-status="${s}">
      <span class="dot ${s}"></span>${esc(site.statuses[s])} <span class="count">${n}</span></button>`;
  }).join("");
  document.querySelectorAll(".chip").forEach((chip) => chip.addEventListener("click", () => {
    const s = chip.dataset.status;
    activeStatuses.has(s) ? activeStatuses.delete(s) : activeStatuses.add(s);
    if (!activeStatuses.size) STATUS_ORDER.forEach((x) => activeStatuses.add(x)); // never filter everything away
    view.setFilter(activeStatuses);
    renderChips();
    renderList();
  }));
}

// ---------------------------------------------------------------- list
function renderList() {
  const visible = projects.filter((p) => activeStatuses.has(p.status));
  $("#list").innerHTML = visible.map((p) => `
    <button class="card ${p.status} ${p.slug === selected ? "selected" : ""}" data-slug="${p.slug}">
      <div class="card-head">
        <span class="card-icon">${iconSvg(iconFor(p), 16)}</span>
        <div>
          <div class="card-top"><span class="dot ${p.status}"></span>${esc(p.status_label)}${p.category ? " · " + esc(p.category) : ""}</div>
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.summary)}</p>
        </div>
      </div>
    </button>`).join("");
  document.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("click", () => {
      select(card.dataset.slug);
      if (isPhone()) window.scrollTo({ top: 0, behavior: "smooth" }); // the map is at the top on phones
    });
    card.addEventListener("mouseenter", () => view.highlight(card.dataset.slug));
    card.addEventListener("mouseleave", () => view.highlight(null));
  });
}

// ---------------------------------------------------------------- detail panel
function select(slug) {
  const p = projects.find((x) => x.slug === slug);
  if (!p) return;
  selected = slug;
  history.replaceState(null, "", "#" + slug);
  const route = hasRoute(p, shapes);
  $("#panel-body").innerHTML = `
    <span class="badge"><span class="dot ${p.status}"></span>${esc(p.status_label)}</span>
    <h2>${esc(p.title)}</h2>
    <p class="summary">${esc(p.summary)}</p>
    <dl class="meta">
      ${p.year ? `<div><dt>Timeline</dt><dd>${esc(p.year)}</dd></div>` : ""}
      ${p.category ? `<div><dt>Type</dt><dd>${esc(p.category)}</dd></div>` : ""}
      ${p.length_km ? `<div><dt>Length</dt><dd>${p.length_km} km · ${(p.length_km * 0.621).toFixed(1)} mi</dd></div>` : ""}
      ${p.elevated ? `<div><dt>Form</dt><dd>Elevated</dd></div>` : ""}
    </dl>
    <div class="actions">
      <a class="btn primary" href="project.html?p=${encodeURIComponent(p.slug)}">Read more →</a>
      ${route ? `<button class="btn ${p.status === "idea" ? "accent" : ""}" id="fly">▶ Fly the route</button>` : ""}
    </div>`;
  $("#panel").classList.add("open");
  view.setPadding(isPhone() ? { top: 56, right: 24, left: 24, bottom: $("#panel").offsetHeight + 24 } : { right: PANEL_WIDTH, bottom: 40 });
  view.setSelected(slug);
  view.focus(slug);
  $("#fly")?.addEventListener("click", () => view.flyRoute(slug));
  renderList();
}

function closePanel() {
  $("#panel").classList.remove("open");
  selected = null;
  view.setSelected(null);
  history.replaceState(null, "", location.pathname);
  view.setPadding({ top: 40, right: 40, bottom: 40, left: 40 });
  renderList();
}
$("#panel-close").addEventListener("click", closePanel);

// Phones: swipe the bottom card down to dismiss it.
let touchY = null;
$("#panel").addEventListener("touchstart", (e) => { touchY = e.touches[0].clientY; }, { passive: true });
$("#panel").addEventListener("touchend", (e) => {
  if (touchY !== null && e.changedTouches[0].clientY - touchY > 50) closePanel();
  touchY = null;
});

renderChips();
renderList();
if (location.hash.length > 1) select(decodeURIComponent(location.hash.slice(1)));
