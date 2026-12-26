// Catalyst Pod — parametric product models.
// One source of truth: the live viewer, the configurator and the Blender stills
// (tools/render) are all built from these functions. Units are metres.
// Dimensions other than ISO container envelopes are concept geometry, not specifications.

let T; // THREE namespace, injected so Node tooling and the browser share this file

/* ---------- geometry helpers ---------- */
function chamferBox(w, h, d, c = 0.012) {
  const H = [w / 2, h / 2, d / 2];
  c = Math.min(c, H[0] * 0.45, H[1] * 0.45, H[2] * 0.45);
  const pos = [], nor = [];
  const V = (s, a) => ({ p: [0, 1, 2].map(i => s[i] * (i === a ? H[i] : H[i] - c)), n: [0, 1, 2].map(i => (i === a ? s[i] : 0)) });
  const tri = (a, b, d2) => {
    const u = b.p.map((v, i) => v - a.p[i]), v = d2.p.map((x, i) => x - a.p[i]);
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = a.n.map((q, i) => q + b.n[i] + d2.n[i]);
    const t = x[0] * m[0] + x[1] * m[1] + x[2] * m[2] < 0 ? [a, d2, b] : [a, b, d2];
    for (const q of t) { pos.push(...q.p); nor.push(...q.n); }
  };
  const quad = (a, b, e, f) => { tri(a, b, e); tri(a, e, f); };
  const S = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, e = (a + 2) % 3;
    const mk = (sa, sb, se, face) => { const s = []; s[a] = sa; s[b] = sb; s[e] = se; return V(s, face); };
    for (const sa of S) {
      quad(mk(sa, -1, -1, a), mk(sa, 1, -1, a), mk(sa, 1, 1, a), mk(sa, -1, 1, a));
      for (const sb of S) quad(mk(sa, sb, -1, a), mk(sa, sb, 1, a), mk(sa, sb, 1, b), mk(sa, sb, -1, b));
    }
  }
  for (const x of S) for (const y of S) for (const z of S) tri(V([x, y, z], 0), V([x, y, z], 1), V([x, y, z], 2));
  return raw(pos, nor);
}
function raw(pos, nor) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  return g;
}
// Trapezoidal corrugated sheet. Runs along X, rises along Y, faces +Z.
function corrugated(len, height, depth = 0.036, pitch = 0.278) {
  const n = Math.max(1, Math.round(len / pitch)), p = len / n, pts = [];
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + i * p;
    pts.push([x, 0], [x + p * 0.26, 0], [x + p * 0.5, -depth], [x + p * 0.76, -depth]);
  }
  pts.push([len / 2, 0]);
  const pos = [];
  const side = (z, f) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[i + 1], a = [x1, 0, z1 + z], b = [x2, 0, z2 + z], c = [x2, height, z2 + z], d = [x1, height, z1 + z];
      const o = f ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
      o.forEach(v => pos.push(...v));
    }
  };
  side(0, true); side(-0.004, false);
  return raw(pos);
}
function strip(g) { // non-indexed, position + normal only
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g;
}

/* ---------- part builder ---------- */
class Part {
  constructor(name, system, explode, label) { Object.assign(this, { name, system, explode, label, bins: {}, off: [0, 0, 0] }); }
  at(x, y, z) { this.off = [x, y, z]; return this; }
  add(mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    g = strip(g);
    const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz));
    m.setPosition(x + this.off[0], y + this.off[1], z + this.off[2]);
    g.applyMatrix4(m);
    (this.bins[mat] ||= []).push(g);
    return this;
  }
  // Each box is smaller than the last by a hair: two faces in exactly one plane would shadow each other in the renderer.
  box(mat, w, h, d, x, y, z, rx, ry, rz, c) { const e = Math.min(w, h, d) > 0.02 ? (this.n = ((this.n || 0) + 1) % 13) * 1e-4 : 0; return this.add(mat, chamferBox(w - e, h - e, d - e, c), x, y, z, rx, ry, rz); }
  cyl(mat, r, len, x, y, z, axis = 'y', seg = 24, r2 = r, open = false) {
    const g = new T.CylinderGeometry(r2, r, len, seg, 1, open);
    if (axis === 'x') g.rotateZ(-Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(mat, g, x, y, z);
  }
  ring(mat, R, r, x, y, z, axis = 'x', seg = 64, tube = 10) {
    const g = new T.TorusGeometry(R, r, tube, seg);
    if (axis === 'x') g.rotateY(Math.PI / 2); if (axis === 'y') g.rotateX(Math.PI / 2);
    return this.add(mat, g, x, y, z);
  }
  // machined flange: rectangular section revolved about X
  flange(mat, r0, r1, w, x, y, z, seg = 72) {
    const c = 0.012, p = [[r0, -w / 2], [r1 - c, -w / 2], [r1, -w / 2 + c], [r1, w / 2 - c], [r1 - c, w / 2], [r0, w / 2]].map(v => new T.Vector2(...v));
    const g = new T.LatheGeometry(p, seg); g.rotateZ(-Math.PI / 2);
    return this.add(mat, g, x, y, z);
  }
  pipe(mat, pts, r = 0.04, seg = 10, tension = 0) {
    const v = pts.map(p => new T.Vector3(...p));
    const path = new T.CurvePath();
    if (tension) return this.add(mat, new T.TubeGeometry(new T.CatmullRomCurve3(v, false, 'catmullrom', tension), 90, r, seg));
    const bend = r * 2.6; let prev = v[0];
    for (let i = 1; i < v.length; i++) {
      if (i < v.length - 1) {
        const a = v[i].clone().sub(prev), b = v[i + 1].clone().sub(v[i]);
        const k = Math.min(bend, a.length() / 2, b.length() / 2);
        const p1 = v[i].clone().addScaledVector(a.normalize(), -k), p2 = v[i].clone().addScaledVector(b.normalize(), k);
        path.add(new T.LineCurve3(prev, p1)); path.add(new T.QuadraticBezierCurve3(p1, v[i], p2)); prev = p2;
      } else path.add(new T.LineCurve3(prev, v[i]));
    }
    return this.add(mat, new T.TubeGeometry(path, v.length * 12, r, seg));
  }
  text(mat, str, size, x, y, z, ry = 0, font = LETTERS) {
    let cx = 0; const s = size / font.cap;
    for (const ch of str) {
      const g = font.g[ch]; if (!g) { cx += font.space * s; continue; }
      for (const sh of g.s) {
        const shape = new T.Shape(sh.o.map(p => new T.Vector2(p[0] * s + cx, p[1] * s)));
        shape.holes = sh.h.map(h => new T.Path(h.map(p => new T.Vector2(p[0] * s + cx, p[1] * s))));
        const geo = new T.ShapeGeometry(shape); geo.rotateY(ry);
        this.add(mat, geo, x, y, z);
      }
      cx += g.w * s;
    }
    return this;
  }
  mark(mat, s, x, y, z, ry = 0) { // brand mark: open frame with a docked pod
    const u = s / 10, P = a => a.map(p => new T.Vector2(p[0] * u, p[1] * u));
    const a = new T.Shape(P([[0, 0], [10, 0], [10, 3], [7.8, 3], [7.8, 2.2], [2.2, 2.2], [2.2, 7.8], [7.8, 7.8], [7.8, 7], [10, 7], [10, 10], [0, 10]]));
    const b = new T.Shape(P([[4, 4], [10, 4], [10, 6], [4, 6]]));
    for (const [sh, m] of [[a, mat], [b, 'orange']]) { const g = new T.ShapeGeometry(sh); g.rotateY(ry); this.add(m, g, x, y, z); }
    return this;
  }
  build(mats) {
    const grp = new T.Group(); grp.name = this.name;
    grp.userData = { system: this.system, explode: this.explode || [0, 0, 0], label: this.label || '' };
    const bb = new T.Box3();
    for (const [mat, gs] of Object.entries(this.bins)) {
      let n = 0; gs.forEach(g => (n += g.attributes.position.array.length));
      const p = new Float32Array(n), q = new Float32Array(n); let o = 0;
      gs.forEach(g => { p.set(g.attributes.position.array, o); q.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; g.dispose(); });
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(q, 3));
      const m = new T.Mesh(g, mats[mat]); m.name = mat;
      m.castShadow = !/glass|fluid|led|beam/.test(mat); m.receiveShadow = !/glass|fluid|led|beam/.test(mat);
      g.computeBoundingBox(); bb.union(g.boundingBox); grp.add(m);
    }
    if (!bb.isEmpty()) grp.userData.center = bb.getCenter(new T.Vector3()).toArray();
    return grp;
  }
}
let LETTERS = { cap: 700, space: 260, g: {} };
export const setLetters = l => { LETTERS = l; };

function assemble(parts, mats, meta) {
  const g = new T.Group(); parts.forEach(p => g.add(p.build(mats))); g.userData = meta; return g;
}

