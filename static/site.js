/* YAM PROJECTS: one fixed WebGL picture behind the page. Scrolling plays the film and
   raises the water line from one project's world to the next. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const base = document.body.dataset.base;

/* ---------- content ----------
   The projects themselves are in the page, written by tools/build.py from projects.json. */
const WORLDS = $$('.world').map(el => ({
  el, id: el.id, kind: el.dataset.kind, focus: +el.dataset.focus, accent: el.dataset.accent,
  shots: !!$('.rig', el), src: el.dataset.world && `${base}${el.dataset.world}.webp`,
}));
$$('.wordmark').forEach(p => { let n = 0; p.innerHTML = [...p.textContent].map(c => c === ' ' ? '<b class="gap"></b>' : `<b style="--i:${n++}">${c}</b>`).join(''); });
const lit = $('.light-up');
lit.innerHTML = lit.textContent.split(' ').map(w => `<span>${w}</span>`).join(' ');

/* ---------- menu ---------- */
const menu = $('.menu'), menuButton = $('.menu-button'), preview = $('.menu-preview');
menu.hidden = false;
const openLabel = $('.menu-label').textContent;
let returnFocus = false;
function openMenu(on) {
  if (on && !preview.children.length) preview.innerHTML = WORLDS.map(w => w.src ? `<img src="${w.src}" alt="">` : `<img src="${painted(w.accent).toDataURL('image/jpeg', .8)}" alt="">`).join('');
  document.documentElement.classList.toggle('menu-open', on);
  if (on && preview.children.length) [...preview.children].forEach((im, k) => im.classList.toggle('on', k === Math.max(0, rails.findIndex(a => a.classList.contains('on')))));
  menuButton.setAttribute('aria-expanded', on);
  $('.menu-label').textContent = on ? menuButton.dataset.closeLabel : openLabel;
  $('main').inert = on; $('.rail').inert = on;
  document.documentElement.style.overflow = on ? 'hidden' : '';
  if (!on && returnFocus) menuButton.focus({ preventScroll: true });
  returnFocus = false;
}
menuButton.onclick = () => openMenu(!document.documentElement.classList.contains('menu-open'));
addEventListener('keydown', e => { if (e.key === 'Escape' && document.documentElement.classList.contains('menu-open')) { returnFocus = true; openMenu(false); } });
$$('[data-close],.brand').forEach(a => a.addEventListener('click', () => openMenu(false)));
$$('.menu-list a').forEach((a, i) => {
  const show = () => [...preview.children].forEach((im, k) => im.classList.toggle('on', k === i));
  a.addEventListener('pointerenter', show); a.addEventListener('focus', show);
});

/* ---------- jumps ---------- */
$$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const t = $(a.getAttribute('href')); if (!t) return;
  e.preventDefault();
  let y = t.getBoundingClientRect().top + scrollY;
  if (a.closest('.rail')) y += (t.offsetHeight - innerHeight) * .62;
  scrollTo({ top: y, behavior: calm || Math.abs(y - scrollY) > innerHeight * 5 ? 'auto' : 'smooth' });
  if (a.closest('.skip')) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
}));

/* ---------- picture ---------- */
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uA,uB; uniform vec2 uRes; uniform vec4 uSizeA,uSizeB; // width, height, focus x, zoom
uniform float uTallA,uTallB; // on a tall screen a wide picture takes only the upper part
uniform float uLine,uTime,uSoftA,uSoftB,uDimA,uDimB,uLight; uniform vec2 uPan; uniform vec4 uDrop[10];
out vec4 o;
vec2 cover(vec2 uv,vec4 s,float tall){ uv.y/=tall; float r=(uRes.x/(uRes.y*tall))/(s.x/s.y); vec2 k=r>1.?vec2(1.,1./r):vec2(r,1.); vec2 f=vec2(s.z,.5); vec2 c=clamp(f,k*.5,1.-k*.5); return (uv-.5)*k/s.w+c+uPan*.012; }
// four soft reads in place of one: the picture stays sharp where it is a little larger than its file
vec3 sharp(sampler2D t,vec2 uv){
  vec2 z=vec2(textureSize(t,0)); if(max(length(dFdx(uv)*z),length(dFdy(uv)*z))>1.05) return texture(t,uv).rgb;
  vec2 p=uv*z-.5,f=fract(p),i=p-f+.5; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),m=w1+w2;
  vec2 a=(i-1.)/z,c=(i+w2/m)/z,d=(i+2.)/z;
  vec3 s=textureLod(t,c,0.).rgb*m.x*m.y+textureLod(t,vec2(c.x,a.y),0.).rgb*m.x*w0.y+textureLod(t,vec2(a.x,c.y),0.).rgb*w0.x*m.y+textureLod(t,vec2(d.x,c.y),0.).rgb*w3.x*m.y+textureLod(t,vec2(c.x,d.y),0.).rgb*m.x*w3.y;
  return max(s/(m.x*m.y+m.x*(w0.y+w3.y)+m.y*(w0.x+w3.x)),0.); }
