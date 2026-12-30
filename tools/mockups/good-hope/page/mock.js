// Builds one page mockup from the rendered pictures and the site's own styles.
const q = new URLSearchParams(location.search), ROOT = '../../../../', PIC = n => `${q.get('pictures')}/${n}.jpg`, LOGO = `${ROOT}public/assets/logos/`;
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  outside: icon('<path d="M5 21V5l8-2v18M13 9h6v12M3 21h18M8 8h2M8 12h2M8 16h2M16 13h.01M16 17h.01"/>'),
  walk: icon('<circle cx="13" cy="4.2" r="1.7"/><path d="M12.4 8.2 9 10.4V14M12.4 8.2l2.2 3.2 3 1.2M12.4 8.2 11.6 14l3 3 .8 4.4M11.6 14l-1.4 3.6L7.4 21"/>'),
  inside: icon('<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>'),
  full: icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), reset: icon('<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.6h-4.6"/>'), label: icon('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>'),
  door: icon('<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14.5 12h.01"/>'), arrow: icon('<path d="M5 12h13M13 6.5 18.5 12 13 17.5"/>'), floor: icon('<path d="M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>'),
};

// where a point of the model lands in the picture, in % of its width and height
function project(shot, [x, y, z], w, h) {
  const c = CAMERAS[shot], sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), unit = a => a.map(v => v / Math.hypot(...a));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = unit(sub(c.target, c.pos)), r = unit(cross(f, [0, 0, 1])), u = cross(r, f), d = sub([x, y, z], c.pos), k = c.lens / 36 / dot(d, f);
  return [(dot(d, r) * k + .5 - c.shift[0]) * 100, (.5 - (dot(d, u) * k - c.shift[1]) * w / h) * 100];
}

const nav = () => `<header class="nav"><a class="nav__brand"><img src="${LOGO}quwwat_group_logo_white.webp" class="nav__logo nav__logo--group" /><span class="nav__divider"></span><img src="${LOGO}good_hope_logo_white_small.svg" class="nav__logo nav__logo--project" /></a>
  <nav class="nav__links"><a class="is-active">Project</a><a>About Us</a><a>Location</a><a>Contact Us</a></nav><a class="btn btn--sand nav__cta">Enquire Now</a><button class="nav__toggle"><span></span><span></span><span></span></button></header>`;
const tabs = on => `<div class="views">${[['outside', 'Outside'], ['walk', 'Walk around'], ['inside', 'Inside']].map(([k, t]) => `<button class="views__tab ${k === on ? 'is-active' : ''}">${ICON[k]}${t}</button>`).join('')}</div>`;
const dock = (on, list = [], active = 0) => `<div class="dock">${tabs(on)}${list.length ? `<div class="shots__track">${list.map(([t, img], i) => `<button class="shot ${i === active ? 'is-active' : ''}" style="background-image:url('${PIC(img)}')"><span>${t}</span></button>`).join('')}</div>` : ''}</div>`;
const controls = () => `<div class="map-controls"><button class="ctl">${ICON.full}</button><button class="ctl">${ICON.reset}</button><div class="ctl-group"><button class="ctl">+</button><button class="ctl">−</button></div><button class="ctl">${ICON.label}</button></div>`;
const copy = () => `<div class="hero__copy"><h1 class="hero__title"><img src="${LOGO}good_hope_logo_white.svg" class="hero__logo" /></h1><p class="hero__lead">Two-bedroom flats on High School Road, Koduvally</p></div>`;
const pin = (shot, p, text, w, h, go) => { const [x, y] = project(shot, p, w, h); return `<div class="pin ${go ? 'pin--go' : ''}" style="left:${x}%;top:${y}%"><span class="pin__label">${go ? ICON[go] : ''}${text}</span><span class="pin__stem"></span><span class="pin__dot"></span></div>`; };
const step = (shot, p, size, w, h) => { const [x, y] = project(shot, p, w, h); return `<div class="step" style="left:${x}%;top:${y}%;--w:${size}px"></div>`; };
const frame = (img, html, cls = '') => `<section class="mock ${cls}" style="background-image:url('${PIC(img)}')"><div class="hero__vignette"></div>${html}</section>`;

