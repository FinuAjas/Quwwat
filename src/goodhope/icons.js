/** Line icons of the controls (24 x 24). */
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  outside: icon('<path d="M5 21V5l8-2v18M13 9h6v12M3 21h18M8 8h2M8 12h2M8 16h2M16 13h.01M16 17h.01"/>'),
  walk: icon('<circle cx="13" cy="4.2" r="1.7"/><path d="M12.4 8.2 9 10.4V14M12.4 8.2l2.2 3.2 3 1.2M12.4 8.2 11.6 14l3 3 .8 4.4M11.6 14l-1.4 3.6L7.4 21"/>'),
  inside: icon('<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>'),
  full: icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  reset: icon('<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.6h-4.6"/>'),
  label: icon('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>'),
  door: icon('<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14.5 12h.01"/>'),
  arrow: icon('<path d="M5 12h13M13 6.5 18.5 12 13 17.5"/>'),
  floor: icon('<path d="M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>'),
};
