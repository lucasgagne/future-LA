// Project page, top to bottom:
//   1. intro: title, summary, quick facts
//   2. an embedded 3D map (a box in the page, like a big image)
//   3. the essay: everything you write below the second +++ in the project file
//   4. the scroll story (only if the project has [[chapters]]): chapter cards on the
//      left, a second map pinned on the right that flies to each chapter as you scroll
//   5. sources + previous/next project
import { loadData, esc, applySiteInfo, hasRoute } from "./data.js";
import { createMapView } from "./map/map-view.js";

const $ = (sel) => document.querySelector(sel);
const slug = new URLSearchParams(location.search).get("p");
const { site, projects, shapes, structures } = await loadData();
applySiteInfo(site);

const p = projects.find((x) => x.slug === slug);
if (!p) {
  $("#article").innerHTML = `<h1>Project not found</h1><p><a href="projects.html">← All projects</a></p>`;
  throw new Error("No project " + slug);
}
document.title = `${p.title} · ${site.title}`;
const route = hasRoute(p, shapes);
const story = p.chapters?.length > 0;
const data = { projects, shapes, structures };

// ---------------------------------------------------------------- page content
$("#article").innerHTML = `
  <div class="crumbs">
    <a class="back" href="projects.html">← All projects</a>
    <a class="back" href="index.html#${encodeURIComponent(p.slug)}">See it on the map</a>
  </div>
  <h1>${esc(p.title)}</h1>
  <p class="summary">${esc(p.summary)}</p>
  <dl class="meta">
    <div><dt>Status</dt><dd><span class="dot ${p.status}"></span> ${esc(p.status_label)}</dd></div>
    ${p.year ? `<div><dt>Timeline</dt><dd>${esc(p.year)}</dd></div>` : ""}
    ${p.category ? `<div><dt>Type</dt><dd>${esc(p.category)}</dd></div>` : ""}
    ${p.length_km ? `<div><dt>Length</dt><dd>${p.length_km} km · ${(p.length_km * 0.621).toFixed(1)} mi</dd></div>` : ""}
  </dl>

  <figure class="embed" id="embed">
    <div id="map" class="map"></div>
    <div class="mode-toggle" role="group" aria-label="Map view">
      <button data-mode="2d">2D</button>
      <button data-mode="3d" class="active">3D</button>
    </div>
    ${route ? `<button class="btn embed-fly ${p.status === "idea" ? "accent" : "primary"}" id="fly">▶ Fly the route</button>` : ""}
    <div class="fly-hint" id="fly-hint">Flying the route · drag or scroll to stop</div>
  </figure>

  ${p.image ? `<p><img src="${esc(p.image)}" alt="" class="hero-img"></p>` : ""}
  <div class="prose essay">${marked.parse(p.body_md)}</div>

  ${story ? `
  <section class="story-section" id="story">
    <header class="story-head">
      <span class="eyebrow">The tour</span>
      <h2>${esc(p.title)}, step by step</h2>
      <p>Scroll through the chapters; the map follows along.</p>
    </header>
    <div class="story-grid">
      <div class="story-chapters">
        ${p.chapters.map((c, i) => `
        <div class="chapter" data-index="${i}">
          <div class="chapter-card">
            <span class="num">${String(i + 1).padStart(2, "0")} / ${String(p.chapters.length).padStart(2, "0")}</span>
            <h3>${esc(c.title)}</h3>
            <div class="prose">${marked.parse(c.text_md || "")}</div>
          </div>
        </div>`).join("")}
      </div>
      <div class="story-map-wrap"><div id="story-map" class="map"></div></div>
    </div>
  </section>` : ""}

  ${p.links?.length ? `<div class="links"><h4>Sources & links</h4>${p.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)} ↗</a>`).join("")}</div>` : ""}
  ${pager()}`;

// previous / next project, in the same order as the Projects page
function pager() {
  const i = projects.findIndex((x) => x.slug === p.slug);
  const prev = projects[i - 1], next = projects[i + 1];
  const link = (q, cls, label) => q ? `<a class="${cls}" href="project.html?p=${encodeURIComponent(q.slug)}"><small>${label}</small>${esc(q.title)}</a>` : "";
  return `<nav class="pager">${link(prev, "prev", "← Previous")}${link(next, "next", "Next →")}</nav>`;
}

// A map for this page, spotlighting this project. `cooperative` means scrolling the
// page over the map scrolls the page; zooming needs Ctrl/⌘ + scroll (or two fingers).
async function projectMap(el) {
  const view = createMapView(el, { mode: "3d", cooperative: true });
  await view.ready;
  view.setData(data);
  const pad = window.matchMedia("(max-width: 820px)").matches ? 20 : 50; // phones: less margin, bigger project
  view.setPadding({ top: pad, right: pad, bottom: pad, left: pad });
  view.setSelected(p.slug);
  view.on("select", (s) => { if (s !== p.slug) location.href = `project.html?p=${encodeURIComponent(s)}`; });
  return view;
}

// ---------------------------------------------------------------- embedded map
const view = await projectMap($("#map"));
view.focus(p.slug, { duration: 2200 });
view.on("flight", (on) => $("#fly-hint").classList.toggle("show", on));
view.on("mode", (mode) => document.querySelectorAll("#embed .mode-toggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode)));
document.querySelectorAll("#embed .mode-toggle button").forEach((b) => b.addEventListener("click", () => { view.setMode(b.dataset.mode); view.focus(p.slug); }));
$("#fly")?.addEventListener("click", () => {
  $("#embed").scrollIntoView({ behavior: "smooth", block: "center" });
  view.flyRoute(p.slug).then(() => view.focus(p.slug));
});

// ---------------------------------------------------------------- scroll story
if (story) {
  let storyView = null, current = -1, pending = -1;
  const goTo = (i) => {
    pending = i;
    if (!storyView || i === current) return;
    current = i;
    document.querySelectorAll(".chapter").forEach((el) => el.classList.toggle("active", +el.dataset.index === i));
    if (i < 0) storyView.focus(p.slug);
    else storyView.flyToCamera(p.chapters[i].camera);
  };

  // Only build the story map when the reader gets near it (saves work on page load).
  new IntersectionObserver(async (entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    storyView = await projectMap($("#story-map"));
    storyView.focus(p.slug, { duration: 0 });
    goTo(pending);
  }, { rootMargin: "100% 0px" }).observe($("#story"));

  // A chapter becomes active when it crosses the middle of the screen;
  // scrolling back above the story returns to the overview.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) goTo(e.target.classList.contains("story-head") ? -1 : +e.target.dataset.index);
    }
  }, {
    // Desktop: a chapter activates at the middle of the screen. Phones: lower down,
    // below the pinned map, so the active card isn't hidden behind it.
    rootMargin: window.matchMedia("(max-width: 820px)").matches ? "-62% 0px -22% 0px" : "-45% 0px -45% 0px",
  });
  io.observe($(".story-head"));
  document.querySelectorAll(".chapter").forEach((el) => io.observe(el));
}