const OUTSIDE = [['Front', 'outside'], ['Main Gate', 'gate'], ['Right Side', 'right'], ['Back', 'back'], ['Left Side', 'left'], ['From Above', 'above']];
const ROOMS = [['Living & Dining', 'living'], ['Kitchen', 'kitchen'], ['Bedroom', 'bedroom'], ['Sit-out', 'sitout'], ['Lift Lobby', 'lobby']];

// the plot, drawn in metres: y grows into the plot
const plot = (x, y, turn, fov = 62) => `<svg viewBox="-15 -27.5 53 47" style="background:#20331f"><rect x="-15" y="10.3" width="53" height="7" fill="#4a4d4c"/><path d="M-15 13.8H38" stroke="#fff" stroke-width=".22" stroke-dasharray="2.4 2.4"/><rect x="-15" y="8.5" width="53" height="1.7" fill="#a9a69c"/>
  <rect x="-12.8" y="-26" width="48.8" height="34.3" fill="#3d6334" stroke="#cfd8dd" stroke-width=".45"/><path d="M-12.5 1.8H29.3V-26H35.7V8.3H29.6V6.2H11.8V8.3H5.6V6.2H-12.5z" fill="#b5a99a"/><path d="M0-1.6H3.24V0H6.55V-.75H22.13V0H25.58V-1.6H29V-7.2H28V-8.7H29V-14.3H25.58V-15.9H22.13V-15.15H6.55V-15.9H3.24V-14.3H0V-8.7H1V-7.2H0z" fill="#f4efe4"/><path d="M12-1.2H16.4V-14.7H12z" fill="#d9a72f"/><path d="M22.13 0H25.58V-5.4H22.13z" fill="#b5342a"/>
  <g transform="translate(${x} ${-y}) rotate(${turn})"><path d="M0 0 L${-13 * Math.tan(fov / 2 * Math.PI / 180)} -13 A 15 15 0 0 1 ${13 * Math.tan(fov / 2 * Math.PI / 180)} -13z" fill="#e8c9a5" opacity=".55"/><circle r="1.35" fill="#e8c9a5" stroke="#1f1a14" stroke-width=".4"/></g></svg>`;
// the site's floor plan with a marker; the drawing is not quite to scale, so x and y have their own factor
const plan = (x, y, turn, box, fov = 70) => { const X = 6 + 63.6 * x, Y = 975.5 - 59.9 * y, k = Math.tan(fov / 2 * Math.PI / 180) * 165; return `<svg viewBox="${box}"><image href="${ROOT}public/assets/images/good-hope/floor-plan.webp" width="1800" height="1014"/><g transform="translate(${X} ${Y}) rotate(${turn})"><path d="M0 0L${-k} -165A190 190 0 0 1 ${k} -165z" fill="#e2463a" opacity=".32"/><circle r="19" fill="#e2463a" stroke="#fff" stroke-width="6"/></g></svg>`; };
const pick = (floor, flat) => `<div class="stack"><div><span>Floor</span><div class="seg">${['G', 1, 2, 3, 4].map(n => `<button class="${n === floor ? 'is-active' : ''}">${n}</button>`).join('')}</div></div><div><span>Flat</span><div class="seg">${['A', 'B', 'C', 'D'].map(n => `<button class="${n === flat ? 'is-active' : ''}">${n}</button>`).join('')}</div></div></div>`;