float hash(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// dark water and night have steps in them that a file cannot keep apart: even them out
vec3 even(sampler2D t,vec2 uv,vec3 c){
  float q=hash(gl_FragCoord.xy)*6.2832; vec2 p=vec2(cos(q),sin(q))/uRes; vec3 s=vec3(0.),far=vec3(0.);
  for(int i=1;i<3;i++){ vec2 a=p*float(i)*7.,b=vec2(-a.y*uRes.y/uRes.x,a.x*uRes.x/uRes.y);
    vec3 e=textureLod(t,uv+a,0.).rgb,f=textureLod(t,uv-a,0.).rgb,g=textureLod(t,uv+b,0.).rgb,h=textureLod(t,uv-b,0.).rgb;
    s+=e+f+g+h; far=max(far,max(max(abs(e-c),abs(f-c)),max(abs(g-c),abs(h-c)))); }
  return mix(s/8.,c,smoothstep(.006,.014,max(far.r,max(far.g,far.b)))); }
vec3 pick(sampler2D t,vec2 uv,float b){
  if(b<.05) return even(t,uv,sharp(t,uv));
  vec2 p=b*3.2/uRes; vec3 c=textureLod(t,uv,b).rgb*2.;
  c+=textureLod(t,uv+p*vec2(1.,.6),b).rgb+textureLod(t,uv+p*vec2(-.6,1.),b).rgb+textureLod(t,uv+p*vec2(-1.,-.6),b).rgb+textureLod(t,uv+p*vec2(.6,-1.),b).rgb; return c/6.; }
vec3 fade(vec3 c,float y,float tall){ return tall>.99?c:mix(c,vec3(.02,.031,.043),smoothstep(.62,1.,y/tall)); }
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; uv.y=1.-uv.y; vec2 asp=vec2(uRes.x/uRes.y,1.);
  vec2 off=vec2(0.); float shine=0.;
  for(int i=0;i<10;i++){ vec4 d=uDrop[i]; if(d.w<=0.||d.z>3.) continue;
    vec2 v=(uv-d.xy)*asp; float r=length(v)+1e-4, front=d.z*.34;
    float ring=exp(-pow((r-front)*13.,2.))*exp(-d.z*1.7)*d.w; float w=sin((r-front)*95.)*ring;
    off+=v/r*w*.011; shine+=w*.05; }
  float live=smoothstep(0.,.06,uLine)*smoothstep(1.,.94,uLine);
  float wave=(sin(uv.x*7.+uTime*1.25)*.0075+sin(uv.x*17.-uTime*1.9)*.0032+sin(uv.x*41.+uTime*2.7)*.0011)*live;
  float s=uv.y-(uLine+wave)+off.y*2.;
  vec3 c;
  if(s<0.){
    c=fade(pick(uA,cover(uv+off,uSizeA,uTallA),uSoftA)*uDimA,uv.y,uTallA);
    c*=1.-.35*exp(s*70.)*live;
  } else {
    float near=exp(-s*9.)*live;
    vec2 bend=vec2(sin(uv.y*46.-uTime*2.2+uv.x*9.)*.010,-.055*exp(-s*22.)+sin(uv.x*30.+uTime*1.6)*.006)*near;
    c=fade(pick(uB,cover(uv+off+bend,uSizeB,uTallB),uSoftB)*uDimB,uv.y,uTallB);
    c+=vec3(.55,.66,.68)*(.05*exp(-s*26.))*live;
  }
  c+=vec3(.86,.94,.95)*(exp(-abs(s)*560.)*.62+exp(-abs(s)*90.)*.07)*live;
  c+=shine;
  c*=1.-.30*dot((uv-.5)*vec2(1.1,1.),(uv-.5)*vec2(1.1,1.))*2.;
  // less than one step of the screen: no grain to see, and no bands
  o=vec4(c*uLight+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`;
const stamp = new URL(document.currentScript.src).search; let canvas = $('#gl'), gl = null;
const letGo = () => { try { return !!sessionStorage.getItem('plain'); } catch { return true; } };
/* a screen with more light in it than white gets the film with its real highlights; every other one the usual way */
const bright = matchMedia('(dynamic-range:high)').matches && !calm && !!navigator.gpu && !letGo();
const plain = () => canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (!bright) gl = plain();
let U = {}, pictures = {}, hdr = null;
function program() {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, `#version 300 es
  void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i).name; U[u.replace('[0]', '')] = gl.getUniformLocation(p, u); }
  gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1);
}
function texture(source, w, h, mips, keep) {
  if (hdr) return hdr.texture(source, w, h, mips);
  const t = keep || { id: gl.createTexture() };
  t.w = w; t.h = h; gl.bindTexture(gl.TEXTURE_2D, t.id);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}