/* ---------- materials ---------- */
export function makeMaterials(THREE) {
  T = THREE;
  const S = (color, roughness, metalness, x = {}) => new T.MeshPhysicalMaterial({ color, roughness, metalness, ...x });
  return {
    graphite: S(0x3f4448, 0.5, 0.2, { clearcoat: 0.25, clearcoatRoughness: 0.5 }),
    graphite2: S(0x25282b, 0.6, 0.2),
    titanium: S(0xa4a7a8, 0.36, 0.95),
    steel: S(0xc3c5c4, 0.28, 1),
    white: S(0xe9e5dc, 0.45, 0.05, { clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    orange: S(0xff5512, 0.45, 0.05),
    dark: S(0x131516, 0.7, 0.1),
    rubber: S(0x101112, 0.85, 0),
    copper: S(0xb8734a, 0.32, 1),
    pcb: S(0x16211d, 0.55, 0.1),
    coil: S(0x8d9294, 0.5, 0.85),
    solar: S(0x0c1322, 0.34, 0.2, { clearcoat: 0.35, clearcoatRoughness: 0.25 }),
    foil: S(0xcdb58c, 0.3, 0.95),
    concrete: S(0x9b978f, 0.92, 0),
    glass: S(0xdfe8ea, 0.05, 0, { transparent: true, opacity: 0.16, depthWrite: false }),
    fluid: S(0xffd9a6, 0.05, 0, { transparent: true, opacity: 0.3, depthWrite: false }),
    led: new T.MeshStandardMaterial({ color: 0xfff1dc, emissive: 0xffe6c4, emissiveIntensity: 2.2 }),
    ledO: new T.MeshStandardMaterial({ color: 0xff5512, emissive: 0xff5512, emissiveIntensity: 1.6 }),
  };
}

/* ---------- shared equipment ---------- */
function tank(p, x, y, z, w = 1.14, cards = 11) { // immersion tank, front faces +Z
  const h = 0.98, d = 0.84;
  p.at(x, y, z);
  p.box('titanium', w, 0.1, d, 0, 0.13, 0); p.box('titanium', w, h - 0.1, 0.05, 0, h / 2 + 0.1, -d / 2 + 0.025);
  for (const s of [-1, 1]) { p.box('titanium', 0.05, h - 0.1, d, s * (w / 2 - 0.025), h / 2 + 0.1, 0); p.box('dark', 0.08, 0.09, d * 0.9, s * (w / 2 - 0.12), 0.045, 0); }
  p.box('titanium', w, 0.36, 0.05, 0, 0.32, d / 2 - 0.025); p.box('titanium', w, 0.07, 0.05, 0, h + 0.015, d / 2 - 0.025);
  p.box('glass', w - 0.1, 0.46, 0.02, 0, 0.74, d / 2 - 0.02, 0, 0, 0, 0.002);
  p.box('fluid', w - 0.11, 0.72, d - 0.11, 0, 0.55, 0, 0, 0, 0, 0.002);
  p.box('led', w - 0.16, 0.015, 0.02, 0, 0.205, d / 2 - 0.08);
  p.box('led', w - 0.16, 0.012, 0.02, 0, 0.99, -d / 2 + 0.07);
  for (let i = 0; i < cards; i++) {
    const cx = -w / 2 + 0.13 + (i * (w - 0.26)) / (cards - 1);
    p.box('pcb', 0.012, 0.6, d - 0.2, cx, 0.54, 0, 0, 0, 0, 0.002);
    p.box('steel', 0.034, 0.17, 0.17, cx + 0.022, 0.62, 0.17); p.box('steel', 0.034, 0.17, 0.17, cx + 0.022, 0.62, -0.08);
    p.box('copper', 0.02, 0.06, 0.5, cx + 0.016, 0.4, 0.02); p.box('graphite2', 0.045, 0.03, d - 0.16, cx, 0.86, 0);
    p.box(i % 4 === 1 ? 'ledO' : 'led', 0.012, 0.012, 0.012, cx, 0.88, d / 2 - 0.12, 0, 0, 0, 0.001);
  }
  // open lid
  p.box('graphite', w, 0.03, d * 0.9, 0, h + 0.425, -d / 2 - 0.055, -Math.PI / 2 - 0.12, 0, 0); p.cyl('steel', 0.018, w * 0.8, 0, h + 0.05, -d / 2 + 0.03, 'x', 10);
  p.box('dark', 0.2, 0.09, 0.02, w / 2 - 0.2, 0.33, d / 2 + 0.006); p.box('ledO', 0.05, 0.012, 0.01, w / 2 - 0.24, 0.33, d / 2 + 0.018);
  p.at(0, 0, 0);
}
function rack(p, x, y, z, kind = 'storage', h = 2.06) {
  const w = 0.6, d = 0.95; p.at(x, y, z);
  for (const s of [-1, 1]) p.box('graphite', 0.035, h, d, s * (w / 2 - 0.018), h / 2, 0);
  p.box('graphite', w, 0.05, d, 0, h - 0.025, 0); p.box('graphite', w, 0.08, d, 0, 0.04, 0); p.box('graphite2', w - 0.07, h - 0.12, 0.03, 0, h / 2, -d / 2 + 0.03);
  const n = kind === 'storage' ? 11 : 15, u = (h - 0.2) / n;
  for (let i = 0; i < n; i++) {
    const uy = 0.11 + u * (i + 0.5);
    p.box('dark', w - 0.09, u - 0.014, d - 0.1, 0, uy, -0.01);
    if (kind === 'storage') { for (let k = 0; k < 8; k++) p.box(i % 5 === 4 ? 'graphite' : 'titanium', 0.052, u - 0.045, 0.02, -0.217 + k * 0.062, uy, d / 2 - 0.05); }
    else { p.box('graphite', w - 0.13, u - 0.04, 0.015, 0, uy, d / 2 - 0.055); for (let k = 0; k < 6; k++) p.box('dark', 0.05, 0.02, 0.01, -0.14 + k * 0.065, uy, d / 2 - 0.045); }
    p.box(i % 6 === 2 ? 'ledO' : 'led', 0.012, 0.012, 0.012, w / 2 - 0.065, uy, d / 2 - 0.035, 0, 0, 0, 0.001);
  }
  p.at(0, 0, 0);
}
function cabinet(p, x, y, z, w, h, d, mat = 'graphite', o = {}) {
  p.at(x, y, z); p.box(mat, w, h, d, 0, h / 2 + 0.06, 0); p.box('dark', w - 0.04, 0.06, d - 0.04, 0, 0.03, 0);
  const n = o.doors || 1, dw = w / n;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + dw * (i + 0.5);
    p.box(mat, dw - 0.03, h - 0.08, 0.025, cx, h / 2 + 0.06, d / 2 + 0.012);
    p.box('steel', 0.018, 0.2, 0.03, cx + dw / 2 - 0.07, h * 0.52, d / 2 + 0.04);
    if (o.vent) for (let k = 0; k < 7; k++) p.box('dark', dw - 0.18, 0.018, 0.01, cx, 0.24 + k * 0.042, d / 2 + 0.028);
    if (o.screen) { p.box('dark', dw * 0.5, 0.16, 0.012, cx, h * 0.8, d / 2 + 0.03); p.box('led', dw * 0.36, 0.012, 0.008, cx, h * 0.82, d / 2 + 0.038); p.box('ledO', dw * 0.16, 0.012, 0.008, cx - dw * 0.1, h * 0.785, d / 2 + 0.038); }
  }
  p.at(0, 0, 0);
}
function fan(p, x, y, z, r = 0.42) {
  p.cyl('graphite2', r + 0.05, 0.16, x, y + 0.08, z, 'y', 36, r + 0.03, true); p.ring('graphite', r + 0.035, 0.022, x, y + 0.165, z, 'y', 40, 8);
  p.cyl('dark', r + 0.03, 0.02, x, y + 0.005, z, 'y', 36); p.cyl('steel', 0.09, 0.1, x, y + 0.08, z, 'y', 20);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; p.box('titanium', r - 0.07, 0.012, 0.15, x + Math.cos(a) * (r / 2 + 0.03), y + 0.08, z - Math.sin(a) * (r / 2 + 0.03), 0.42, a, 0, 0.004); }
  for (const q of [0.33, 0.62, 0.88]) p.ring('steel', r * q, 0.005, x, y + 0.17, z, 'y', 40, 5);
  for (let i = 0; i < 4; i++) p.box('steel', (r + 0.03) * 2, 0.008, 0.012, x, y + 0.17 + i * 0.0006, z, 0, (i * Math.PI) / 4, 0, 0.002);
}
function dryCooler(p, x, y, z, len = 2.4, wid = 1.9) { // horizontal coil, fans on top
  p.at(x, y, z); const h = 0.92;
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.box('graphite', 0.08, h, 0.08, a * (len / 2 - 0.04), h / 2, b * (wid / 2 - 0.04));
  for (const b of [-1, 1]) { p.box('graphite', len, 0.08, 0.08, 0, h, b * (wid / 2 - 0.04)); p.box('graphite', len, 0.06, 0.08, 0, 0.12, b * (wid / 2 - 0.04)); }
  for (const a of [-1, 1]) { p.box('graphite', 0.08, 0.08, wid, a * (len / 2 - 0.04), h, 0); p.box('graphite2', 0.03, h - 0.24, wid - 0.18, a * (len / 2 - 0.05), h / 2 + 0.06, 0); }
  p.box('graphite2', len - 0.1, 0.03, wid - 0.1, 0, h - 0.01, 0);
  const n = Math.round((len - 0.18) / 0.032);
  for (const b of [-1, 1]) {
    p.box('dark', len - 0.18, h - 0.24, 0.05, 0, h / 2 + 0.05, b * (wid / 2 - 0.1));
    for (let i = 0; i <= n; i++) p.box('coil', 0.007, h - 0.24, 0.05, -(len - 0.18) / 2 + (i * (len - 0.18)) / n, h / 2 + 0.05, b * (wid / 2 - 0.065), 0, 0, 0, 0.001);
  }
  const fx = Math.max(1, Math.floor(len / 1.02)), fz = Math.max(1, Math.floor(wid / 0.92));
  for (let i = 0; i < fx; i++) for (let k = 0; k < fz; k++) fan(p, (i - (fx - 1) / 2) * (len / fx), h, (k - (fz - 1) / 2) * (wid / fz), 0.38);
  p.at(0, 0, 0);
}
function dish(p, x, y, z, r, tilt = 0.9, yaw = 0.5) {
  const pts = []; for (let i = 0; i <= 12; i++) { const q = (i / 12) * r; pts.push(new T.Vector2(q, (q * q) / (r * 2.2))); }
  for (let i = 12; i >= 0; i--) { const q = (i / 12) * r; pts.push(new T.Vector2(q, (q * q) / (r * 2.2) - 0.012)); }
  const mk = g => { g.rotateX(tilt); g.rotateY(yaw); return g; };
  p.add('white', mk(new T.LatheGeometry(pts, 40)), x, y, z);
  const feed = new T.CylinderGeometry(r * 0.09, r * 0.06, r * 0.18, 14); feed.translate(0, r * 0.6, 0); p.add('graphite', mk(feed), x, y, z);
  for (let i = 0; i < 3; i++) { const g = new T.CylinderGeometry(0.008, 0.008, r * 0.83, 6); g.rotateZ(0.95); g.translate(r * 0.35, r * 0.456, 0); g.rotateY((i * Math.PI * 2) / 3); p.add('steel', mk(g), x, y, z); }
}