const bearing = c => { const [dx, dy] = [c.target[0] - c.pos[0], c.target[1] - c.pos[1]]; return Math.atan2(dx, dy) * 180 / Math.PI; };
const F2 = 6.7;
const SCREENS = {
  outside: (w, h) => frame('outside', nav() + copy() + controls() + dock('outside', OUTSIDE)
    + pin('outside', [15.2, 1.5, 2.1], 'Go inside', w, h, 'door') + pin('outside', [32.1, -8.4, 2.75], 'Side gate', w, h)),
  walk: (w, h) => { const c = CAMERAS.walk; return frame('walk', nav() + controls() + dock('walk')
    + `<div class="panel-glass minimap"><h2>You are here</h2>${plot(c.pos[0], c.pos[1], bearing(c))}</div>`
    + `<div class="panel-glass keys"><div class="keys__pad"><i>W</i><i>A</i><i>S</i><i>D</i></div><p><b>Walk</b> with the arrow keys or W A S D<br><b>Look round</b> by dragging<br><b>Jump</b> by choosing a circle on the ground</p></div>`
    + step('walk', [7.84, -3.51, .03], 132, w, h) + step('walk', [11.85, -2.04, .03], 74, w, h) + step('walk', [18.2, -3.35, .03], 44, w, h) + pin('walk', [15.2, 1.6, 2.3], 'Go inside', w, h, 'door'), 'is-plain'); },
  floor: (w, h) => frame('cutaway', nav() + controls() + dock('inside')
    + `<div class="panel-glass" style="left:var(--gutter);bottom:34px;width:300px"><h2 style="font:400 25px/1.1 var(--font-display)">Look inside</h2><p style="margin:0 0 14px;font-size:14px;line-height:1.45;color:var(--ink-soft)">The building opens at the floor you choose. Choose a flat to step in.</p>${pick(2, 'A')}</div>`
    + [['A', [6.9, 4.2], 1], ['B', [22.4, 4.4]], ['C', [6.9, 12.2]], ['D', [21.9, 12.4]]].map(([n, p, on]) => { const [x, y] = project('cutaway', [...p, F2 + 1.85], w, h); return `<div class="flat ${on ? 'is-active' : ''}" style="left:${x}%;top:${y}%"><b>Flat ${n}</b><span>2 bedrooms</span></div>`; }).join('')
    + pin('cutaway', [14.0, 8.2, F2 + 1.0], 'Lift lobby', w, h), 'is-plain'),
  inside: (w, h) => { const c = CAMERAS.living; return frame('living', nav() + controls() + dock('inside', ROOMS)
    + `<div class="panel-glass minimap" style="width:262px"><h2>Flat A, second floor</h2>${plan(c.pos[0], c.pos[1], bearing(c), '-6 486 794 500')}<div style="height:12px"></div>${pick(2, 'A')}</div>`
    + step('living', [5.61, 3.95, F2], 88, w, h) + pin('living', [7.5, 2.95, F2 + 1.25], 'Sit-out', w, h, 'arrow'), 'is-plain'); },
};

const PHONES = {
  outside: () => frame('phone-outside', nav() + copy() + dock('outside', OUTSIDE), 'phone'),
  walk: () => frame('phone-walk', nav() + dock('walk') + `<div class="stick" style="left:26px;bottom:124px"></div><div class="panel-glass" style="right:14px;bottom:116px;width:142px;padding:9px">${plot(CAMERAS['phone-walk'].pos[0], CAMERAS['phone-walk'].pos[1], bearing(CAMERAS['phone-walk']), 40)}</div>` + pin('phone-walk', [15.2, 1.6, 2.3], 'Go inside', 390, 844, 'door'), 'phone'),
  inside: () => frame('phone-living', nav() + `<div class="panel-glass" style="left:12px;right:12px;bottom:194px;padding:11px 12px"><h2 style="margin-bottom:9px">Flat A, second floor</h2><div class="seg">${['A', 'B', 'C', 'D'].map((n, i) => `<button class="${i ? '' : 'is-active'}">${n}</button>`).join('')}</div></div>` + dock('inside', ROOMS), 'phone'),
};
SCREENS.phones = () => `<section style="height:100vh;display:grid;grid-template-columns:repeat(3,390px);justify-content:center;align-content:center;gap:86px;background:radial-gradient(circle at 50% 35%,#35543a,#131d14)">${['outside', 'walk', 'inside'].map((k, i) => `<figure style="margin:0"><iframe src="index.html?pictures=${encodeURIComponent(q.get('pictures'))}&phone=${k}" style="display:block;width:390px;height:844px;border:0;border-radius:46px;box-shadow:0 0 0 9px #0c100d,0 0 0 11px #3b463c,0 40px 90px rgba(0,0,0,.55)"></iframe><figcaption style="margin-top:30px;text-align:center;font:400 26px var(--font-display)">${['Outside', 'Walk around', 'Inside'][i]}</figcaption></figure>`).join('')}</section>`;

