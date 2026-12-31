import { DEPTH, FLATS, LOBBY, SIDES, WIDTH, roomAt } from './plan.js';

/** The small plans: the plot while walking around the building, and the site's floor plan while inside. Both show where the visitor stands and looks. */
const wedge = (r, fov) => { const k = Math.tan((fov / 2) * (Math.PI / 180)) * r; return `M0 0L${-k} ${-r}A${r * 1.15} ${r * 1.15} 0 0 1 ${k} ${-r}z`; };
const place = (el, x, y, yaw) => el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((-yaw * 180) / Math.PI).toFixed(1)})`);

/** The plot from above, in metres: x along the front, y towards the road. */
export function plotPlan() {
  const box = document.createElement('div'); box.className = 'plan';
  box.innerHTML = `<svg viewBox="-15 -27.5 53 47" role="img" aria-label="Plan of the plot with your position"><rect x="-15" y="-27.5" width="53" height="47" fill="#20331f"/><rect x="-15" y="10.3" width="53" height="7" fill="#4a4d4c"/><path d="M-15 13.8H38" stroke="#fff" stroke-width=".22" stroke-dasharray="2.4 2.4"/><rect x="-15" y="8.5" width="53" height="1.7" fill="#a9a69c"/>
    <rect x="-12.8" y="-26" width="48.8" height="34.3" fill="#3d6334" stroke="#cfd8dd" stroke-width=".45"/><path d="M-12.5 1.8H29.3V-26H35.7V8.3H29.6V6.2H11.8V8.3H5.6V6.2H-12.5z" fill="#b5a99a"/><path d="M0-1.6H3.24V0H6.55V-.75H22.13V0H25.58V-1.6H29V-7.2H28V-8.7H29V-14.3H25.58V-15.9H22.13V-15.15H6.55V-15.9H3.24V-14.3H0V-8.7H1V-7.2H0z" fill="#f4efe4"/><path d="M12-1.2H16.4V-14.7H12z" fill="#d9a72f"/><path d="M22.13 0H25.58V-5.4H22.13z" fill="#b5342a"/>
    <g class="plan__you"><path d="${wedge(13, 58)}"/><circle r="1.35" stroke-width=".4"/></g></svg>`;
  const you = box.querySelector('.plan__you'); return { el: box, set: (at, yaw) => place(you, at.x, at.z, yaw) };
}

// The drawing is not quite to scale: positions of the walls in the model (metres) and in the picture (1800 x 1014).
const X = { L: [[0, 32], [0.15, 40], [3.24, 220], [3.39, 229], [4.86, 321], [6.55, 412], [6.7, 420], [9.05, 583], [9.2, 591], [12.02, 771], [12.17, 779]], R: [[0, 1768], [0.15, 1760], [3.42, 1580], [3.57, 1571], [5.04, 1479], [6.865, 1388], [7.015, 1380], [9.64, 1217], [9.79, 1208], [12.61, 1028], [12.76, 1020]] };
const FRONT = [[0, 975], [1.62, 878], [1.82, 868], [2.65, 796], [2.87, 787], [3.34, 776], [3.49, 767], [5.49, 645], [5.64, 636], [6.16, 608], [6.31, 599], [7.95, 488]], BACK = [[0, 24], [1.62, 118], [1.82, 127], [2.65, 180], [2.87, 189], [3.34, 225], [3.49, 233], [5.49, 342], [5.64, 350], [6.16, 368], [6.31, 376], [7.95, 488]];
const HALL_X = [[12.17, 779], [16.24, 1020]], HALL_Y = [[1.62, 886], [5.75, 631], [7.95, 488], [10.15, 368], [13.44, 182]];
function through(table, v) { let i = 1; while (i < table.length - 1 && v > table[i][0]) i++; const [a, A] = table[i - 1], [b, B] = table[i]; return A + ((v - a) / (b - a)) * (B - A); }
const BOXES = ['14 478 780 520', '1006 478 780 520', '14 6 780 500', '1006 6 780 500', '590 340 620 413'], HALL = [[5.2, '590 560 620 413'], [10.4, BOXES[4]], [99, '640 12 620 413']]; // the lobby is longer than the picture: entrance, lift, back stairs
const PICTURE = './public/assets/images/good-hope/floor-plan-1200.webp';

/** The floor plan, showing the part of one flat (or of the lift lobby). */
export function flatPlan() {
  const box = document.createElement('div'); box.className = 'plan'; box.innerHTML = `<svg viewBox="${BOXES[0]}" role="img" aria-label="Plan of the flat with your position"><rect width="1800" height="1014" fill="#f7f5ee"/><image width="1800" height="1014"/><g class="plan__you plan__you--red"><path d="${wedge(165, 70)}"/><circle r="19" stroke-width="6"/></g></svg>`;
  const svg = box.firstChild, you = box.querySelector('.plan__you'), image = box.querySelector('image');
  return {
    el: box,
    show(flat) { if (!image.hasAttribute('href')) image.setAttribute('href', PICTURE); svg.setAttribute('viewBox', BOXES[flat]); }, // the picture is fetched when it is needed
    set(at, yaw) {
      const flat = roomAt(at.x, at.z)?.[0] ?? 0, y = -at.z; if (flat === LOBBY) { const part = HALL.find(([to]) => y < to)[1]; if (svg.getAttribute('viewBox') !== part) svg.setAttribute('viewBox', part); return place(you, through(HALL_X, at.x), through(HALL_Y, y), yaw); }
      const { side, back } = FLATS[flat]; place(you, through(X[side], side === 'R' ? WIDTH - at.x : at.x), through(back ? BACK : FRONT, back ? DEPTH - y : y), yaw);
    },
  };
}

/** Doors one can go through, per side: [to, text, u, v, height, icon]. */
const HOLES = Object.fromEntries(Object.entries(SIDES).map(([side, { b, c, door }]) => [side, { sitout: [(door[0] + door[1]) / 2, 2.95, 1.3], kitchen: [c - 2.9, 5.6, 1.5], bedroom: [b + 0.08, 4.97, 1.5], bedroom2: [b + 0.6, 3.42, 1.5], lobby: [c + 0.05, 7.4, 1.5] }]));
const NAMES = { living: 'Living & Dining', kitchen: 'Kitchen', bedroom: 'Bedroom', bedroom2: 'Bedroom 2', sitout: 'Sit-out', lobby: 'Lift Lobby' };
export function exits(flat, room) {
  if (flat === LOBBY) return FLATS.map((f, i) => ({ flat: i, room: 'living', text: f.name, at: [i % 2 ? 16.16 : 12.25, i < 2 ? 7.4 : 8.5, 1.5], icon: 'door' }));
  const { side } = FLATS[flat], h = HOLES[side], out = side === 'L' ? 'living' : 'kitchen', to = (name, hole = name) => ({ flat: name === 'lobby' ? LOBBY : flat, room: name, text: NAMES[name], at: h[hole], icon: name === 'lobby' ? 'door' : 'arrow' });
  const list = { living: ['kitchen', 'bedroom', 'bedroom2', 'lobby'].map((n) => to(n)), kitchen: [to('living', 'kitchen')], bedroom: [to('living', 'bedroom')], bath: [to('bedroom')], bedroom2: [to('living', 'bedroom2')], sitout: [to(out, 'sitout')] }[room] ?? [];
  if (room === out && flat !== 3) list.push(to('sitout')); return list;
}
