// Full-screen travel between orbit (+1), the surface (0) and the seabed (-1).
// One shader draws the three plates and everything between them: the waterline
// that climbs the lens on the way down, and the cloud deck on the way up.
import { calm, img } from './util.js';
const FS = `precision highp float;
uniform sampler2D E,O,S; uniform vec2 res,mouse; uniform float p,t,ar; varying vec2 v;
float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 q){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(q);q=mat2(1.6,1.2,-1.2,1.6)*q+7.;a*=.5;}return s;}
// o: how far a portrait plate sits above the bottom edge, so the product clears the buttons
vec2 cover(vec2 u,float o){float a=res.x/res.y;if(ar<1.){vec2 q=a>ar?vec2(u.x,1.-(1.-u.y)*ar/a):vec2(u.x,u.y*ar/a-o);return (q-.5)/1.035+.5+mouse;} vec2 c=u-.5;if(a>ar)c.y*=ar/a;else{c.x*=a/ar;c.x+=(1.-a/ar)*.42;}return c/1.035+.5+mouse;}
vec2 mir(vec2 u){return 1.-abs(1.-mod(u,2.));}
// portrait plates end below the top of a tall screen: fade their last rows into one even color instead of stretching them
vec3 T(sampler2D s,vec2 u,float o){vec2 c=cover(u,o);if(ar>=1.)return texture2D(s,mir(c)).rgb;vec3 q=texture2D(s,mir(vec2(c.x,min(c.y,.994)))).rgb;if(c.y<.86)return q;vec3 m=vec3(0.);for(int i=0;i<8;i++)m+=texture2D(s,vec2((float(i)+.5)*.125,.994)).rgb;return mix(q,m*.125,smoothstep(.86,.994,c.y));}
void main(){
 vec2 u=v; float A=res.x/res.y; vec3 c;
 if(p<=0.){
  float d=-p, m=d*(1.-d)*4.;
  float line=mix(-.12,1.14,d)+ (sin(u.x*A*3.1+t*1.3)*.018+sin(u.x*A*7.3-t*2.1)*.007+(n(vec2(u.x*A*5.,t*.9))-.5)*.05)*(.35+m);
  vec3 a=T(E,u+vec2(0.,-d*.22),.13);
  float under=line-u.y; // >0 below the surface
  vec2 w=vec2(sin(u.y*24.+t*2.2)+sin(u.x*17.-t*1.6),cos(u.x*21.+t*1.9))*.0042*(1.-d)*(.5+m);
  vec2 lens=vec2(0.,exp(-max(under,0.)*26.)*.09);
  vec3 b=T(O,u+vec2(0.,(1.-d)*.3)+w+lens,.04);
  b=mix(b,vec3(.05,.33,.42)*(.75+.6*u.y),(1.-d)*.6);
  if(d>.02){ // drifting particulate and slow shafts of light
   float sh=fbm(vec2((u.x+u.y*.35)*A*4.+t*.05,t*.07)); b+=vec3(.05,.16,.19)*smoothstep(.45,.85,sh)*pow(u.y,1.6)*.8;
   for(int i=0;i<3;i++){float k=float(i)+1.;vec2 g=vec2(u.x*A,u.y)*(9.+k*8.)+vec2(sin(t*.11+k)*.7,-t*.12*k*.5);vec2 q=floor(g);vec2 r=vec2(h(q+k),h(q+k*3.));float e=length(fract(g)-(.2+.6*r));b+=vec3(.55,.75,.78)*smoothstep(.055,.0,e)*step(.72,h(q+9.*k))*.22;}
  }
  float s=smoothstep(-.0022,.0022,under); c=mix(a,b,s);
  float men=exp(-abs(under)*150.)*smoothstep(0.,.06,d)*smoothstep(1.,.94,d);
  c=mix(c,vec3(.80,.93,.94),men*.55); c*=1.-.35*exp(-max(under,0.)*60.)*s*smoothstep(0.,.08,d)*(1.-smoothstep(.9,1.,d))*step(0.0035,under);
 } else {
  float e=p, rise=e*e*(3.-2.*e);
  vec2 q=u+vec2(0.,rise*1.05); vec3 a=q.y<.97?T(E,q,.13):T(E,vec2(u.x,.97),.13);
  vec3 sky=mix(a,mix(vec3(.30,.42,.60),vec3(.02,.05,.12),smoothstep(.2,.7,e)),smoothstep(.15,.5,e));
  vec3 b=T(S,u-vec2(0.,(1.-rise)*.55),.04);
  float cut=smoothstep(.52,.72,e); c=mix(sky,b,cut);
  float k=smoothstep(.06,.36,e)*(1.-smoothstep(.52,.86,e));
  vec2 g=vec2(u.x*A*1.5,u.y*1.5+e*7.); float f=fbm(g+fbm(g*1.7+t*.03)*.9); float cl=smoothstep(.62-.52*k,1.02-.52*k,f+.18*k);
  vec3 cc=mix(vec3(.55,.56,.62),vec3(.98,.93,.88),smoothstep(.3,.8,fbm(g*1.3+vec2(.0,.35)))); cc*=mix(.62,.9,u.x); c=mix(c,cc,cl*k);
 }
 c+= (h(gl_FragCoord.xy+fract(t))-.5)*.012; gl_FragColor=vec4(c,1.);
}`;
export function mountHero(root, onArrive) {
  const cv = root.querySelector('canvas'), plates = root.querySelector('.plates'), slider = root.querySelector('.travel input');
  let port, gl, prog, U, tex = {}, ready = 0, p = 0, target = 0, from = 0, t0 = 0, dur = 0, raf = 0, dead = false, vis = true, paused = calm(), T = 0, last = 0, mx = 0, my = 0, tx = 0, ty = 0;
  const names = { E: 'hero-earth', O: 'hero-ocean', S: 'hero-space' };
  const near = () => (p < -0.5 ? 'ocean' : p > 0.5 ? 'space' : 'earth');
  let cur = 'earth';
  const still = () => plates.querySelectorAll('img').forEach(i => i.classList.toggle('on', i.dataset.e === near()));
  const setPlates = () => { port = innerWidth / innerHeight < 0.8; plates.innerHTML = Object.entries(names).map(([k, n]) => `<img data-e="${{ E: 'earth', O: 'ocean', S: 'space' }[k]}" src="${img(n + (port ? '-p' : ''))}" alt="" decoding="async">`).join(''); still(); };
  setPlates();
  const initGL = () => {
    gl = cv.getContext('webgl', { antialias: false, powerPreference: 'high-performance' }); if (!gl) return false;
    const sh = (ty2, s) => { const o = gl.createShader(ty2); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
    U = k => gl.getUniformLocation(prog, k); return true;
  };
  const loadTex = () => {
    ready = 0; const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    Object.keys(names).forEach((k, i) => {
      const im = plates.querySelectorAll('img')[i], up = () => {
        if (dead || !im.isConnected || !im.naturalWidth) return; // a plate replaced after a turn of the screen no longer counts
        let src = im; if (im.naturalWidth > max) { src = document.createElement('canvas'); src.width = max; src.height = (max * im.naturalHeight) / im.naturalWidth; src.getContext('2d').drawImage(im, 0, 0, src.width, src.height); }
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, (tex[k] ||= gl.createTexture())); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
        for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
        gl.uniform1i(U(k), i); gl.uniform1f(U('ar'), im.naturalWidth / im.naturalHeight); if (++ready === 3) { cv.style.opacity = 1; kick(); }
      };
      im.complete ? up() : im.addEventListener('load', up, { once: true });
    });
  };
  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(cv.clientWidth * d), hh = Math.round(cv.clientHeight * d); if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; gl.viewport(0, 0, w, hh); } };
  const draw = () => { size(); gl.uniform2f(U('res'), cv.width, cv.height); gl.uniform2f(U('mouse'), mx, my); gl.uniform1f(U('p'), p); gl.uniform1f(U('t'), T); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const arrive = () => { const n = near(); if (n !== cur) { cur = n; onArrive(n); still(); } };
  function frame(now) {
    raf = 0; if (dead) return; const dt = Math.min(50, now - last || 16); last = now; let moving = false;
    if (dur) { const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; p = from + (target - from) * e; slider.value = p; if (k === 1) dur = 0; moving = true; arrive(); }
    if (!paused) { T += dt / 1000; mx += (tx - mx) * 0.05; my += (ty - my) * 0.05; }
    if (gl && ready === 3) draw(); if (vis && (moving || !paused)) kick();
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
  try { cv.style.opacity = 0; if (!calm() && initGL()) loadTex(); } catch (e) { gl = null; console.warn('Hero shader unavailable, using still images.', e); }
  const go = (v, ms) => { from = p; target = v; if (calm() || !gl) { p = v; dur = 0; slider.value = p; arrive(); still(); } else { dur = ms || 1500 + 900 * Math.abs(v - p); t0 = performance.now(); last = t0; } kick(); };
  slider.addEventListener('input', () => { dur = 0; p = +slider.value; if (Math.abs(p) < 0.03) p = 0; arrive(); still(); kick(); });
  // A released drag settles on the nearest environment, so the scene never parks between two.
  slider.addEventListener('change', () => { const v = Math.round(p); if (v !== p) go(v, 420); });
  // One key press travels one environment: the fine step is for pointer scrubbing only.
  slider.addEventListener('keydown', e => { const at = dur ? target : Math.round(p), v = { ArrowUp: at + 1, ArrowRight: at + 1, PageUp: at + 1, ArrowDown: at - 1, ArrowLeft: at - 1, PageDown: at - 1, Home: -1, End: 1 }[e.key]; if (v === undefined) return; e.preventDefault(); const to = Math.max(-1, Math.min(1, v)); if (to !== (dur ? target : p)) go(to); });
  const mv = e => { tx = (e.clientX / innerWidth - 0.5) * 0.012; ty = -(e.clientY / innerHeight - 0.5) * 0.008; }; root.addEventListener('pointermove', mv);
  const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis) { last = performance.now(); kick(); } }); io.observe(root);
  const rs = () => { const q = innerWidth / innerHeight < 0.8; if (q !== port) { setPlates(); if (gl) loadTex(); } kick(); }; addEventListener('resize', rs);
  return { go: e => go({ earth: 0, ocean: -1, space: 1 }[e]), pause(v) { paused = v; last = performance.now(); kick(); }, get paused() { return paused; }, destroy() { dead = true; cancelAnimationFrame(raf); io.disconnect(); removeEventListener('resize', rs); gl?.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