// who moves where, drawn over the picture from above
SCREENS.routes = (w, h) => {
  const at = (x, y) => project('top', [x, y, 0], w, h).map((v, i) => v / 100 * (i ? h : w)), path = pts => pts.map((p, i) => (i ? 'L' : 'M') + at(...p).map(v => v.toFixed(1)).join(' ')).join('');
  const curve = pts => { const q = pts.map(p => at(...p)); let d = `M${q[0]}`; for (let i = 0; i < q.length - 1; i++) { const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], e = q[Math.min(q.length - 1, i + 2)]; d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c}`; } return d; };
  const CAR = '#ffd166', FOLK = '#ff8fa3', YOU = '#8fe3ff', BIRD = '#ffffff';
  const line = (d, c, o = '', w = 4.5) => `<path d="${d}" fill="none" stroke="rgba(8,14,9,.5)" stroke-width="${w + 4.5}" stroke-linecap="round" stroke-linejoin="round" ${o.replace(/marker-\w+="[^"]*"/g, '')}/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${o}/>`;
  const mk = (id, c, k = 4.6) => `<marker id="${id}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="${k}" markerHeight="${k}" orient="auto-start-reverse"><path d="M0 .8 9 5 0 9.2z" fill="${c}"/></marker>`;
  const dash = 'stroke-dasharray="1 15"';
  return `<section class="mock" style="background-image:url('${PIC('top')}')"><svg width="${w}" height="${h}" style="position:absolute;inset:0"><defs>${mk('car', CAR)}${mk('folk', FOLK, 3)}${mk('you', YOU)}${mk('bird', BIRD)}</defs>
    ${line(path([[-28, -12.05], [38, -12.05]]), CAR, 'marker-end="url(#car)"')}${line(path([[42, -15.55], [-27, -15.55]]), CAR, 'marker-end="url(#car)"')}
    ${line(curve([[-1, -12.05], [5.6, -11.9], [8.6, -8.9], [10.6, -5.3], [15, -3.6], [25.4, -3.4]]), CAR, 'marker-end="url(#car)"')}
    ${line(path([[-27, -9.25], [37.6, -9.25]]), FOLK, dash + ' marker-end="url(#folk)" marker-start="url(#folk)"', 7)}${line(curve([[10.6, -9.25], [11, -7], [13, -4.6], [14.3, -2]]), FOLK, dash + ' marker-end="url(#folk)"', 7)}
    ${line(curve([[7.2, -10.2], [7.0, -7.2], [2, -4.6], [-4.4, -3.5], [-6.2, 1.5], [-6.0, 9], [-5.2, 16.6], [2, 18.6], [14.5, 18.8], [27, 18.6], [32.2, 16.2], [32.6, 8], [32.4, 0], [30, -4.9], [22, -5.3], [15.5, -2.3]]), YOU, 'marker-end="url(#you)"')}
    ${line(curve([[-11.5, 15.4], [-3, 12.5], [8, 9.5], [20, 4.6], [31, 11.5], [38, 12]]), BIRD, 'stroke-dasharray="14 12" marker-end="url(#bird)"')}</svg>
    <div class="panel-glass" style="left:28px;top:28px;width:318px;padding:20px 20px 12px;background:rgba(14,22,16,.84)"><h2 style="font:400 27px/1.12 var(--font-display);margin-bottom:16px">What moves, and where you can walk</h2>${[[CAR, 'Cars', 'both lanes of the road, and in through the main gate'], [FOLK, 'People', 'on the footpath, to the entrance, and on the balconies', 1], [YOU, 'You', 'walk all the way round the building, then in at the door'], [BIRD, 'Birds', 'egrets crossing, and a kite circling above']].map(([c, t, d, o]) => `<p style="display:grid;grid-template-columns:28px 1fr;gap:12px;margin:0 0 11px;font-size:15px;line-height:1.35"><svg width="28" height="20"><path d="M4 10H26" stroke="${c}" stroke-width="${o ? 7 : 4.5}" stroke-linecap="round" ${o === 1 ? 'stroke-dasharray="1 10"' : c === BIRD ? 'stroke-width="4.5" stroke-dasharray="8 9"' : ''}/></svg><span><b style="font-weight:600">${t}</b>: ${d}</span></p>`).join('')}</div></section>`;
};

document.body.innerHTML = q.has('phone') ? PHONES[q.get('phone')]() : SCREENS[q.get('screen') || 'outside'](innerWidth, innerHeight);