/* ---------- CATALYST EARTH ---------- */
export const ISO = { 20: { L: 6.058, W: 2.438, H: 2.896 }, 40: { L: 12.192, W: 2.438, H: 2.896 } };
export function earthPod(o = {}) {
  o = { size: 20, cooling: 'immersion', focus: 'gpu', redundancy: false, comms: ['fiber', 'satellite'], index: 1, doorOpen: false, ...o };
  const { L, W, H } = ISO[o.size], y0 = 0.32, parts = [];
  const P = (...a) => { const p = new Part(...a); parts.push(p); return p; };
  const zF = W / 2, bandH = 0.62, wallTop = y0 + H - 0.16, wallBot = y0 + 0.17;

  /* structure */
  const fr = P('frame', 'structure', [0, 0, 0], 'ISO corner frame');
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    fr.box('graphite2', 0.16, H - 0.24, 0.16, a * (L / 2 - 0.08), y0 + H / 2, b * (W / 2 - 0.08));
    for (const y of [y0 + 0.06, y0 + H - 0.06]) { fr.box('orange', 0.18, 0.12, 0.165, a * (L / 2 - 0.089), y, b * (W / 2 - 0.08)); fr.cyl('dark', 0.032, 0.02, a * (L / 2 - 0.089), y, b * (W / 2 - 0.006), 'z', 16); fr.cyl('dark', 0.032, 0.02, a * (L / 2 - 0.006), y, b * (W / 2 - 0.08), 'x', 16); }
  }
  for (const b of [-1, 1]) { fr.box('graphite2', L - 0.34, 0.15, 0.09, 0, y0 + 0.085, b * (W / 2 - 0.05)); fr.box('graphite2', L - 0.34, 0.16, 0.07, 0, y0 + H - 0.09, b * (W / 2 - 0.04)); }
  for (const a of [-1, 1]) { fr.box('graphite2', 0.1, 0.18, W - 0.3, a * (L / 2 - 0.06), y0 + H - 0.1, 0); fr.box('graphite2', 0.1, 0.14, W - 0.3, a * (L / 2 - 0.06), y0 + 0.08, 0); }
  const nx = Math.round(L / 0.5); for (let i = 1; i < nx; i++) fr.box('graphite2', 0.05, 0.11, W - 0.16, -L / 2 + (i * L) / nx, y0 + 0.075, 0);
  fr.box('titanium', L - 0.2, 0.03, W - 0.16, 0, y0 + 0.155, 0);
  const piers = o.size === 40 ? [-1, -0.34, 0.34, 1] : [-1, 0, 1];
  for (const a of piers) for (const b of [-1, 1]) { fr.box('concrete', 0.5, y0 - 0.03, 0.42, a * (L / 2 - 0.3), (y0 - 0.03) / 2, b * (W / 2 - 0.2)); fr.box('steel', 0.34, 0.03, 0.3, a * (L / 2 - 0.3), y0 - 0.015, b * (W / 2 - 0.2)); }

  /* shell: front wall with door */
  const doorX = L / 2 - 0.98, dw = 0.94, dh = 2.16, xl = -L / 2 + 0.16, xr = L / 2 - 0.16;
  const wall = (p, x1, x2, s) => { // corrugated skirt + smooth signature band
    const w = x2 - x1, cx = (x1 + x2) / 2, g = corrugated(w, wallTop - wallBot - bandH); if (s < 0) g.rotateY(Math.PI);
    p.add('graphite', g, cx, wallBot, s * (zF - 0.015)); p.box('graphite', w, bandH, 0.03, cx, wallTop - bandH / 2, s * (zF - 0.03), 0, 0, 0, 0.006);
    p.box('graphite2', w, 0.03, 0.05, cx, wallTop - bandH, s * (zF - 0.035));
  };
  const f = P('front wall', 'shell', [-0.6, 0, 5.0], 'Insulated side wall');
  wall(f, xl, doorX - dw / 2 - 0.05, 1); wall(f, doorX + dw / 2 + 0.05, xr, 1);
  f.box('graphite', dw + 0.1, wallTop - wallBot - dh, 0.03, doorX, wallBot + dh + (wallTop - wallBot - dh) / 2, zF - 0.03);
  for (const s of [-1, 1]) f.box('graphite2', 0.06, dh + 0.06, 0.07, doorX + s * (dw / 2 + 0.03), wallBot + dh / 2 + 0.03, zF - 0.025);
  f.mark('white', 0.3, xl + 0.18, wallTop - bandH / 2 - 0.15, zF - 0.012); f.text('white', 'CATALYST POD', 0.2, xl + 0.62, wallTop - bandH / 2 - 0.1, zF - 0.012);
  const dr = P('door', 'shell', [0.5, 0, 5.4], 'Personnel door');
  { const a = o.doorOpen ? -1.75 : 0, hx = doorX + dw / 2, q = (mat, w, h, d, x, y, z, c) => { const g = chamferBox(w, h, d, c); g.translate(x - dw / 2, 0, z); g.rotateY(-a); dr.add(mat, g, hx, y, zF - 0.035); };
    const dy = wallBot + dh / 2; q('graphite', dw - 0.02, dh, 0.05, 0, dy, 0); q('graphite2', dw - 0.2, 0.7, 0.02, 0, dy - 0.55, 0.03); q('dark', 0.36, 0.56, 0.02, 0, dy + 0.5, 0.024); q('led', 0.3, 0.5, 0.008, 0, dy + 0.5, 0.034, 0.001);
    q('steel', 0.03, 0.42, 0.05, -dw / 2 + 0.11, dy - 0.02, 0.055); q('orange', dw - 0.02, 0.035, 0.006, 0, dy + 0.13, 0.028, 0.001); }
  dr.box('titanium', 1.1, 0.04, 0.34, doorX, y0 * 0.62, zF + 0.2); dr.box('titanium', 1.1, 0.04, 0.34, doorX, y0 * 0.28, zF + 0.5);
  for (const s of [-1, 1]) dr.box('graphite2', 0.04, 0.2, 0.62, doorX + s * 0.53, 0.11, zF + 0.34);
  dr.box('graphite2', 0.44, 0.05, 0.12, doorX, wallBot + dh + 0.12, zF + 0.03); dr.box('led', 0.38, 0.012, 0.07, doorX, wallBot + dh + 0.09, zF + 0.04);

  const bk = P('back wall', 'shell', [0, 0, -2.6], 'Insulated side wall'); wall(bk, xl, xr, -1);
  bk.box('white', L - 0.36, wallTop - wallBot, 0.02, 0, (wallTop + wallBot) / 2, -zF + 0.09, 0, 0, 0, 0.002);
  const rf = P('roof', 'shell', [0, 2.3, 0], 'Weathering roof');
  { const g = corrugated(L - 0.3, W - 0.18, 0.022, 0.21); g.rotateX(-Math.PI / 2); rf.add('graphite', g, 0, y0 + H - 0.03, zF - 0.09); }
  rf.box('white', L - 0.34, 0.03, W - 0.2, 0, y0 + H - 0.115, 0, 0, 0, 0, 0.002);

  const eA = P('service end', 'shell', [-2.2, 0, 0], 'Service connection panel');
  { const g = corrugated(W - 0.32, H - 0.3); g.rotateY(-Math.PI / 2); eA.add('graphite', g, -L / 2 + 0.03, y0 + 0.15, 0); }
  const eB = P('door end', 'shell', [2.2, 0, 0], 'Equipment doors');
  for (const s of [-1, 1]) {
    eB.box('graphite', 0.05, H - 0.32, (W - 0.36) / 2, L / 2 - 0.05, y0 + H / 2, (s * (W - 0.34)) / 4);
    for (const q of [0.3, 0.72]) { eB.cyl('steel', 0.017, H - 0.3, L / 2 + 0.005, y0 + H / 2, s * q * 0.98, 'y', 10); for (const y of [0.35, 1.45, 2.55]) eB.box('titanium', 0.05, 0.05, 0.09, L / 2 - 0.005, y0 + y, s * q * 0.98); }
    eB.box('titanium', 0.03, 0.03, 0.4, L / 2 + 0.02, y0 + 1.15, s * 0.42);
  }

  /* interior layout: 0.62 m slots */
  const slots = o.size === 40 ? 19 : 9, sw = (L - 0.44) / slots, sx = i => -L / 2 + 0.22 + sw * i, fy = y0 + 0.17, zi = -0.46;
  const nPow = o.size === 40 ? 2 : 1; let i = 0;
  const pw = P('power', 'power', [-1.0, 0, 1.5], 'Switchgear and distribution');
  for (let k = 0; k < nPow; k++, i++) cabinet(pw, sx(i) + sw / 2, fy, zi, sw - 0.03, 2.0, 0.8, 'graphite', { screen: 1, vent: 1 });
  const cd = P('coolant', 'cooling', [-0.5, 0, 1.9], 'Coolant distribution unit');
  cabinet(cd, sx(i) + sw / 2, fy, zi, sw - 0.03, 1.6, 0.8, 'titanium', { screen: 1 }); const cdx = sx(i) + sw / 2; i++;
  let left = slots - i, tanks = 0;
  if (o.cooling !== 'air') tanks = o.focus === 'storage' ? Math.floor(left / 4) : o.focus === 'balanced' ? Math.round(left / 3.2) : Math.floor((left - 1) / 2);
  const cp = P('compute', 'compute', [0, 0, 2.0], tanks ? 'Immersion compute tanks' : 'GPU racks');
  const cl = P('cooling loop', 'cooling', [0, 1.1, 0], 'Primary coolant loop');
  const yp = fy + 2.18; const tx = [];
  for (let k = 0; k < tanks; k++, i += 2) { tank(cp, sx(i) + sw, fy, zi + 0.02, sw * 2 - 0.08); tx.push(sx(i) + sw); }
  left = slots - i; const st = P('storage', 'storage', [0.5, 0, 1.5], 'Storage and network racks');
  const gpuR = tanks ? 0 : o.focus === 'storage' ? 2 : o.focus === 'balanced' ? Math.floor(left / 2) : left - 1;
  for (let k = 0; k < left; k++, i++) k < gpuR ? (rack(cp, sx(i) + sw / 2, fy, zi, 'gpu'), tx.push(sx(i) + sw / 2)) : rack(st, sx(i) + sw / 2, fy, zi, 'storage');
  const xEnd = (tx.at(-1) ?? 0) + 0.3, zr = zi - 0.6;
  for (const [k, z] of [['copper', -0.68], ['steel', -0.82]]) { // overhead headers; tanks are fed from behind, so their lids can close
    cl.pipe(k, [[cdx, fy + 1.6, z], [cdx, yp, z], [xEnd, yp, z]], 0.045, 12);
    for (const x of tx) { const q = k === 'copper' ? 0.12 : -0.12; cl.pipe(k, tanks ? [[x + q, yp, z], [x + q, fy + 1.9, z], [x + q, fy + 1.9, zr], [x + q, fy + 0.4, zr], [x + q, fy + 0.4, zi - 0.4]] : [[x + q, yp, z], [x + q, fy + 2.0, z]], 0.026, 8); cl.cyl('graphite2', 0.045, 0.07, x + q, yp - 0.18, z, 'y', 14); }
    cl.pipe(k, [[cdx, yp, z], [-L / 2 + 0.1, yp, z], [-L / 2 - 0.12, yp, z], [-L / 2 - 0.12, y0 + H + 0.22, z], [-L / 2 + 0.82, y0 + H + 0.22, z]], 0.045, 12);
  }
  const bs = P('busway', 'power', [0, 1.7, 0.6], 'Overhead busway');
  bs.box('orange', L - 0.7, 0.07, 0.1, 0.1, fy + 2.36, -0.42); for (const x of tx) { bs.box('graphite2', 0.16, 0.14, 0.14, x + 0.28, fy + 2.28, -0.42); tanks ? bs.pipe('rubber', [[x + 0.28, fy + 2.24, -0.42], [x + 0.28, fy + 2.02, -0.42], [x + 0.28, fy + 2.02, zr], [x + 0.28, fy + 0.6, zr], [x + 0.28, fy + 0.6, zi - 0.4]], 0.014, 8) : bs.cyl('rubber', 0.014, 0.2, x + 0.28, fy + 2.12, -0.42, 'y', 8); }
  const tr = P('cable tray', 'comms', [0, 1.5, 1.2], 'Fiber and network tray');
  for (const s of [-1, 1]) tr.box('steel', L - 0.6, 0.06, 0.012, 0, fy + 2.36, 0.02 + s * 0.13); for (let x = -L / 2 + 0.5; x < L / 2 - 0.4; x += 0.3) tr.box('steel', 0.02, 0.012, 0.26, x, fy + 2.335, 0.02);
  for (let k = 0; k < 4; k++) tr.cyl(k === 2 ? 'orange' : 'rubber', 0.014, L - 0.7, 0, fy + 2.355, -0.06 + k * 0.045, 'x', 8);
  const op = P('monitoring', 'ops', [0, 1.9, 2.2], 'Sensors, lighting and fire detection');
  for (const z of [0.55]) op.box('led', L - 1, 0.02, 0.06, 0, fy + 2.5, z);
  for (let k = 0; k < (o.size === 40 ? 4 : 2); k++) { const x = -L / 2 + 1.2 + (k * (L - 2.4)) / Math.max(1, (o.size === 40 ? 3 : 1)); op.cyl('white', 0.06, 0.05, x, fy + 2.5, 0.85, 'y', 18); op.cyl('ledO', 0.008, 0.012, x, fy + 2.47, 0.85, 'y', 8); }

  /* external service connections */
  const sv = P('service connections', 'power', [-3, 0, 0], 'Site power entry');
  sv.box('titanium', 0.22, 0.9, 0.62, -L / 2 - 0.1, y0 + 0.9, 0.55); for (let k = 0; k < 3; k++) sv.cyl('orange', 0.055, 0.14, -L / 2 - 0.27, y0 + 0.72, 0.38 + k * 0.17, 'x', 18);
  for (let k = 0; k < 3; k++) sv.pipe('rubber', [[-L / 2 - 0.3, y0 + 0.72, 0.38 + k * 0.17], [-L / 2 - 0.5 - k * 0.04, y0 + 0.72, 0.38 + k * 0.17], [-L / 2 - 0.5 - k * 0.04, 0.02, 0.38 + k * 0.17]], 0.032, 10);
  const fb = P('fiber entry', 'comms', [-3, 0.6, 0], 'Fiber entry');
  if (o.comms.includes('fiber')) { fb.box('white', 0.14, 0.42, 0.36, -L / 2 - 0.06, y0 + 0.95, -0.35); fb.pipe('orange', [[-L / 2 - 0.1, y0 + 0.75, -0.35], [-L / 2 - 0.1, 0.03, -0.35], [-L / 2 - 0.6, 0.03, -0.35]], 0.018, 8); }

  /* roof equipment */
  const yr = y0 + H, ck = P('dry cooling', 'cooling', [0, 3.6, 0], 'Roof dry coolers');
  const nC = (o.size === 40 ? 3 : 1) + (+o.redundancy || 0), cl0 = 2.5, x0 = -L / 2 + 0.75;
  if (o.cooling !== 'air' || true) for (let k = 0; k < nC; k++) { const len = o.size === 40 ? (o.redundancy > 1 ? 2.0 : 2.5) : o.redundancy > 1 ? 1.25 : o.redundancy ? 1.9 : 3.2; dryCooler(ck, x0 + len / 2 + k * (len + 0.12), yr - 0.02, 0, len, 1.95); }
  const cm = P('communications', 'comms', [1.4, 3.0, 0], 'Mast and satellite terminal'), mx = L / 2 - 0.42;
  if (o.comms.includes('satellite')) { cm.box('graphite2', 0.4, 0.1, 0.4, mx - 0.35, yr + 0.05, 0.62); cm.cyl('steel', 0.03, 0.3, mx - 0.35, yr + 0.24, 0.62, 'y', 12); cm.box('white', 0.58, 0.04, 0.42, mx - 0.35, yr + 0.42, 0.62, 0.45, 0.4, 0); }
  if (o.comms.includes('cellular') || o.comms.includes('satellite')) {
    cm.cyl('steel', 0.045, 1.3, mx, yr + 0.65, -0.75, 'y', 16); cm.cyl('steel', 0.03, 1.2, mx, yr + 1.85, -0.75, 'y', 14); cm.cyl('dark', 0.01, 0.6, mx, yr + 2.7, -0.75, 'y', 8);
    if (o.comms.includes('cellular')) for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3; cm.box('white', 0.13, 0.62, 0.07, mx + Math.sin(a) * 0.15, yr + 1.95, -0.75 + Math.cos(a) * 0.15, 0, a, 0); for (const s of [-1, 1]) cm.box('steel', 0.035, 0.035, 0.12, mx + Math.sin(a) * 0.07, yr + 1.95 + s * 0.2, -0.75 + Math.cos(a) * 0.07, 0, a, 0); }
    cm.box('white', 0.12, 0.1, 0.2, mx, yr + 1.2, -0.63); cm.cyl('dark', 0.035, 0.02, mx, yr + 1.2, -0.52, 'z', 16); cm.cyl('ledO', 0.02, 0.05, mx, yr + 2.48, -0.75, 'y', 10);
  }
  return parts;
}
function batteryCabinet(x, z, k = 0) {
  const p = new Part('battery ' + k, 'power', [-2.6, 0, 1], 'Battery energy storage');
  p.box('concrete', 2.6, 0.16, 1.5, x, 0.08, z); cabinet(p, x, 0.16, z, 2.3, 2.1, 1.15, 'white', { doors: 3, vent: 1 });
  p.at(0, 0, 0); p.box('orange', 2.3, 0.05, 0.012, x, 2.06, z + 0.605); p.box('graphite2', 2.34, 0.08, 1.2, x, 2.36, z);
  return p;
}
function solarTable(x, z, k = 0, cols = 6) {
  const p = new Part('solar ' + k, 'power', [0, 0, 2], 'Solar array'), t = -0.42, w = cols * 1.05;
  p.at(x, 0, z);
  for (const s of [-1, 0, 1]) { p.cyl('steel', 0.05, 1.25, s * (w / 2 - 0.5), 0.62, 0, 'y', 12); p.box('steel', 0.06, 0.06, 3, s * (w / 2 - 0.5), 1.24, 0, -t); }
  for (let c = 0; c < cols; c++) for (const r of [-1, 1]) {
    const px = -w / 2 + 0.525 + c * 1.05, dz = r * 0.86, y = 1.31 - Math.sin(-t) * dz, z1 = Math.cos(t) * dz;
    p.box('titanium', 1.02, 0.035, 1.68, px, y, z1, -t); p.box('solar', 0.98, 0.012, 1.64, px, y + 0.019, z1 + 0.004, -t, 0, 0, 0.002);
    for (let g = 1; g < 6; g++) p.box('titanium', 0.004, 0.003, 1.64, px - 0.49 + g * 0.163, y + 0.026, z1 + 0.006, -t, 0, 0, 0.0005);
    for (let g = 1; g < 10; g++) p.box('titanium', 0.98, 0.003, 0.004, px, y + 0.026 + Math.sin(-t) * -(-0.82 + g * 0.164), z1 + 0.006 + Math.cos(t) * (-0.82 + g * 0.164), -t, 0, 0, 0.0005);
  }
  p.at(0, 0, 0); return p;
}
export function buildEarth(THREE, mats, o = {}) {
  T = THREE; o = { count: 1, battery: false, renewables: false, ...o };
  const { L, W } = ISO[o.size || 20], pitch = W + 1.5, n = Math.min(8, Math.max(1, o.count));
  const root = new T.Group(), rows = n > 4 ? 2 : 1, per = Math.ceil(n / rows);
  const first = assemble(earthPod(o), mats, {}), HIDDEN = /^(compute|storage|power|coolant|cooling loop|cable tray|monitoring|busway)$/;
  for (let i = 0; i < n; i++) {
    const g = i ? first.clone() : first; // later modules share geometry; sealed ones skip their interior
    if (i && o.lite) g.children.filter(c => HIDDEN.test(c.name)).forEach(c => g.remove(c));
    const c = i % per, r = Math.floor(i / per);
    g.position.set((r - (rows - 1) / 2) * (L + 2.6), 0, -(c * pitch)); g.name = 'module'; g.userData.primary = i === 0; root.add(g);
  }
  const ext = new T.Group(); ext.name = 'site'; const D = (per - 1) * pitch, xL = -((rows - 1) / 2) * (L + 2.6) - L / 2;
  if (n > 1) { // shared service trench
    const p = new Part('site distribution', 'power', [-3, 0, 0], 'Shared power and fiber trench');
    p.box('concrete', 0.9, 0.05, D + 3, xL - 1.0, 0.025, -D / 2); for (let z = 1.2; z > -D - 1.2; z -= 0.6) p.box('titanium', 0.8, 0.02, 0.56, xL - 1.0, 0.055, z); ext.add(p.build(mats));
  }
  const nb = o.battery ? Math.min(3, Math.ceil(n / 2)) : 0; for (let i = 0; i < nb; i++) ext.add(batteryCabinet(xL - 3.2, -i * 2.1 + 0.2, i).build(mats));
  if (o.renewables) for (let i = 0; i < Math.min(4, 1 + n); i++) ext.add(solarTable(i % 2 ? 3.6 : -3.6, 4.6 + Math.floor(i / 2) * 3.4, i).build(mats));
  root.add(ext); root.userData = { env: 'earth', L, n }; return root;
}