/* a project without a picture of its own gets a lit background in its colour */
function painted(accent) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 576;
  g.fillStyle = '#05080b'; g.fillRect(0, 0, 1024, 576);
  for (const [x, y, r, a] of [[330, 250, 520, '88'], [150, 520, 420, '3c'], [700, 60, 360, '2e']]) {
    const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, accent + a); s.addColorStop(1, accent + '00');
    g.fillStyle = s; g.fillRect(0, 0, 1024, 576);
  }
  return c;
}
const coming = new Set();
function stock(at) {
  WORLDS.forEach((w, i) => {
    const away = Math.abs(i - at), have = pictures[w.id];
    if (away > 4 && have) { if (hdr) have.id.destroy(); else gl.deleteTexture(have.id); delete pictures[w.id]; }
    if (away > 2 || have || coming.has(w.id)) return;
    if (!w.src) { const c = painted(w.accent); pictures[w.id] = texture(c, c.width, c.height, true); return; }
    coming.add(w.id);
    (canvas.width > 1700 ? loadPicture(w.src.replace('.webp', '-wide.webp')).catch(() => loadPicture(w.src)) : loadPicture(w.src)).then(im => im.decode().then(() => { pictures[w.id] = texture(im, im.width, im.height, true); }))
      .catch(() => { w.src = ''; }).finally(() => coming.delete(w.id));
  });
}
const loadPicture = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });

/* the film: seeks are merged, so a fast scroll never piles up */
const film = document.createElement('video');
Object.assign(film, { muted: true, playsInline: true, preload: 'auto' });
let filmReady = false, wanted = 0, filmTexture = null;
async function loadFilm() {
  const small = Math.min(innerWidth, innerHeight) < 700, large = !small && canvas.width > 1700;
  const poster = await loadPicture(base + 'film-poster.webp');
  filmTexture = texture(poster, poster.width, poster.height, false);
  if (calm) return;
  const blob = await (await fetch(base + (hdr ? (small ? 'film-hdr-small.mp4' : 'film-hdr.mp4') : small ? 'film-small.mp4' : large ? 'film-large.mp4' : 'film.mp4'))).blob();
  film.src = URL.createObjectURL(blob);
  await new Promise((ok, no) => { film.onloadeddata = ok; film.onerror = no; });
  film.onseeked = () => { paintFilm(); seek(); };
  filmReady = true; film.currentTime = .001;
  addEventListener('touchstart', () => film.play().then(() => film.pause()).catch(() => {}), { once: true, passive: true });
}
function paintFilm() { if (hdr) { hdr.film(film); return; } texture(film, film.videoWidth, film.videoHeight, false, filmTexture); }
function seek() { if (filmReady && !film.seeking && Math.abs(film.currentTime - wanted) > .02) film.currentTime = wanted; }

/* ---------- water drops under the pointer ---------- */
const drops = Array.from({ length: 10 }, () => ({ x: 0, y: 0, born: -99, force: 0 })); let nextDrop = 0, lastDrop = [-1, -1];
const pointer = { x: .5, y: .5, sx: .5, sy: .5 };
function drop(x, y, force) { Object.assign(drops[nextDrop++ % 10], { x: x / innerWidth, y: y / innerHeight, born: performance.now() / 1000, force }); }
if (!calm) {
  addEventListener('pointermove', e => {
    pointer.x = e.clientX / innerWidth; pointer.y = e.clientY / innerHeight;
    if (Math.hypot(e.clientX - lastDrop[0], e.clientY - lastDrop[1]) > 90) { lastDrop = [e.clientX, e.clientY]; drop(e.clientX, e.clientY, .55); }
  }, { passive: true });
  addEventListener('pointerdown', e => drop(e.clientX, e.clientY, 1.5), { passive: true });
}

