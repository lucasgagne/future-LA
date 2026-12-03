// Project page: a 3D map focused on one project + the write-up.
// If the project has [[chapters]], the page becomes a scroll story: the map stays
// fixed beside the text and flies to each chapter as you scroll to it.
import { loadData, esc, applySiteInfo, hasRoute } from "./data.js";
import { createMapView } from "./map/map-view.js";

const $ = (sel) => document.querySelector(sel);
const slug = new URLSearchParams(location.search).get("p");
const { site, projects, shapes, structures } = await loadData();
applySiteInfo(site);

const p = projects.find((x) => x.slug === slug);
if (!p) {
  $("#article").innerHTML = `<h1>Project not found</h1><p><a href="index.html">← Back to the map</a></p>`;
  throw new Error("No project " + slug);
}
document.title = `${p.title} · ${site.title}`;
const route = hasRoute(p, shapes);
const story = p.chapters?.length > 0;
document.body.classList.toggle("has-story", story);

// ---------------------------------------------------------------- article
$("#article").innerHTML = `
  <div id="intro">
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
    ${route ? `<div class="actions" style="margin-bottom:12px"><button class="btn ${p.status === "idea" ? "accent" : "primary"}" id="fly">▶ Fly the route in 3D</button></div>` : ""}
    ${story ? `<p class="scroll-cue">Scroll to take the tour ↓</p>` : ""}
  </div>
  ${story ? `<section class="story">${p.chapters.map((c, i) => `
    <div class="chapter" data-index="${i}">
      <div class="chapter-card">
        <span class="num">${String(i + 1).padStart(2, "0")} / ${String(p.chapters.length).padStart(2, "0")}</span>
        <h3>${esc(c.title)}</h3>
        <div class="prose">${marked.parse(c.text_md || "")}</div>
      </div>
    </div>`).join("")}</section>` : ""}
  ${p.image ? `<p><img src="${esc(p.image)}" alt="" style="width:100%;border-radius:14px"></p>` : ""}
  <div class="prose">${marked.parse(p.body_md)}</div>
  ${p.links?.length ? `<div class="links"><h4>Sources & links</h4>${p.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || l.url)} ↗</a>`).join("")}</div>` : ""}
  ${pager()}`;

// previous / next project, in the same order as the Projects page
function pager() {
  const i = projects.findIndex((x) => x.slug === p.slug);
  const prev = projects[i - 1], next = projects[i + 1];
  const link = (q, cls, label) => q ? `<a class="${cls}" href="project.html?p=${encodeURIComponent(q.slug)}"><small>${label}</small>${esc(q.title)}</a>` : "";
  return `<nav class="pager">${link(prev, "prev", "← Previous")}${link(next, "next", "Next →")}</nav>`;
}

// ---------------------------------------------------------------- map
const view = createMapView($("#map"), { mode: "3d" });
await view.ready;
view.setData({ projects, shapes, structures });
view.setPadding({ top: 60, right: 60, bottom: 60, left: 60 });
view.setSelected(p.slug);
view.focus(p.slug, { duration: 2600 });
view.on("select", (s) => { if (s !== p.slug) location.href = `project.html?p=${encodeURIComponent(s)}`; });
view.on("flight", (on) => $("#fly-hint").classList.toggle("show", on));
view.on("mode", (mode) => document.querySelectorAll(".mode-toggle button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode)));
document.querySelectorAll(".mode-toggle button").forEach((b) => b.addEventListener("click", () => { view.setMode(b.dataset.mode); view.focus(p.slug); }));
$("#fly")?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
  view.flyRoute(p.slug).then(() => view.focus(p.slug));
});

// ---------------------------------------------------------------- scroll story
if (story) {
  let current = -1; // -1 = overview (intro)
  const goTo = (i) => {
    if (i === current) return;
    current = i;
    document.querySelectorAll(".chapter").forEach((el) => el.classList.toggle("active", +el.dataset.index === i));
    if (i < 0) view.focus(p.slug);
    else view.flyToCamera(p.chapters[i].camera);
  };
  // A chapter becomes active when it crosses the middle of the screen.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      goTo(e.target.id === "intro" ? -1 : +e.target.dataset.index);
    }
  }, { rootMargin: "-45% 0px -45% 0px" });
  io.observe($("#intro"));
  document.querySelectorAll(".chapter").forEach((el) => io.observe(el));
}