/* ---------- CATALYST OCEAN ---------- */
function shellHalf(R, len, s, t = 0.05) { // half cylinder, s = +1 front (+Z), -1 back
  const a0 = s > 0 ? 0 : Math.PI, g = new T.CylinderGeometry(R, R, len, 56, 1, true, a0 - Math.PI / 2, Math.PI);
  g.rotateZ(-Math.PI / 2); g.rotateX(0);
  return g;
}
export function oceanPod(o = {}) {
  o = { length: 7.2, exchangers: true, recovery: true, monitoring: true, surface: false, ...o };
  const R = 1.35, L = o.length, cy = 2.25, parts = [], P = (...a) => { const p = new Part(...a); parts.push(p); return p; };
  /* pressure hull: lathe segments split front/back so the cutaway and exploded view can open it */
  const half = (s, inner) => { // revolve about X, half turn. Angle 0 at +Z
    const prof = [], add = (x, r) => prof.push([x, r]), RR = inner ? R - 0.07 : R;
    const g = [], N = 40;
    const xs = [-L / 2, L / 2]; xs.forEach(x => add(x, RR));
    const pos = [];
    for (let i = 0; i < N; i++) {
      const a = (s > 0 ? -Math.PI / 2 : Math.PI / 2) + (i / N) * Math.PI, b = a + Math.PI / N;
      const p = (x, r, t) => [x, cy + Math.sin(t) * r, Math.cos(t) * r];
      const q = [p(-L / 2, RR, a), p(L / 2, RR, a), p(L / 2, RR, b), p(-L / 2, RR, b)];
      (inner ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).forEach(k => pos.push(...q[k]));
    }
    const nor = []; for (let i = 0; i < pos.length; i += 3) { const y = pos[i + 1] - cy, z = pos[i + 2], l = Math.hypot(y, z) * (inner ? -1 : 1); nor.push(0, y / l, z / l); }
    return raw(pos, nor);
  };
  for (const s of [1, -1]) {
    const h = P(s > 0 ? 'hull front' : 'hull back', 'shell', [0, s > 0 ? -0.6 : 0, s > 0 ? 5.2 : -2.6], 'Pressure hull'); h.add('white', half(s)); h.add('graphite2', half(s, true));
    if (s > 0) { h.at(0, cy, 0); // lettering wrapped as a tangent plate
      h.box('graphite', 3.3, 0.5, 0.04, -0.1, 0.12, R + 0.012); h.mark('white', 0.26, -1.6, -0.01, R + 0.036); h.text('white', 'CATALYST POD', 0.18, -1.2, 0.03, R + 0.036); h.at(0, 0, 0); }
  }
  for (const s of [-1, 1]) {
    const e = P(s < 0 ? 'service head' : 'dished head', 'shell', [s * 3.0, 0, 0], s < 0 ? 'Connector head' : 'Dished end closure');
    const g = new T.SphereGeometry(R, 56, 24, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.62, 1); g.rotateZ(-s * Math.PI / 2); e.add('white', g, s * (L / 2 + 0.16), cy, 0);
    e.flange('titanium', R - 0.06, R + 0.14, 0.09, s * (L / 2 + 0.11), cy, 0); for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; e.cyl('steel', 0.032, 0.07, s * (L / 2 + 0.18), cy + Math.sin(a) * (R + 0.075), Math.cos(a) * (R + 0.075), 'x', 6); }
    if (s > 0) { e.cyl('titanium', 0.3, 0.14, L / 2 + 0.16 + R * 0.62, cy, 0, 'x', 32); e.cyl('graphite2', 0.2, 0.16, L / 2 + 0.17 + R * 0.62, cy, 0, 'x', 32); }
  }
  const rb = P('ring frames', 'structure', [0, 0, 0], 'Ring frames');
  for (const s of [-1, 1]) rb.flange('titanium', R - 0.06, R + 0.14, 0.09, s * (L / 2 + 0.01), cy, 0);
  for (const x of [-0.62, 0.62]) rb.flange('titanium', R - 0.05, R + 0.07, 0.07, x * L / 2, cy, 0);
  for (const x of [-0.8, 0.8]) rb.flange('orange', R - 0.05, R + 0.02, 0.2, x * L / 2, cy, 0);
  /* interior */
  const c = P('compute', 'compute', [0, 0, 1.3], 'Sealed compute sleds');
  const n = Math.floor((L - 1.7) / 0.62);
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + 1.45 + i * 0.62, tgt = i < Math.ceil(n * 0.68) ? c : null; if (!tgt) continue;
    c.box('graphite', 0.56, 1.7, 1.0, x, cy + 0.05, -0.1); for (let k = 0; k < 9; k++) { c.box('dark', 0.5, 0.15, 0.04, x, cy - 0.7 + k * 0.185, 0.41); c.box('titanium', 0.36, 0.1, 0.02, x - 0.04, cy - 0.7 + k * 0.185, 0.435); c.box(k % 4 === 1 ? 'ledO' : 'led', 0.014, 0.014, 0.014, x + 0.2, cy - 0.7 + k * 0.185, 0.44, 0, 0, 0, 0.001); }
  }
  const s0 = P('storage', 'storage', [0.6, 0, 1.7], 'Replicated storage sleds');
  for (let i = Math.ceil(n * 0.68); i < n; i++) { const x = -L / 2 + 1.45 + i * 0.62; s0.box('graphite', 0.56, 1.7, 1.0, x, cy + 0.05, -0.1); for (let k = 0; k < 7; k++) for (let j = 0; j < 7; j++) s0.box('titanium', 0.055, 0.19, 0.03, x - 0.2 + j * 0.067, cy - 0.68 + k * 0.235, 0.42); }
  const pw = P('power', 'power', [-0.8, 0, 1.7], 'Subsea power conversion'); pw.box('graphite', 0.6, 1.5, 1.0, -L / 2 + 0.6, cy, -0.1); pw.box('orange', 0.5, 0.05, 0.03, -L / 2 + 0.6, cy + 0.6, 0.41); for (let k = 0; k < 8; k++) pw.box('dark', 0.44, 0.02, 0.02, -L / 2 + 0.6, cy - 0.5 + k * 0.06, 0.41); pw.box('dark', 0.24, 0.14, 0.02, -L / 2 + 0.6, cy + 0.38, 0.41); pw.box('led', 0.16, 0.012, 0.01, -L / 2 + 0.6, cy + 0.38, 0.423);
  P('busbar', 'power', [-0.8, 0, 1.7], 'Power busbar').box('orange', L - 1.2, 0.06, 0.08, 0.1, cy + 1.02, 0.1);
  const ic = P('internal loop', 'cooling', [0, 1.4, 0.4], 'Internal coolant loop'); for (const [m, z] of [['copper', -0.28], ['steel', -0.12]]) ic.cyl(m, 0.05, L - 0.9, 0, cy + 1.08, z, 'x', 14);
  ic.box('titanium', L - 0.7, 0.03, 1.4, 0, cy - 0.86, 0); const li = P('internal lighting', 'ops', [0, 1.2, 1], 'Internal sensing'); li.box('led', L - 1.6, 0.02, 0.05, 0.2, cy + 1.0, 0.5);
  /* external thermal exchange */
  const hx = P('thermal exchange', 'cooling', [0, 2.2, 0], 'Seawater heat exchangers');
  if (o.exchangers) for (const s of [-1, 1]) {
    hx.at(0, cy + 1.18, s * 0.86); const w = L * 0.66;
    for (const q of [-1, 1]) hx.box('titanium', 0.08, 0.5, 0.5, q * w / 2, 0.28, 0);
    for (let k = 0; k < 6; k++) for (let j = 0; j < 4; j++) hx.cyl('copper', 0.018, w, 0, 0.1 + k * 0.075, -0.16 + j * 0.105, 'x', 8);
    for (let k = 1; k < 26; k++) hx.box('titanium', 0.008, 0.48, 0.44, -w / 2 + (k * w) / 26, 0.28, 0, 0, 0, 0, 0.002);
    hx.at(0, 0, 0); hx.pipe('titanium', [[s * w / 2, cy + 1.3, s * 0.86], [s * (w / 2 + 0.3), cy + 1.3, s * 0.86], [s * (w / 2 + 0.3), cy + 0.95, s * 0.7]], 0.06, 12);
  }
  /* recoverable support frame */
  const fr = P('support frame', 'structure', [0, -1.6, 0], 'Recoverable seabed frame');
  for (const z of [-1, 1]) { fr.cyl('graphite', 0.13, L + 1.2, 0, 0.42, z * 1.45, 'x', 20); for (const x of [-1, 1]) fr.add('graphite', new T.SphereGeometry(0.13, 16, 10), x * (L / 2 + 0.6), 0.42, z * 1.45); }
  for (const x of [-0.62, 0.62]) {
    const X = x * L / 2; fr.cyl('graphite', 0.1, 2.9, X, 0.42, 0, 'z', 16);
    for (const z of [-1, 1]) { fr.pipe('graphite', [[X, 0.42, z * 1.45], [X, cy - 0.15, z * 1.42]], 0.09, 14); fr.pipe('graphite', [[X - 0.75, 0.42, z * 1.45], [X, cy - 0.4, z * 1.42]], 0.05, 10); fr.pipe('graphite', [[X + 0.75, 0.42, z * 1.45], [X, cy - 0.4, z * 1.42]], 0.05, 10); fr.box('titanium', 0.24, 0.3, 0.14, X, cy - 0.1, z * 1.42); }
    fr.box('graphite', 0.2, 0.5, 1.6, X, cy - R - 0.16, 0);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) { fr.box('titanium', 1.3 * (o.feet || 1), 0.05, 1.1 * (o.feet || 1), x * (L / 2 - 0.1), 0.06, z * 1.75); fr.cyl('graphite', 0.07, 0.34, x * (L / 2 - 0.1), 0.24, z * 1.5, 'y', 14); for (const q of [-1, 1]) fr.box('titanium', 1.2, 0.12, 0.03, x * (L / 2 - 0.1), 0.12, z * 1.75 + q * 0.3); }
  for (const x of [-0.46, 0.1, 0.5]) { fr.box('foil', 0.6, 0.13, 0.13, x * L, 0.58, 1.45); for (const q of [-0.2, 0.2]) fr.box('steel', 0.045, 0.16, 0.155, x * L + q, 0.575, 1.45); } // sacrificial anodes, strapped to the tube
  const rc = P('recovery', 'ops', [0, 2.8, 0], 'Recovery lift points');
  if (o.recovery) for (const x of [-0.62, 0.62]) { const X = x * L / 2; rc.box('titanium', 0.12, 0.34, 0.4, X, cy + R + 0.14, 0); rc.ring('orange', 0.17, 0.045, X, cy + R + 0.42, 0, 'z', 32, 12); }
  /* connections */
  const pc = P('subsea power', 'power', [-3.6, 0, 0.8], 'Subsea power umbilical'), fc = P('subsea fiber', 'comms', [-3.6, 0, -0.8], 'Subsea fiber'), hxn = -L / 2 - 0.16 - R * 0.6;
  pc.cyl('titanium', 0.2, 0.3, hxn, cy - 0.25, 0.42, 'x', 28); pc.cyl('orange', 0.15, 0.42, hxn - 0.14, cy - 0.25, 0.42, 'x', 28); fc.cyl('titanium', 0.15, 0.3, hxn, cy - 0.25, -0.42, 'x', 24); fc.cyl('graphite', 0.11, 0.42, hxn - 0.14, cy - 0.25, -0.42, 'x', 24);
  pc.pipe('rubber', [[hxn - 0.3, cy - 0.25, 0.42], [hxn - 1.1, cy - 0.5, 0.45], [hxn - 1.8, 0.4, 0.8], [hxn - 3.0, 0.08, 1.5], [hxn - 5.4, 0.06, 1.7], [hxn - 9, 0.04, 3.4]], 0.075, 12, 0.5);
  fc.pipe('orange', [[hxn - 0.3, cy - 0.25, -0.42], [hxn - 1.0, cy - 0.6, -0.42], [hxn - 1.6, 0.36, -0.2], [hxn - 2.8, 0.06, 0.4], [hxn - 5.2, 0.05, 0.4], [hxn - 9, 0.04, 1.6]], 0.04, 10, 0.5);
  /* environmental mast */
  const em = P('environmental monitoring', 'ops', [2.4, 1.6, 0], 'Environmental sensor mast');
  if (o.monitoring) { const x = L / 2 + 0.55, z = 1.45; em.cyl('titanium', 0.04, 2.6, x, 1.75, z, 'y', 14); em.box('graphite', 0.5, 0.06, 0.06, x, 2.8, z); em.cyl('white', 0.08, 0.36, x - 0.22, 3.0, z, 'y', 18); em.cyl('white', 0.06, 0.26, x + 0.22, 2.98, z, 'y', 18); em.add('graphite2', new T.SphereGeometry(0.11, 24, 16), x, 3.16, z); em.cyl('led', 0.05, 0.03, x, 3.16, z + 0.1, 'z', 18); for (let k = 0; k < 3; k++) em.box('orange', 0.2, 0.05, 0.05, x, 2.2 + k * 0.14, z + 0.06); }
  return parts;
}
export function buildRov(THREE, mats) {
  T = THREE; const p = new Part('rov', 'ops', [0, 0, 0], 'Remotely operated vehicle');
  p.box('orange', 1.5, 0.42, 1.0, 0, 0.72, 0, 0, 0, 0, 0.07); p.box('graphite', 1.3, 0.06, 0.9, 0, 0.48, 0);
  for (const z of [-1, 1]) { for (const x of [-1, 0, 1]) p.box('graphite', 0.06, 0.9, 0.05, x * 0.66, 0.05, z * 0.46); p.box('graphite', 1.5, 0.06, 0.06, 0, -0.38, z * 0.46); p.box('graphite', 1.4, 0.05, 0.05, 0, 0.1, z * 0.46); }
  p.cyl('titanium', 0.17, 1.05, -0.05, 0.12, 0.12, 'x', 24); p.cyl('titanium', 0.12, 0.9, -0.05, -0.14, -0.15, 'x', 24);
  for (const [x, z, a] of [[-0.6, 0.3, 0.6], [-0.6, -0.3, -0.6], [0.45, 0.3, -0.6], [0.45, -0.3, 0.6]]) { const g = new T.CylinderGeometry(0.17, 0.17, 0.14, 24, 1, true); g.rotateZ(Math.PI / 2); g.rotateY(a); p.add('graphite2', g, x, 0.28, z); const h = new T.SphereGeometry(0.05, 16, 12); h.scale(2, 1, 1); h.rotateY(a); p.add('graphite', h, x, 0.28, z); }
  for (const y of [-0.24, 0.12, 0.36]) p.box('graphite', 0.07, 0.05, 0.98, 0.72, y, 0); // front members: arms, camera and lamps
  for (const z of [-0.34, 0.34]) { p.cyl('graphite2', 0.09, 0.1, 0.8, 0.36, z, 'x', 20); p.cyl('led', 0.075, 0.02, 0.86, 0.36, z, 'x', 20); }
  p.add('graphite2', new T.SphereGeometry(0.12, 24, 16), 0.8, 0.14, 0); p.cyl('steel', 0.05, 0.04, 0.92, 0.14, 0, 'x', 16);
  for (const z of [-0.3, 0.3]) { p.pipe('titanium', [[0.7, -0.24, z], [1.0, -0.1, z], [1.28, -0.3, z * 0.7]], 0.035, 10); p.box('orange', 0.12, 0.05, 0.03, 1.34, -0.32, z * 0.7 + 0.04, 0, 0, -0.5); p.box('orange', 0.12, 0.05, 0.03, 1.34, -0.32, z * 0.7 - 0.04, 0, 0, -0.5); }
  p.pipe('orange', [[-0.4, 0.94, 0], [-0.7, 1.6, 0], [-1.6, 3.6, 0.2], [-2.2, 9, 0.4]], 0.022, 8, 0.5);
  const g = new T.Group(); g.add(p.build(mats)); return g;
}
export function buildOcean(THREE, mats, o = {}) {
  T = THREE; o = { count: 1, rov: false, ...o }; const root = new T.Group(), n = Math.min(6, Math.max(1, o.count));
  const first = assemble(oceanPod(o), mats, {});
  for (let i = 0; i < n; i++) { const g = i ? first.clone() : first; g.position.z = -i * 5.4; g.name = 'module'; g.userData.primary = i === 0; root.add(g); }
  if (n > 1) { const p = new Part('subsea manifold', 'power', [-3, 0, 0], 'Subsea distribution manifold'); p.box('graphite', 1.4, 0.9, (n - 1) * 5.4 + 1, -9.4, 0.5, -((n - 1) * 5.4) / 2); for (let i = 0; i < n; i++) p.box('orange', 0.5, 0.3, 0.5, -8.9, 1.05, -i * 5.4); root.add(p.build(mats)); }
  if (o.rov) { const r = buildRov(THREE, mats); r.position.set(6.6, 3.3, 3.6); r.rotation.y = 2.45; r.name = 'rov'; root.add(r); }
  root.userData = { env: 'ocean', L: o.length || 7.2, n }; return root;
}

