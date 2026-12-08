// Projects page: a browsable gallery of project cards. Each card opens the project page.
import { loadData, esc, applySiteInfo } from "./data.js";
import { iconFor, iconSvg } from "./icons.js";

const $ = (sel) => document.querySelector(sel);
const { site, projects } = await loadData();
applySiteInfo(site);
document.title = `Projects · ${site.title}`;

const STATUS_ORDER = ["idea", "construction", "planned"]; // add "built" back here if you ever need it
const active = new Set(STATUS_ORDER);
let query = "";

function renderChips() {
  $("#chips").innerHTML = STATUS_ORDER.map((s) => {
    const n = projects.filter((p) => p.status === s).length;
    if (!n) return "";
    return `<button class="chip ${active.has(s) ? "" : "off"}" data-status="${s}">
      <span class="dot ${s}"></span>${esc(site.statuses[s])} <span class="count">${n}</span></button>`;
  }).join("");
  document.querySelectorAll(".chip").forEach((chip) => chip.addEventListener("click", () => {
    const s = chip.dataset.status;
    active.has(s) ? active.delete(s) : active.add(s);
    if (!active.size) STATUS_ORDER.forEach((x) => active.add(x));
    renderChips();
    renderGallery();
  }));
}

function matches(p) {
  if (!active.has(p.status)) return false;
  if (!query) return true;
  return [p.title, p.summary, p.category, p.status_label].join(" ").toLowerCase().includes(query);
}

function renderGallery() {
  const list = projects.filter(matches);
  $("#empty").hidden = list.length > 0;
  $("#gallery").innerHTML = list.map((p) => {
    const meta = [p.category, p.year, p.length_km ? `${(p.length_km * 0.621).toFixed(1)} mi` : ""].filter(Boolean);
    return `
    <a class="tile ${p.status}" href="project.html?p=${encodeURIComponent(p.slug)}">
      <div class="tile-top">
        <span class="tile-icon">${iconSvg(iconFor(p), 26)}</span>
        <span class="badge"><span class="dot ${p.status}"></span>${esc(p.status_label)}</span>
      </div>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.summary)}</p>
      <div class="tile-foot">
        <span>${meta.map(esc).join(" · ")}</span>
        <span class="go">View project →</span>
      </div>
    </a>`;
  }).join("");
}

$("#search").addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); renderGallery(); });
renderChips();
renderGallery();
