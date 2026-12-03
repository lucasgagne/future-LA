// Small line icons for project cards. Pick one per project with `icon = "bike"` in its
// file; otherwise the icon is chosen from the project's category.
const PATHS = {
  bike: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3 7.5M13.5 5.5H16l-1 3.5"/>',
  train: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14M8.5 20.5 10 16M15.5 20.5 14 16"/><circle cx="9" cy="13" r=".6"/><circle cx="15" cy="13" r=".6"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="m10 20.5 2.2-5.5-2.7-2.8.9-4.7 3.6 2.6 2.8 1M9.5 12.2 7 15"/>',
  building: '<path d="M4 21V5l8-2v18M12 9l8 2v10M3 21h18M7.5 8h1M7.5 11.5h1M7.5 15h1M15.5 13.5h1M15.5 17h1"/>',
  tree: '<path d="M12 21v-5M12 3 6.5 11H9l-3.5 5h13L15 11h2.5z"/>',
  water: '<path d="M3 9c2 0 2-1.5 4.5-1.5S9.5 9 12 9s2-1.5 4.5-1.5S18.5 9 21 9M3 14c2 0 2-1.5 4.5-1.5S9.5 14 12 14s2-1.5 4.5-1.5S18.5 14 21 14M3 19c2 0 2-1.5 4.5-1.5S9.5 19 12 19s2-1.5 4.5-1.5S18.5 19 21 19"/>',
  plane: '<path d="M10.5 13.5 4 12l-1 1.5 6 3 1.5 4.5H12l.5-4.5 4-4 3-5a1.5 1.5 0 0 0-2-2l-5 3-4 4"/>',
  idea: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
};

const BY_CATEGORY = [
  [/bike|cycl|mobility|e-?bike/i, "bike"],
  [/transit|rail|metro|subway|train/i, "train"],
  [/active|walk|pedestrian|path|trail/i, "walk"],
  [/hous|real estate|develop|tower|building/i, "building"],
  [/park|green|open space|landscape/i, "tree"],
  [/river|water|coast|beach/i, "water"],
  [/airport|aviation/i, "plane"],
];

export function iconFor(project) {
  if (project.icon && PATHS[project.icon]) return project.icon;
  const hit = BY_CATEGORY.find(([re]) => re.test(project.category || ""));
  return hit ? hit[1] : project.status === "idea" ? "idea" : "pin";
}

export function iconSvg(name, size = 24) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.pin}</svg>`;
}

export const ICON_NAMES = Object.keys(PATHS);
