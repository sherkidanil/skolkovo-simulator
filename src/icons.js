const icons = {
  search: '<circle cx="11" cy="11" r="6.7"/><path d="m16 16 4.5 4.5"/>',
  pin: '<path d="M20 10c0 5.5-8 11-8 11s-8-5.5-8-11a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  walk: '<circle cx="14" cy="4" r="2"/><path d="m7 21 3-5m5 5-3-7 1-5 3 4h4M5 13l3-3 5-1"/>',
  school: '<path d="m2 9 10-5 10 5-10 5-10-5Zm4 3v5c4 3 8 3 12 0v-5m4-3v6"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9m0-9L4 7.5"/>',
  diamond: '<path d="m12 3 8 6-8 12L4 9l8-6ZM4 9h16M12 3l3 6-3 12L9 9l3-6Z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  tree: '<path d="M12 3 6 11h3l-4 6h14l-4-6h3l-6-8Zm0 14v4"/>',
  train: '<rect x="5" y="3" width="14" height="15" rx="4"/><path d="M5 10h14M8 18l-2 3m10-3 2 3M9 14h.01m6 0h.01"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  chevron: '<path d="m10 6 6 6-6 6"/>',
  sliders: '<path d="M4 7h4m4 0h8M4 17h8m4 0h4M8 4v6m8 4v6"/>',
  mute: '<path d="M3 10v4h4l5 4V6l-5 4H3Zm13 0 5 5m0-5-5 5"/>',
  sound: '<path d="M3 10v4h4l5 4V6l-5 4H3Zm13-.5a4 4 0 0 1 0 5m2.5-7a7 7 0 0 1 0 9"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  minus: '<path d="M5 12h14"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.pin}</svg>`;
}