/* ---------- CATALYST SPACE ---------- */
export function spacePod(o = {}) {
  o = { modules: 2, wings: 2, radiators: 2, optical: true, radio: true, shield: 'layered', earthObs: true, battery: true, ...o };
  const R = 1.12, ml = 1.9, gap = 0.26, N = o.modules, parts = [], P = (...a) => { const p = new Part(...a); parts.push(p); return p; };
  const pitch = ml + gap, X = i => (i - (N - 1) / 2) * pitch, xBus = X(N - 1) + pitch * 0.98, xAft = X(0) - pitch * 0.72;
  const oct = (r, len) => { const g = new T.CylinderGeometry(r, r, len, 8, 1); g.rotateY(Math.PI / 8); g.rotateZ(-Math.PI / 2); return g.toNonIndexed(); };
  const flat = g => { g.computeVertexNormals(); return g; };
  for (let i = 0; i < N; i++) {
    const x = X(i), k = i + 1;
    const c = P('payload ' + k, 'compute', [0, 0, 0], 'Compute payload ' + k); // core tray stack
    c.box('titanium', ml - 0.2, 0.05, 1.3, x, -0.62, 0); c.box('titanium', ml - 0.2, 0.05, 1.3, x, 0.62, 0);
    for (let b = 0; b < 11; b++) { const bx = x - ml / 2 + 0.22 + (b * (ml - 0.44)) / 10; c.box('pcb', 0.014, 1.14, 1.2, bx, 0, 0); for (const q of [-1, 1]) { c.box('steel', 0.04, 0.22, 0.22, bx + 0.025, q * 0.22, 0.24); c.box('copper', 0.03, 0.12, 0.3, bx + 0.022, q * 0.4, -0.25); } c.box(b % 4 === 1 ? 'ledO' : 'led', 0.014, 0.014, 0.014, bx, 0.45, 0.61, 0, 0, 0, 0.001); }
    const s = P('storage ' + k, 'storage', [0, -1.5, 0.6], 'Error-corrected storage'); s.box('graphite', ml - 0.5, 0.2, 0.9, x, -0.78, 0); for (let q = 0; q < 6; q++) s.box('titanium', 0.16, 0.14, 0.03, x - 0.55 + q * 0.22, -0.78, 0.46);
    /* shielding: octagonal panels, split front/back */
    for (const d of [1, -1]) {
      const h = P((d > 0 ? 'shield front ' : 'shield back ') + k, 'shell', [0, 0, d * 2.5], 'Layered shield panels');
      for (let a = 0; a < 8; a++) { const t = (a / 8) * Math.PI * 2, cz = Math.cos(t), sy = Math.sin(t), side = Math.abs(cz) < 0.01 ? (sy > 0 ? -1 : -1) : Math.sign(cz); if (side !== d) continue; const ap = R * Math.cos(Math.PI / 8), w = 2 * R * Math.sin(Math.PI / 8) - 0.03;
        h.box('white', ml - 0.06, w, 0.03, x, sy * ap, cz * ap, -t, 0, 0); if (o.shield !== 'standard') h.box('foil', ml - 0.14, w - 0.08, 0.02, x, sy * (ap - 0.08), cz * (ap - 0.08), -t, 0, 0); if (o.shield === 'heavy') h.box('titanium', ml - 0.3, w - 0.16, 0.05, x, sy * (ap + 0.06), cz * (ap + 0.06), -t, 0, 0);
        for (const q of [-1, 1]) for (const u of [-1, 1]) { const g = new T.CylinderGeometry(0.018, 0.018, 0.016, 8); g.rotateX(Math.PI / 2); g.translate(q * (ml / 2 - 0.12), u * (w / 2 - 0.07), 0.02); g.rotateX(-t); h.add('titanium', g, x, sy * ap, cz * ap); } }
      if (d > 0) { const z = R * Math.cos(Math.PI / 8) + 0.018; if (i === 0) { h.mark('graphite', 0.3, x - 0.78, -0.15, z); h.text('graphite', 'CATALYST', 0.12, x - 0.4, 0.03, z); h.text('graphite', 'POD', 0.12, x - 0.4, -0.15, z); } else h.text('graphite', 'P' + k, 0.2, x - 0.8, -0.1, z); }
    }
    const f = P('frame ' + k, 'structure', [0, 0, 0], 'Docking frame');
    for (const q of [-1, 1]) { const g = flat(oct(R - 0.02, 0.05)); f.add('graphite', g, x + q * (ml / 2 + 0.005), 0, 0); f.flange('titanium', 0.4, 0.66, 0.1, x + q * (ml / 2 + 0.07), 0, 0, 48); f.flange('graphite2', 0.3, 0.46, 0.12, x + q * (ml / 2 + 0.07), 0, 0, 48); }
    f.cyl('orange', 0.52, 0.035, x + pitch / 2, 0, 0, 'x', 48);
  }
  /* service bus */
  const b = P('service bus', 'ops', [2.4, 0, 0], 'Autonomous service bus');
  b.add('graphite', flat(oct(R * 0.94, 1.5)), xBus, 0, 0); for (let a = 0; a < 8; a++) { const t = (a / 8) * Math.PI * 2, ap = R * 0.94 * Math.cos(Math.PI / 8); b.box(a % 2 ? 'foil' : 'titanium', 1.36, 0.62, 0.03, xBus, Math.sin(t) * ap, Math.cos(t) * ap, -t); }
  for (const s of [-1, 1]) { b.cyl('white', 0.1, 0.42, xBus + 0.5, 0.89, s * 0.55, 'y', 20); b.cyl('dark', 0.08, 0.02, xBus + 0.5, 1.11, s * 0.55, 'y', 20); }
  const bt = P('battery', 'power', [1.6, -1.8, 0], 'Energy storage'); if (o.battery) { bt.box('white', 1.1, 0.34, 0.9, xBus, -1.16, 0); for (let q = 0; q < 5; q++) bt.box('graphite2', 0.16, 0.06, 0.92, xBus - 0.42 + q * 0.21, -1.16, 0); bt.box('orange', 1.12, 0.03, 0.92, xBus, -1.0, 0); }
  /* propulsion / aft */
  const af = P('aft section', 'structure', [-2.6, 0, 0], 'Docking port and attitude control'); af.flange('titanium', 0.4, 0.74, 0.3, xAft, 0, 0, 48); af.flange('graphite2', 0.3, 0.56, 0.36, xAft - 0.1, 0, 0, 48);
  for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2 + Math.PI / 4; af.box('graphite', 0.24, 0.24, 0.24, xAft + 0.12, Math.sin(a) * 0.82, Math.cos(a) * 0.82, -a); af.cyl('steel', 0.09, 0.16, xAft - 0.1, Math.sin(a) * 0.82, Math.cos(a) * 0.82, 'x', 18, 0.04); }
  /* solar wings along Z */
  const pan = 2, pw = 2.35, pl = 2.9;
  for (const s of [-1, 1]) {
    const w = P(s > 0 ? 'solar wing port' : 'solar wing starboard', 'power', [0.6, 0, s * 2.4], 'Solar array');
    w.cyl('titanium', 0.075, 1.1, xBus, 0, s * 1.5, 'z', 18); w.cyl('graphite', 0.15, 0.24, xBus, 0, s * 1.15, 'z', 24);
    for (let i = 0; i < pan * Math.max(1, o.wings / 2); i++) { const z = s * (2.05 + pl / 2 + i * (pl + 0.1)), tl = -0.6, ct = Math.cos(tl), st = Math.sin(tl);
      const bx = (m, a, h, d, lx, ly, lz, c2) => { const g = chamferBox(a, h, d, c2); g.translate(lx, ly, lz); g.rotateZ(tl); w.add(m, g, xBus, 0, z); };
      bx('titanium', pw, 0.04, pl, 0, 0, 0); bx('solar', pw - 0.08, 0.014, pl - 0.08, 0, 0.022, 0, 0.002); bx('foil', pw - 0.1, 0.01, pl - 0.1, 0, -0.022, 0, 0.002);
      for (let g = 1; g < 8; g++) bx('titanium', 0.012, 0.004, pl - 0.08, -pw / 2 + (g * pw) / 8, 0.031, 0, 0.0005); for (let g = 1; g < 12; g++) bx('titanium', pw - 0.08, 0.004, 0.008, 0, 0.031, -pl / 2 + (g * pl) / 12, 0.0005);
      bx('graphite', 0.1, 0.06, pl + 0.1, 0, -0.05, 0); }
  }
  /* radiators ±Y */
  for (const s of o.radiators > 1 ? [1, -1] : [1]) {
    const r = P(s > 0 ? 'radiator zenith' : 'radiator nadir', 'cooling', [-0.4, s * 2.3, 0], 'Thermal radiator');
    const x = N > 1 ? 0 : X(0), w = N > 1 ? pitch * Math.min(N, 3) * 0.86 : ml * 0.95; for (const q of [-1, 1]) r.cyl('copper', 0.05, 0.5, x + q * w * 0.3, s * 1.25, 0, 'y', 14);
    r.cyl('titanium', 0.06, w, x, s * 1.46, 0, 'x', 16);
    for (let i = 0; i < 2; i++) { const y = s * (1.52 + 0.6 + i * 1.24); r.box('white', w, 1.17, 0.035, x, y, 0); for (let k = 0; k < Math.round(w / 0.24); k++) for (const zz of [-1, 1]) r.box('titanium', 0.016, 1.1, 0.012, x - w / 2 + 0.12 + k * 0.24, y, zz * 0.022, 0, 0, 0, 0.002); r.cyl('graphite2', 0.035, w + 0.012, x, s * (1.52 + i * 1.24), 0, 'x', 12); }
  }
  const tl = P('thermal loop', 'cooling', [0, 1.4, -0.8], 'Two-phase thermal loop'); { const a = X(0) - ml / 2 + 0.15; for (const [m, y] of [['copper', 0.72], ['steel', 0.84]]) tl.cyl(m, 0.04, xBus - a, (xBus + a) / 2, y, -0.3, 'x', 12); }
  /* communications */
  const cm = P('optical terminal', 'comms', [3.4, 1, 0], 'Optical communications terminal'), xF = xBus + 0.78;
  if (o.optical) { cm.cyl('graphite', 0.26, 0.16, xF + 0.06, 0.32, 0.2, 'x', 28); for (const q of [-1, 1]) { cm.box('graphite', 0.38, 0.19, 0.06, xF + 0.26, 0.32, 0.2 + q * 0.22); cm.cyl('titanium', 0.065, 0.03, xF + 0.36, 0.32, 0.2 + q * 0.262, 'z', 20); } const g = new T.CylinderGeometry(0.19, 0.17, 0.5, 32); g.rotateZ(-Math.PI / 2 - 0.5); cm.add('white', g, xF + 0.36, 0.32, 0.2); const h = new T.CylinderGeometry(0.155, 0.155, 0.02, 32); h.translate(0, 0.25, 0); h.rotateZ(-Math.PI / 2 - 0.5); cm.add('solar', h, xF + 0.36, 0.32, 0.2); }
  const rd = P('radio', 'comms', [3.0, -1.2, 0.8], 'Radio antenna'); if (o.radio) { rd.pipe('titanium', [[xF - 0.1, -0.76, -0.3], [xF + 0.46, -0.76, -0.3], [xF + 0.46, -0.626, -0.3]], 0.04, 12); dish(rd, xF + 0.46, -0.62, -0.3, 0.42, 0, 0); }
  const eo = P('earth observation', 'ops', [1.0, -2.6, 0], 'Earth observation sensor'); if (o.earthObs) { eo.cyl('graphite', 0.24, 0.6, xBus + 0.3, -1.55, 0, 'y', 28); eo.cyl('titanium', 0.27, 0.07, xBus + 0.3, -1.82, 0, 'y', 28); eo.cyl('solar', 0.2, 0.02, xBus + 0.3, -1.86, 0, 'y', 28); }
  return parts;
}
export function buildSpace(THREE, mats, o = {}) {
  T = THREE; o = { count: 2, ...o };
  const g = assemble(spacePod({ ...o, modules: Math.min(6, Math.max(1, o.count)) }), mats, {}); g.name = 'module'; g.userData.primary = true;
  const root = new T.Group(); root.add(g); root.userData = { env: 'space', L: o.count * 2.2 + 3, n: o.count }; return root;
}
export const BUILD = { earth: buildEarth, ocean: buildOcean, space: buildSpace };
