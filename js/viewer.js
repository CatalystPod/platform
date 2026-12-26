// Interactive product viewer: orbit, cutaway sweep, exploded view, system isolation and drawing mode.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { BUILD, makeMaterials, setLetters, ISO } from './models.js';
import letters from './letters.js';
import { calm, esc } from './util.js';
setLetters(letters);

const CUT = /^(front wall|door|roof|hull front|shield front)/;
// out: outside views. in: cutaway and exploded. alone: added when one system is isolated, so none is left without names.
export const LABELS = {
  earth: {
    out: [['dry cooling', 'Dry coolers'], ['communications', 'Mast and satellite terminal'], ['front wall', 'Insulated wall'], ['door', 'Personnel door'], ['service connections', 'Site power entry'], ['fiber entry', 'Fiber entry']],
    in: [['compute', 'Compute tanks'], ['storage', 'Storage and network'], ['power', 'Switchgear'], ['coolant', 'Coolant distribution'], ['busway', 'Overhead busway'], ['dry cooling', 'Dry coolers'], ['monitoring', 'Sensing and lighting']],
    alone: [['communications', 'Mast and satellite terminal'], ['fiber entry', 'Fiber entry'], ['cable tray', 'Network cable tray'], ['service connections', 'Site power entry']],
  },
  ocean: {
    out: [['thermal exchange', 'Seawater heat exchangers'], ['recovery', 'Recovery lift points'], ['support frame', 'Recoverable frame'], ['environmental monitoring', 'Environmental mast'], ['subsea power', 'Subsea power'], ['subsea fiber', 'Subsea fiber'], ['dished head', 'Dished end closure']],
    in: [['compute', 'Compute sleds'], ['storage', 'Replicated storage'], ['power', 'Power conversion'], ['internal loop', 'Internal coolant loop'], ['thermal exchange', 'Seawater heat exchangers'], ['hull front', 'Pressure hull']],
    alone: [['subsea fiber', 'Subsea fiber'], ['subsea power', 'Subsea power'], ['environmental monitoring', 'Environmental mast'], ['recovery', 'Recovery lift points']],
  },
  space: {
    out: [['radiator zenith', 'Thermal radiator'], ['solar wing port', 'Solar array'], ['optical terminal', 'Optical terminal'], ['radio', 'Radio antenna'], ['shield front 1', 'Layered shielding'], ['battery', 'Energy storage'], ['earth observation', 'Observation sensor'], ['aft section', 'Docking port']],
    in: [['payload 1', 'Compute payload'], ['storage 1', 'Error-corrected storage'], ['shield front 1', 'Layered shielding'], ['radiator zenith', 'Thermal radiator'], ['service bus', 'Service bus'], ['thermal loop', 'Thermal loop'], ['battery', 'Energy storage']],
    alone: [['optical terminal', 'Optical terminal'], ['radio', 'Radio antenna'], ['solar wing port', 'Solar array'], ['earth observation', 'Observation sensor']],
  },
};
// thin or scattered parts: move the label point from the middle of the bounds onto the part itself
const LOOSE = new Set(['communications', 'subsea power', 'subsea fiber', 'service connections', 'fiber entry', 'recovery', 'support frame', 'internal loop', 'busway']);
function snap(g) {
  if (g.userData.snapped) return; const c = new THREE.Vector3(...g.userData.center), v = new THREE.Vector3(); let best = Infinity, at = null;
  for (const m of g.children) if (m.isMesh) { m.updateMatrix(); const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrix); const d = v.distanceToSquared(c); if (d < best) { best = d; at = v.toArray(); } } }
  if (at) g.userData.center = at; g.userData.snapped = true;
}
const VIEWDIR = { earth: [0.56, 0.27, 0.94], ocean: [0.62, 0.24, 0.95], space: [0.62, 0.34, 0.95] };