/* pointer label over a project's screen, and buttons that lean towards the pointer */
if (fine && !calm) {
  const cursor = $('.cursor'); let cx = 0, cy = 0, tx = 0, ty = 0;
  addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; }, { passive: true });
  (function follow() { cx += (tx - cx) * .2; cy += (ty - cy) * .2; cursor.style.translate = `${cx}px ${cy}px`; requestAnimationFrame(follow); })();
  $$('.rig').forEach(r => { r.onpointerenter = () => cursor.classList.add('on'); r.onpointerleave = () => cursor.classList.remove('on'); });
  $$('.button,.go').forEach(b => {
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .18}px,${(e.clientY - r.top - r.height / 2) * .3}px)`; });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  });
}

/* ---------- one loop ---------- */
const parts = [{ el: $('.hero'), film: 1 }, ...WORLDS.map(w => ({ el: w.el, w })), { el: $('.about'), film: 1 }, { el: $('.end'), film: 1 }];
const heroMark = $$('.hero .wordmark b'), heroCopy = $('.hero-copy'), under = $$('.under span'), words = $$('span', lit), endMark = $$('.end .wordmark b'), rails = $$('.rail a');
let vh = innerHeight, tops = [], smooth = scrollY, light = 0, started = 0;
function measure() {
  vh = innerHeight; parts.forEach(p => { p.top = p.el.getBoundingClientRect().top + scrollY; p.h = p.el.offsetHeight; });
  const k = Math.min(devicePixelRatio || 1, 1.5), box = canvas.getBoundingClientRect(), max = 2560;
  const w = Math.min(max, Math.round(box.width * k)); canvas.width = w; canvas.height = Math.round(w * box.height / box.width);
  // where the film's horizon lies on this screen: the name sinks behind it
  $('.horizon').style.height = `${50 + 7.6 * Math.max(1, innerWidth / vh / (16 / 9))}%`;
  if (gl && !hdr) gl.viewport(0, 0, canvas.width, canvas.height);
}
const gone = p => clamp((scrollY - (p.top + p.h - vh)) / vh); // how far a part has already left the screen
const part = p => clamp((smooth - p.top) / Math.max(1, p.h - vh));
function look(p) {
  if (p.film) return { t: filmTexture, z: 1.03, f: .5, soft: 0, dim: p.el.id === 'about' ? .62 : 1 };
  const q = part(p), shown = ease(.14, .5, q);
  return { t: pictures[p.w.id], z: 1.16 - .1 * clamp((smooth - p.top + vh) / (p.h + vh)), f: p.w.focus, soft: p.w.shots ? shown * 3 : 0, dim: 1 - (p.w.shots ? shown * .42 : 0) };
}
function frame(ms) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const time = ms / 1000, y = scrollY;
  smooth += (y - smooth) * (calm ? 1 : .16); if (Math.abs(y - smooth) < .3) smooth = y;
  pointer.sx += (pointer.x - pointer.sx) * .06; pointer.sy += (pointer.y - pointer.sy) * .06;
  const mx = pointer.sx - .5, my = pointer.sy - .5;

  // opening
  const [hero] = parts, end = parts[parts.length - 1], h = part(hero);
  if (y < hero.h) {
    heroMark.forEach((b, i) => { const k = ease(.02 + i * .004, .25 + i * .004, h); b.style.transform = `translateY(${k * 48}vh)`; });
    const c = ease(.03, .2, h); heroCopy.style.transform = `translateY(${-c * 16}vh)`; heroCopy.style.opacity = 1 - c; heroCopy.inert = c > .8;
    under.forEach((s, i) => { const a = ease(.5 + i * .09, .66 + i * .09, h); s.style.opacity = a * (1 - ease(.2, .62, gone(hero))); s.style.transform = `translateY(${(1 - a) * 9}vh) scale(${.94 + a * .06})`; });
  }
  // worlds
  let active = -1;
  parts.forEach((p, i) => {
    if (!p.w) return;
    const near = y + vh > p.top - 50 && y < p.top + p.h + 50; if (!near) return;
    p.el.classList.toggle('on', y > p.top - vh * .45);
    if (y >= p.top - vh * .5 && y < p.top + p.h - vh * .5) active = i - 1;
    const q = part(p), k = calm ? 1 : ease(.1, .5, q), rig = p.rig ||= $('.rig', p.el);
    const phone = p.w.kind === 'phone'; (p.words ||= $('.words', p.el)).style.opacity = 1 - ease(.12, .5, gone(p));
    if (rig) rig.style.transform = `translate3d(0,${(1 - k) * 105}vh,${(1 - k) * -300}px) rotateX(${(1 - k) * 42 - my * 9}deg) rotateY(${(phone ? 17 : 13) - q * 9 + mx * 13}deg) rotateZ(${(1 - k) * -5}deg)`;
  });
  rails.forEach((a, i) => a.classList.toggle('on', i === active)); $('.rail').classList.toggle('off', active < 0);
  // about: the sentence lights up word by word
  const r = lit.getBoundingClientRect();
  if (r.top < vh && r.bottom > 0) { const k = clamp((vh * .86 - r.top) / (vh * .3 + r.height)); words.forEach((s, i) => s.style.setProperty('--o', calm ? 1 : .16 + .84 * clamp(k * words.length * 1.15 - i))); }
  if (y + vh > end.top) { const e = part(end); endMark.forEach((b, i) => { const k = calm ? 1 : ease(.25 + i * .025, .72 + i * .025, e); b.style.transform = `translateY(${(1 - k) * 110}%)`; }); }

  // film time: down in the opening, back up at the end
  const length = (film.duration || 12) - .08;
  wanted = y < hero.top + hero.h ? h * length : (1 - (y + vh > end.top ? part(end) : 0)) * length; seek();

  if (!(gl || hdr) || !filmTexture) return;
  let a = parts.findIndex(p => smooth < p.top + p.h - 1); if (a < 0) a = parts.length - 1;
  const A = parts[a], B = parts[a + 1] || A, line = (A.top + A.h - smooth) / vh;
  const la = look(A), lb = look(B);
  light = clamp((ms - started) / 1400);
  const tall = canvas.width / canvas.height < .8 ? .58 : 1, dimA = A.film && B.film ? la.dim + (lb.dim - la.dim) * clamp(1 - line) : la.dim;
  const now = {
    line: A.film && B.film ? 2 : line, time: calm ? 0 : time % 600, light: light * light * (3 - 2 * light), pan: [mx, my],
    tall: [A.film ? 1 : tall, B.film ? 1 : tall], soft: [la.soft, lb.soft], dim: [la.t ? dimA : 0, lb.t ? lb.dim : 0],
    size: [la, lb].map(l => { const t = l.t || filmTexture; return [t.w, t.h, l.f, l.z]; }), drops: drops.flatMap(d => [d.x, d.y, time - d.born, d.force]),
  };
  if (hdr) return hdr.draw(now, la.t || filmTexture, lb.t || filmTexture);
  [la, lb].forEach((l, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, (l.t || filmTexture).id); });
  gl.uniform4f(U.uSizeA, ...now.size[0]); gl.uniform4f(U.uSizeB, ...now.size[1]);
  gl.uniform1f(U.uTallA, now.tall[0]); gl.uniform1f(U.uTallB, now.tall[1]);
  gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform1f(U.uLine, now.line); gl.uniform1f(U.uTime, now.time);
  gl.uniform1f(U.uSoftA, now.soft[0]); gl.uniform1f(U.uSoftB, now.soft[1]);
  gl.uniform1f(U.uDimA, now.dim[0]); gl.uniform1f(U.uDimB, now.dim[1]); gl.uniform1f(U.uLight, now.light);
  gl.uniform2f(U.uPan, mx, my); gl.uniform4fv(U.uDrop, now.drops);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
measure(); addEventListener('resize', measure); new ResizeObserver(measure).observe($('main'));
function begin() {
  if (gl) program();
  loadFilm().catch(e => console.warn('film', e));
  let at = null;
  setInterval(() => { const i = parts.findIndex(p => scrollY < p.top + p.h - vh * .5), now = (i < 0 ? parts.length : i) - 1; if (now !== at || coming.size) stock(at = now); }, 200);
}
function without() {
  document.documentElement.classList.add('no-gl');
  WORLDS.forEach(w => { $('.stick', w.el).style.backgroundImage = `url(${w.src || painted(w.accent).toDataURL('image/jpeg', .8)})`; });
}
(async () => {
  if (bright) {
    try {
      hdr = await (await import(`./hdr.js${stamp}`)).start(canvas);
      // the graphics card let go: once more from the start, this time the usual way
      hdr.lost.then(() => { try { sessionStorage.setItem('plain', 1); location.reload(); } catch {} });
    } catch {
      // a canvas is given only once: the usual way takes a fresh one
      const fresh = canvas.cloneNode(); canvas.replaceWith(fresh); canvas = fresh; hdr = null; gl = plain(); measure();
    }
  }
  if (gl || hdr) begin(); else without();
  started = performance.now();
})();
requestAnimationFrame(frame);