let envTex;
function studioEnv(renderer) { // softbox studio, rendered once into an environment map
  const s = new THREE.Scene(); s.background = new THREE.Color(0x55524d);
  const pane = (w, h, x, y, z, i, c = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  pane(14, 8, -8, 9, 6, 5.5, 0xfff4e6); pane(4, 12, 11, 3, 4, 5, 0xeaf1ff); pane(16, 5, 0, 13, -3, 5); pane(3, 12, -12, 3, -5, 4); pane(30, 30, 0, -9, 0, 0.75, 0xe9e3d6); pane(18, 2, 0, 1.5, 14, 1.6);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.035).texture; g.dispose(); return t;
}

export class Viewer {
  constructor(host, o = {}) {
    this.host = host; this.o = { env: 'earth', opts: {}, labels: 'out', dims: false, pad: 1.0, ...o };
    this.val = { explode: 0, cut: 0 }; this.goal = { explode: 0, cut: 0 }; this.iso = null; this.drawing = false; this.dirty = true; this.dead = false;
    host.classList.add('viewer');
    host.innerHTML = `<div class="poster" role="status">${o.poster ? `<img src="${o.poster}" alt="">` : ''}<span><i class="spin"></i> Loading 3D model</span></div>`;
    this.io = new IntersectionObserver(([e]) => { this.vis = e.isIntersecting; if (this.vis && !this.r) this.boot(); else if (this.vis) this.kick(); }, { rootMargin: '300px' }); this.io.observe(host);
  }
  boot() {
    let r;
    try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false }); }
    catch { this.host.querySelector('.poster span').textContent = this.o.poster ? '' : 'This browser cannot show the 3D model. The configurator still works.'; this.failed = true; return; }
    this.r = r; r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.localClippingEnabled = true;
    this.scene = new THREE.Scene(); this.scene.environment = studioEnv(r); this.scene.environmentIntensity = 0.95;
    this.cam = new THREE.PerspectiveCamera(28, 1, 0.5, 400);
    const key = (this.key = new THREE.DirectionalLight(0xfff2e2, 2.0)); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 5; this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xdfeaff, 1.1); rim.position.set(9, 5, -7); this.scene.add(rim);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.2 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.mats = makeMaterials(THREE); this.plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 100);
    this.cutMats = {}; for (const [k, m] of Object.entries(this.mats)) { const c = m.clone(); c.clippingPlanes = [this.plane]; c.clipShadows = true; c.side = THREE.DoubleSide; this.cutMats[k] = c; }
    this.ghost = new THREE.MeshBasicMaterial({ color: 0x8d9192, transparent: true, opacity: 0.045, depthWrite: false });
    this.paper = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }); this.inkM = new THREE.LineBasicMaterial({ color: 0x17191b });
    // drawing mode, Ocean: back faces pushed out by one pixel outline the round vessel, which has no edges of its own
    this.rim = new THREE.ShaderMaterial({ side: THREE.BackSide, toneMapped: false, uniforms: { ink: { value: this.inkM.color }, px: { value: new THREE.Vector2() } }, vertexShader: 'uniform vec2 px;void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);vec2 n=(projectionMatrix*vec4(normalMatrix*normal,0.)).xy/px;float l=length(n);if(l>1e-4)p.xy+=n/l*px*p.w;gl_Position=p;}', fragmentShader: 'uniform vec3 ink;void main(){gl_FragColor=vec4(ink,1.);\n#include <colorspace_fragment>\n}' });
    const cv = r.domElement; cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', this.o.aria || 'Interactive 3D model. Use arrow keys to rotate, plus and minus to zoom.'); this.host.append(cv);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.classList.add('lead-l'); this.svg.setAttribute('aria-hidden', 'true'); this.host.append(this.svg); this.lay = document.createElement('div'); this.host.append(this.lay);
    const c = (this.ctl = new OrbitControls(this.cam, cv)); cv.style.touchAction = 'pan-y'; c.enableDamping = !calm(); c.dampingFactor = 0.08; c.enablePan = false; c.enableZoom = false; c.minPolarAngle = 0.25; c.maxPolarAngle = Math.PI * 0.62; c.rotateSpeed = 0.7; c.addEventListener('change', () => this.kick());
    cv.addEventListener('keydown', e => { const k = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key]; if (k) { e.preventDefault(); this.turn(...k); } if (e.key === '+' || e.key === '=') this.zoom(0.85); if (e.key === '-') this.zoom(1.18); });
    const z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = '<button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button><button type="button" aria-label="Reset view" style="font-size:14px">⟲</button>'; const [a, b, d] = z.children; a.onclick = () => this.zoom(0.82); b.onclick = () => this.zoom(1.22); d.onclick = () => this.frame(true); this.host.append(z);
    this.ro = new ResizeObserver(() => { this.resize(); }); this.ro.observe(this.host);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); });
    this.load(this.o.env, this.o.opts, true); this.host.querySelector('.poster')?.remove(); this.o.onReady?.(this);
  }
  turn(a, b) { const s = new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(this.ctl.target)); s.theta += a; s.phi = Math.min(this.ctl.maxPolarAngle, Math.max(this.ctl.minPolarAngle, s.phi + b)); this.cam.position.setFromSpherical(s).add(this.ctl.target); this.kick(); }
  zoom(k) { const v = this.cam.position.clone().sub(this.ctl.target), l = Math.min(this.dist * 1.7, Math.max(this.dist * 0.32, v.length() * k)); this.cam.position.copy(this.ctl.target).add(v.setLength(l)); this.kick(); }
  /** swap product or options; camera stays put when only options change */
  load(env, opts, refit) {
    this.o.env = env; this.o.opts = opts; if (!this.r) return; refit ||= this.env !== env; this.env = env;
    if (this.model) { this.scene.remove(this.model); this.model.traverse(m => { m.geometry?.dispose(); }); }
    this.edges?.forEach(e => e.geometry.dispose()); this.edges = null;
    const m = (this.model = BUILD[env](THREE, this.mats, { ...opts, lite: true })); if (env === 'space') { m.position.y = 0; }
    this.scene.add(m); this.parts = []; m.traverse(g => { if (g.isGroup && g.userData.system !== undefined) { g.userData.base = g.position.clone(); g.userData.prim = !g.parent.name || g.parent.name !== 'module' || g.parent.userData.primary; this.parts.push(g); } });
    for (const g of this.parts) g.children.forEach(q => { q.userData.mat = CUT.test(g.name) ? this.cutMats[q.name] : this.mats[q.name]; q.material = q.userData.mat; });
    const bb = (this.bb = new THREE.Box3().setFromObject(m)); this.floor.visible = env !== 'space'; const s = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3()), R = Math.max(s.x, s.y, s.z) * 0.75 + 2;
    this.key.position.set(mid.x - R * 0.7, mid.y + R * 1.15, mid.z + R * 0.95); this.key.target.position.copy(mid); const c = this.key.shadow.camera; c.left = c.bottom = -R * 1.25; c.right = c.top = R * 1.25; c.far = R * 5; c.updateProjectionMatrix();
    this.setLabels(this.o.labels); this.applyMats(); this.apply(); this.resize(); this.frame(refit);
  }
  focusBox() { // frame the subject, not every trailing cable
    const b = this.bb.clone(); if (this.env === 'ocean') { b.min.x = Math.max(b.min.x, -(this.model.userData.L / 2 + 3)); if (this.o.opts?.rov) b.max.y = Math.min(b.max.y, 4.8); } // the vehicle's tether may leave the frame
    const e = this.goal.explode; if (e) { const k = this.env === 'earth' ? [1.6, 2.4, 2.7] : this.env === 'ocean' ? [2.6, 1.6, 2.7] : [2.0, 1.2, 1.4]; b.expandByVector(new THREE.Vector3(k[0] * e, 0, k[2] * e)); b.max.y += k[1] * e; if (this.env !== 'earth') b.min.y -= k[1] * 0.5 * e; } return b;
  }
  frame(reset) {
    if (!this.r) return; const e = this.goal.explode, b = this.focusBox(), t = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()); const dir = reset || !this.dist ? new THREE.Vector3(...VIEWDIR[this.env]).add(new THREE.Vector3(0, this.goal.explode * (this.env === 'space' ? 0.1 : 0.34), 0)).normalize() : this.cam.position.clone().sub(this.ctl.target).normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), half = v => (Math.abs(v.x) * s.x + Math.abs(v.y) * s.y + Math.abs(v.z) * s.z) / 2;
    const tan = Math.tan((this.cam.fov * Math.PI) / 360), asp = this.cam.aspect, wide = this.host.clientWidth > 700 && this.labs?.length ? 1.3 : 1.06;
    const d = Math.max((half(up) * 1.06) / tan, (half(right) * wide) / (tan * asp)) + half(dir) * 0.45; this.dist = d * this.o.pad * (e ? 1.05 : this.labs?.length ? 1 : this.env === 'earth' && ((this.o.opts?.count || 1) > 1 || this.o.opts?.size === 40) ? 1.07 : this.host.clientWidth < 700 ? 1 : { earth: 0.97, ocean: 0.94, space: 0.84 }[this.env]); const a = this.cam.position.clone(), ta = this.ctl.target.clone(), z = t.clone().addScaledVector(dir, this.dist);
    if (calm() || !this.framed) { this.cam.position.copy(z); this.ctl.target.copy(t); this.framed = true; } else this.fly = { a, z, ta, t, k: 0 }; this.kick();
  }
  set(k, v) { this.goal[k] = v; if (calm()) { this.val[k] = v; this.apply(); } this.kick(); }
  apply() {
    if (!this.model) return; const e = this.val.explode;
    for (const g of this.parts) { const x = g.userData.explode || [0, 0, 0], k = g.userData.prim ? e : 0; g.position.set(g.userData.base.x + x[0] * k, g.userData.base.y + x[1] * k, g.userData.base.z + x[2] * k); }
    const L = this.env === 'space' ? this.bb.getSize(new THREE.Vector3()).x : this.model.userData.L; this.plane.constant = this.val.cut <= 0.001 ? 999 : L / 2 + 0.6 - this.val.cut * (L + 1.2) + (this.env === 'space' ? 0 : 0); this.r.shadowMap.needsUpdate = true;
  }
  isolate(sys) { this.iso = sys; this.applyMats(); this.kick(); }
  setDrawing(on) { this.drawing = on; this.applyMats(); this.kick(); }
  applyMats() {
    if (!this.model) return; const bg = getComputedStyle(this.host).getPropertyValue('--bg').trim();
    if (this.drawing) { this.paper.color.setStyle(getComputedStyle(this.host).backgroundColor === 'rgba(0, 0, 0, 0)' ? this.bgColor() : getComputedStyle(this.host).backgroundColor); this.inkM.color.setStyle(getComputedStyle(this.host).color); this.paper.toneMapped = this.inkM.toneMapped = false;
      if (!this.edges) { this.edges = []; const seen = new Map(); for (const g of this.parts) for (const m of [...g.children]) if (m.isMesh) { let q = seen.get(m.geometry); if (!q) seen.set(m.geometry, (q = new THREE.EdgesGeometry(m.geometry, 20))); const l = new THREE.LineSegments(q, this.inkM), o = new THREE.Mesh(m.geometry, this.rim); l.userData.edge = o.userData.edge = 1; o.position.copy(m.position); if (this.env !== 'ocean' || /glass|fluid|led/.test(m.name)) { g.add(l); this.edges.push(l); } else { g.add(l, o); this.edges.push(l, o); } } } }
    this.edges?.forEach(l => (l.visible = this.drawing)); this.floor.visible = this.env !== 'space' && !this.drawing;
    for (const g of this.parts) { const on = !this.iso || g.userData.system === this.iso; for (const m of g.children) if (m.isMesh && !m.userData.edge) { m.material = this.drawing ? this.paper : on ? m.userData.mat : this.ghost; m.castShadow = on && !/glass|fluid|led/.test(m.name); m.visible = !(this.drawing && /glass|fluid/.test(m.name)); } }
    this.r.shadowMap.needsUpdate = true;
  }
  bgColor() { let e = this.host; while (e) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)') return c; e = e.parentElement; } return '#fff'; }
  setLabels(set) {
    this.o.labels = set; if (!this.r) return; this.lay.innerHTML = ''; this.svg.innerHTML = ''; this.labs = []; this.dimsEl = []; this.keyEl?.remove(); this.keyEl = null;
    const defs = Array.isArray(set) ? set : set ? [...LABELS[this.env][set], ...(this.o.onPick ? LABELS[this.env].alone.map(d => [...d, true]) : [])] : [];
    for (const [name, text, alone] of defs) { const g = this.parts.find(p => p.name === name && p.userData.prim); if (!g || !g.userData.center) continue; if (LOOSE.has(name)) snap(g); const pick = this.o.onPick && (this.o.canPick?.(g.userData.system) ?? true), b = document.createElement(pick ? 'button' : 'span'); b.className = 'vlab'; b.textContent = text; if (pick) { b.type = 'button'; b.onclick = () => this.o.onPick(g.userData.system, name); } this.lay.append(b);
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'), r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); const t = document.createElementNS('http://www.w3.org/2000/svg', 'text'); t.setAttribute('text-anchor', 'middle'); t.style.display = 'none'; this.svg.append(l, r, t); this.labs.push({ g, b, l, r, t, text, name, alone, pick, sys: g.userData.system }); }
    if (this.labs.length) { // narrow screens: numbered markers on the model and a key list under it
      const k = (this.keyEl = document.createElement('ol')); k.className = 'vkey'; k.hidden = true; k.setAttribute('aria-label', 'Parts shown in the model');
      this.labs.forEach(q => { const li = (q.li = document.createElement('li')), n = (q.no = document.createElement('span')); n.className = 'n'; if (q.pick) { const b = document.createElement('button'); b.type = 'button'; b.append(n, q.text); b.onclick = () => this.o.onPick(q.sys, q.name); li.append(b); } else li.append(n, q.text); k.append(li); });
      this.host.after(k); }
    if (this.o.dims) this.makeDims(); this.kick();
  }
  makeDims() { // overall dimension lines; only ISO container sizes are published numbers
    this.dimG && this.scene.remove(this.dimG); this.dimG = null; if (this.env !== 'earth') return; const d = ISO[this.o.opts.size || 20], x = d.L / 2, z = d.W / 2 + 0.75, y = 0.02, X = x + 0.8, h0 = 0.32, pts = []; const L = (a, b) => pts.push(...a, ...b);
    L([-x, y, z], [x, y, z]); L([-x, y, z - 0.6], [-x, y, z + 0.15]); L([x, y, z - 0.6], [x, y, z + 0.15]); L([X, y, -d.W / 2], [X, y, d.W / 2]); L([X - 0.6, y, -d.W / 2], [X + 0.15, y, -d.W / 2]); L([X - 0.6, y, d.W / 2], [X + 0.15, y, d.W / 2]); L([-x - 0.6, h0, d.W / 2], [-x - 0.6, h0 + d.H, d.W / 2]); L([-x - 0.75, h0, d.W / 2], [-x - 0.05, h0, d.W / 2]); L([-x - 0.75, h0 + d.H, d.W / 2], [-x - 0.05, h0 + d.H, d.W / 2]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const m = new THREE.LineBasicMaterial({ color: getComputedStyle(this.host).color, toneMapped: false }); this.dimG = new THREE.LineSegments(g, m); this.scene.add(this.dimG);
    for (const [t, p] of [[d.L.toFixed(3) + ' m', [0, y, z]], [d.W.toFixed(3) + ' m', [X, y, 0]], [d.H.toFixed(3) + ' m', [-x - 0.6, h0 + d.H / 2, d.W / 2]]]) { const s = document.createElement('span'); s.className = 'vdim'; s.textContent = t; this.lay.append(s); this.dimsEl.push({ s, p: new THREE.Vector3(...p) }); }
  }
  resize() { if (!this.r) return; const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const first = this.w !== w || this.h !== h; this.w = w; this.h = h; this.r.setSize(w, h, false); this.rim.uniforms.px.value.set(2.6 / w, 2.6 / h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (first && this.model) { this.framed = false; this.frame(false); } this.kick(); }
  kick() { if (!this.raf && !this.dead && this.r) this.raf = requestAnimationFrame(() => this.tick()); }
  tick() {
    this.raf = 0; if (this.dead || !this.vis) return; let go = false;
    for (const k of ['explode', 'cut']) { const d = this.goal[k] - this.val[k]; if (Math.abs(d) > 0.0015) { this.val[k] += d * 0.13; go = true; this.apply(); } else if (d) { this.val[k] = this.goal[k]; this.apply(); } }
    if (this.fly) { const f = this.fly; f.k = Math.min(1, f.k + 0.035); const e = 1 - (1 - f.k) ** 3; this.cam.position.lerpVectors(f.a, f.z, e); this.ctl.target.lerpVectors(f.ta, f.t, e); go = true; if (f.k === 1) this.fly = null; }
    this.ctl.update(); this.r.render(this.scene, this.cam); this.place(); if (go) this.kick();
  }
  place() {
    const W = this.w, H = this.h, v = new THREE.Vector3(), narrow = W <= 640; const pr = p => { v.copy(p).project(this.cam); return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]; };
    if (this.keyEl && this.keyEl.hidden !== !narrow) this.keyEl.hidden = !narrow;
    const L = [], R = [], N = []; let num = 0; for (const q of this.labs || []) { const on = (this.iso ? q.sys === this.iso : !q.alone) && !(this.val.cut > 0.5 && CUT.test(q.name)); q.b.style.display = q.l.style.display = on && !narrow ? '' : 'none'; q.r.style.display = on ? '' : 'none'; q.t.style.display = on && narrow ? '' : 'none'; if (q.li) q.li.hidden = !on; if (!on) continue; if (q.no && q.n !== ++num) q.t.textContent = q.no.textContent = q.n = num; const c = q.g.localToWorld(new THREE.Vector3(...q.g.userData.center)); [q.x, q.y] = pr(c); if (narrow) N.push(q); else (q.x < W / 2 ? L : R).push(q); }
    // narrow: a numbered square on each part, nudged apart where two would overlap. They are not controls; the key list is.
    N.sort((a, b) => a.y - b.y); N.forEach((q, i) => { const x = Math.min(W - 12, Math.max(12, q.x)); let y = Math.min(H - 12, Math.max(12, q.y)); for (let j = 0; j < i; j++) if (Math.abs(N[j].mx - x) < 22 && Math.abs(N[j].my - y) < 22) y = N[j].my + 22; q.mx = x; q.my = y; q.r.setAttribute('width', 20); q.r.setAttribute('height', 20); q.r.setAttribute('x', x - 10); q.r.setAttribute('y', y - 10); q.t.setAttribute('x', x); q.t.setAttribute('y', y + 4.5); });
    const bal = (a, b) => { while (a.length > b.length + 1) { a.sort((p, q) => Math.abs(p.x - W / 2) - Math.abs(q.x - W / 2)); b.push(a.shift()); } }; bal(L, R); bal(R, L);
    for (const [arr, left] of [[L, 1], [R, 0]]) { arr.sort((a, b) => a.y - b.y); let y = this.o.top || 28; const need = 38; arr.forEach((q, i) => { let ty = Math.max(y, Math.min(q.y - 10, H - 60 - (arr.length - 1 - i) * need)); y = ty + need; const bw = (q.bw ||= q.b.offsetWidth), bx = left ? (this.o.side || 28) : W - bw - (this.o.sideR || 64); q.b.style.transform = `translate(${bx}px,${ty - 16}px)`; const ex = left ? bx + bw + 6 : bx - 6; q.l.setAttribute('x1', ex); q.l.setAttribute('y1', ty + 1); q.l.setAttribute('x2', q.x); q.l.setAttribute('y2', q.y); q.r.setAttribute('width', 7); q.r.setAttribute('height', 7); q.r.setAttribute('x', q.x - 3.5); q.r.setAttribute('y', q.y - 3.5); }); }
    for (const d of this.dimsEl || []) { const [x, y] = pr(d.p); d.s.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; }
  }
  snapshot(w = 1600, h = 900, bg = '#f1eee7') { // clean product image for the project brief
    if (!this.r) return null; const old = this.cam.clone(), pr = this.r.getPixelRatio(); const cw = this.w, ch = this.h, tgt = this.ctl.target.clone(), dist = this.dist, fr = this.framed, labs = this.labs; this.fly = null;
    this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.labs = []; this.framed = false; this.cam.updateProjectionMatrix(); this.frame(true); this.cam.lookAt(this.ctl.target); this.cam.updateMatrixWorld(); this.scene.background = new THREE.Color(bg); this.r.render(this.scene, this.cam); const u = document.createElement('canvas'); u.width = w; u.height = h; u.getContext('2d').drawImage(this.r.domElement, 0, 0);
    this.scene.background = null; this.r.setPixelRatio(pr); this.r.setSize(cw, ch, false); this.cam.copy(old); this.cam.updateProjectionMatrix(); this.ctl.target.copy(tgt); this.dist = dist; this.framed = fr; this.labs = labs; this.kick(); return u;
  }
  destroy() { this.dead = true; this.keyEl?.remove(); this.io.disconnect(); this.ro?.disconnect(); cancelAnimationFrame(this.raf); if (this.r) { this.ctl.dispose(); this.model?.traverse(m => m.geometry?.dispose()); this.scene.environment?.dispose(); this.r.dispose(); this.r.forceContextLoss(); } this.host.innerHTML = ''; }
}

// Exterior / Cutaway / Exploded / Drawing controls, shared by product pages and the configurator.
export function viewTools(box, viewer, { modes = ['Exterior', 'Cutaway', 'Exploded', 'Drawing'], start = 'Exterior' } = {}) {
  box.innerHTML = `<div class="seg" role="group" aria-label="View">${modes.map(m => `<button type="button" data-m="${esc(m)}" aria-pressed="${m === start}">${esc(m)}</button>`).join('')}</div><label class="range" hidden><span></span><input class="h" type="range" min="0" max="100" value="100"></label>`;
  const rg = box.querySelector('.range'), inp = rg.querySelector('input'); let mode = start;
  const run = m => { mode = m; box.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); const k = m === 'Cutaway' ? 'cut' : m === 'Exploded' ? 'explode' : null; rg.hidden = !k; if (k) rg.querySelector('span').textContent = k === 'cut' ? 'Open' : 'Separate'; inp.value = 100;
    viewer.setDrawing(m === 'Drawing'); viewer.o.dims = m === 'Drawing'; if (viewer.dimG && m !== 'Drawing') { viewer.scene.remove(viewer.dimG); viewer.dimG = null; } viewer.set('cut', m === 'Cutaway' ? 1 : 0); viewer.set('explode', m === 'Exploded' ? 1 : 0); if (viewer.o.labels !== null) viewer.setLabels(m === 'Cutaway' || m === 'Exploded' ? 'in' : m === 'Drawing' ? [] : 'out'); viewer.frame(true); };
  box.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b && viewer.r) run(b.dataset.m); });
  inp.addEventListener('input', () => viewer.set(mode === 'Cutaway' ? 'cut' : 'explode', inp.value / 100)); return { run, get mode() { return mode; } };
}
