import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const R = 46;
const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer:coarse)').matches ? 1.75 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = null;
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.5, 1200);
camera.position.set(0, 44, 130);
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .3, .6, .9); composer.addPass(bloom);
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.453))) * 43758.5453); }
    void main(){
      float d = abs(vUv.y - .45);
      float amt = smoothstep(.16, .6, d);
      vec3 col = vec3(0.0);
      float rot = hash(vUv * uRes) * 6.2831;
      vec2 asp = vec2(uRes.y / uRes.x, 1.0) * .014 * amt;
      for (int i = 0; i < 16; i++) { float fi = float(i); float r = sqrt((fi + .5) / 16.), a = fi * 2.39996 + rot; col += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * asp).rgb; }
      col /= 16.0;
      vec2 q = vUv - .5; col *= 1.0 - dot(q, q) * .5;
      col += (hash(vUv * uRes + fract(uTime * .001) * 100.0) - .5) * .02;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }` });
composer.addPass(fin); composer.addPass(new OutputPass());
const POSTP = new URLSearchParams(location.search).get('post');
let postOn = POSTP != null ? POSTP !== '0' : !matchMedia('(pointer:coarse)').matches;
// adaptive quality: if a phone can't hold a smooth frame rate, step down DPR then post FX
let fpsN = 0, fpsLast = performance.now(), qLevel = 0;
function fpsSample() {
  fpsN++;
  const t = performance.now();
  if (t - fpsLast < 2000) return;
  const fps = fpsN * 1000 / (t - fpsLast); fpsN = 0; fpsLast = t; window.__fps = Math.round(fps);
  if (!matchMedia('(pointer:coarse)').matches) return;
  if (fps < 42 && qLevel === 0) { qLevel = 1; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); composer.setSize(innerWidth, innerHeight); }
  else if (fps < 38 && qLevel === 1) { qLevel = 2; postOn = false; }
  else if (fps < 34 && qLevel === 2) { qLevel = 3; renderer.setPixelRatio(1); composer.setSize(innerWidth, innerHeight); }
}
addEventListener('keydown', (e) => { if (e.code === 'KeyP') postOn = !postOn; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); fin.uniforms.uRes.value.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
fin.uniforms.uRes.value.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());

// ---------- save, seed, modifiers
const SAVE_KEY = 'ember_save_v1';
const save = Object.assign({ shards: 0, up: { energy: 0, reach: 0, regen: 0 }, mods: [], runs: 0, bestTime: 0, bestStars: 0, codex: {} }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

// ---------- run autosave (same planet restores progress)
const RUN_KEY = 'garden-planet-run-v1';
let runSave = null;
function saveRun() {
  if (!started || !window.__ready) return;
  try {
    localStorage.setItem(RUN_KEY, JSON.stringify({
      seed0, daily, clock, tSim, sCell,
      M: Array.from(M, (v) => Math.round(v)), pond: Array.from(pond), pp: [...pondProg.entries()],
      plants: plants.map((p) => [p.cell, p.biome, p.stage, p.fit ? 1 : 0]),
      animals: animals.map((a) => [a.species, a.cell, a.follow ? 1 : 0, a.home, +a.scaleMul.toFixed(2)]),
      carry: carry.map((c) => [c.type, c.biome || null, c.species || null]),
      done: Q.filter((q) => q.done).map((q) => q.id), hinted: Q.filter((q) => q.hinted).map((q) => q.id), finished,
    }));
  } catch (e) {}
}
addEventListener('pagehide', saveRun);
const params = new URLSearchParams(location.search);
const daily = params.has('daily');
let seed;
if (params.has('seed')) seed = (+params.get('seed')) >>> 0;
else {
  const d0 = new Date(); seed = daily ? d0.getFullYear() * 10000 + (d0.getMonth() + 1) * 100 + d0.getDate() : (Date.now() >>> 0);
  if (!daily) { params.set('seed', String(seed)); try { history.replaceState(null, '', location.pathname + '?' + params); } catch (e) {} }
}
const seed0 = seed;
try { const d = JSON.parse(localStorage.getItem(RUN_KEY) || 'null'); if (d && d.seed0 === seed0 && !!d.daily === daily) runSave = d; } catch (e) {}
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const OFF = [rnd() * 9, rnd() * 9, rnd() * 9];
const noise = (p) => Math.sin(p.x * .21 + OFF[0]) * Math.cos(p.y * .17 - OFF[1]) * .5 + Math.sin(p.z * .25 + p.x * .11 + OFF[2]) * .35 + Math.sin((p.x + p.y + p.z) * .4) * .15;
const MODS = {
  wind: ['바람 변덕', '돌풍이 불규칙하게 몰아치고 바람 방향이 빨리 돈다'],
  wet: ['습한 행성', '땅이 젖어 시작한다. 불이 붙기 어렵다'],
  winter: ['겨울 행성', '더 춥고 얼음 지대가 곳곳에 있다'],
  forget: ['건망증 주민', '조건이 깨지면 진행도가 3배 빨리 줄어든다'],
  hazard: ['불조심', '불이 두 배 빨리 번지고 더 쉽게 붙는다'],
  shuffle: ['뒤섞인 마을', '심부름 장소가 섞인다'],
  frail: ['약한 불씨', '불씨 에너지가 1.5배 빨리 닳는다'],
};
const hasMod = (m) => save.mods.includes(m);
const modMult = 1 + save.mods.length * .25;
const MAXE = 100 + save.up.energy * 20;

const tmpC2 = new THREE.Color();
const ico = [];
{ const t = (1 + Math.sqrt(5)) / 2; const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]; v.forEach((a) => ico.push(new THREE.Vector3(...a).normalize())); }
// ---------- planet: cells = vertices of an icosphere
let geo = new THREE.IcosahedronGeometry(1, 30); geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
geo = mergeVertices(geo, 1e-4);
const N = geo.attributes.position.count;
const dirs = new Array(N), heights = new Float32Array(N), water = new Uint8Array(N), rawH = new Float32Array(N);
const pos = geo.attributes.position;
for (let i = 0; i < N; i++) {
  const d = new THREE.Vector3().fromBufferAttribute(pos, i).normalize(); dirs[i] = d;
  const p3 = d.clone().multiplyScalar(R); const n1 = noise(p3), n2 = noise(p3.clone().multiplyScalar(2.3).add(new THREE.Vector3(5, 1, 3)));
  let h = n1 * 3.1 + Math.max(0, n2) * 2.6 + n2 * .5; rawH[i] = h;
  const nearQuest = ico.some((q) => q.dot(d) > .96);
  if (h < -0.55 && !nearQuest) { water[i] = 1; h = -1.1; } else if (nearQuest) { h = Math.max(h, 0.2); rawH[i] = h; }
  heights[i] = h;
  const hv = Math.max(rawH[i], -1.8); pos.setXYZ(i, d.x * (R + hv), d.y * (R + hv), d.z * (R + hv));
}
// large-scale climate field for biome diversity (desert/jungle patches)
const clim = new Float32Array(N);
for (let i = 0; i < N; i++) clim[i] = noise(dirs[i].clone().multiplyScalar(R * .9).add(new THREE.Vector3(31, 7, 17)));
geo.computeVertexNormals();
const nbrSet = Array.from({ length: N }, () => new Set());
const idx = geo.index.array;
for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; nbrSet[a].add(b).add(c); nbrSet[b].add(a).add(c); nbrSet[c].add(a).add(b); }
const nbr = nbrSet.map((s) => [...s]);
const shore = new Uint8Array(N); for (let i = 0; i < N; i++) if (!water[i] && nbr[i].some((n) => water[n])) shore[i] = 1;
const sandW = new Float32Array(N);
{ const dist = new Int16Array(N).fill(-1); const bfs = [];
  for (let i = 0; i < N; i++) if (water[i]) { dist[i] = 0; bfs.push(i); }
  for (let hd = 0; hd < bfs.length; hd++) { const c0 = bfs[hd]; if (dist[c0] >= 4) continue; for (const n of nbr[c0]) if (dist[n] < 0) { dist[n] = dist[c0] + 1; bfs.push(n); } }
  for (let i = 0; i < N; i++) if (!water[i] && dist[i] > 0) sandW[i] = Math.max(0, 1 - (dist[i] - 1) / 2.5); }
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const H = new Float32Array(N).fill(hasMod('winter') ? 8 : 18), M = new Float32Array(N).fill(25), W = new Float32Array(N).fill(10);
const fuel = new Float32Array(N), ice = new Uint8Array(N), burn = new Float32Array(N), steam = new Float32Array(N);
for (let i = 0; i < N; i++) { const lat = Math.abs(dirs[i].y); H[i] = Math.max(2, (hasMod('winter') ? 12 : 26) - lat * 22); if (water[i]) { M[i] = 95; if (lat > .78) ice[i] = 1; continue; } M[i] = 20 + 25 * (noise(dirs[i].clone().multiplyScalar(R * 1.3)) + .5) + (hasMod('wet') ? 25 : 0); }
const pcol = new Float32Array(N * 3);
{ const base = new THREE.Color(0x8cc65c), wc = new THREE.Color(0x9fe0d8); for (let i = 0; i < N; i++) { const c = water[i] ? wc : base; pcol[i * 3] = c.r; pcol[i * 3 + 1] = c.g; pcol[i * 3 + 2] = c.b; } }
geo.setAttribute('color', new THREE.BufferAttribute(pcol, 3));
const planet = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
scene.add(planet);
// smooth terrain height (mizzle-style: no quantization, single welded mesh)
const qheight = (i) => heights[i];
// underwater depth (steps from land) for shore-to-deep color gradient
const wDepth = new Float32Array(N);
{ const dist = new Int16Array(N).fill(-1); const bfs = [];
  for (let i = 0; i < N; i++) if (!water[i]) { dist[i] = 0; bfs.push(i); }
  for (let hd = 0; hd < bfs.length; hd++) { const c0 = bfs[hd]; if (dist[c0] >= 6) continue; for (const nn of nbr[c0]) if (water[nn] && dist[nn] < 0) { dist[nn] = dist[c0] + 1; bfs.push(nn); } }
  for (let i = 0; i < N; i++) if (water[i]) wDepth[i] = dist[i] < 0 ? 6 : dist[i]; }
// ocean: transparent glossy sphere with gentle wobble (mizzle-style)
const oceanT = { value: 0 };
const omat = new THREE.MeshPhongMaterial({ color: 0x39b8dc, transparent: true, opacity: .68, shininess: 260, specular: 0x4a5a66 });
omat.onBeforeCompile = (sh) => { sh.uniforms.uT = oceanT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * (sin(position.x * 1.7 + uT * .0011) + sin(position.y * 2.3 + uT * .0009) + sin(position.z * 1.9 - uT * .0013)) * 0.12;'); };
const ocean = new THREE.Mesh(new THREE.SphereGeometry(R - .35, 96, 64), omat);
scene.add(ocean);
const nearest = (v) => { let b = 0, bd = -2; for (let i = 0; i < N; i++) { const d = dirs[i].dot(v); if (d > bd) { bd = d; b = i; } } return b; };
// speed up nearest with a coarse hint: walk from last cell
function walkNearest(v, start) { let c = start, best = dirs[c].dot(v); for (;;) { let moved = false; for (const n of nbr[c]) { const d = dirs[n].dot(v); if (d > best) { best = d; c = n; moved = true; } } if (!moved) return c; } }

const softTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// ---------- lights / sky
const hemi = new THREE.HemisphereLight(0xd4def5, 0x46405a, .9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2b0, 1.9); scene.add(sun);
const spiritLight = new THREE.PointLight(0xff8a3d, 30, 32, 1.6); scene.add(spiritLight);
const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 2400 }, () => 0).map(() => 0)), 3)), new THREE.PointsMaterial({ size: 2.2, color: 0xffffff, fog: false, sizeAttenuation: false, transparent: true, opacity: .9 }));
{ const arr = stars.geometry.attributes.position.array; for (let i = 0; i < 800; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(600); arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; } stars.geometry.setDrawRange(0, 800); }
scene.add(stars);
const nebula = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 } },
  vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `varying vec3 vp; uniform float t;
  float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
  float n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){ vec3 p = vp*2.2 + vec3(t*.004,0.,0.); float a = n(p)*.55 + n(p*2.1)*.3 + n(p*4.3)*.15; float b = n(p*1.3+7.);
   vec3 c = mix(vec3(.06,.03,.16), vec3(.35,.08,.42), smoothstep(.35,.8,a)); c = mix(c, vec3(.05,.2,.45), smoothstep(.4,.85,b)*.7); c += vec3(.5,.18,.1)*smoothstep(.62,.9,a)*.35;
   gl_FragColor = vec4(c,1.); }` }));
const SKY_DEAD = new THREE.Color(0x03040a), SKY_ALIVE = new THREE.Color(0x274a72);
scene.background = SKY_DEAD.clone();
const skyG = new THREE.Mesh(new THREE.SphereGeometry(820, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'varying vec3 vp; void main(){ float h = vp.y*.5+.5; vec3 c = mix(vec3(.05,.06,.15), vec3(.15,.13,.33), pow(h,1.3)); c += vec3(.09,.14,.26)*pow(clamp(1.-abs(vp.y+.15),0.,1.),3.)*.6; gl_FragColor = vec4(c,1.); }' }));
scene.add(skyG);
const atmo = new THREE.Mesh(new THREE.SphereGeometry(R + 5, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  vertexShader: 'varying vec3 vn; varying vec3 vv; void main(){ vn = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vv = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'varying vec3 vn; varying vec3 vv; void main(){ float f = pow(clamp(dot(-vn, vv),0.,1.), 2.2); gl_FragColor = vec4(vec3(.35,.55,1.0)*f*.9, f*.8); }' }));
scene.add(atmo);
const atmo2 = new THREE.Mesh(new THREE.SphereGeometry(R + 2.4, 48, 32), new THREE.ShaderMaterial({ side: THREE.FrontSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  vertexShader: 'varying vec3 vn; varying vec3 vv; void main(){ vn = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vv = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'varying vec3 vn; varying vec3 vv; void main(){ float f = pow(1.-clamp(dot(vn, vv),0.,1.), 4.); gl_FragColor = vec4(vec3(.5,.7,1.)*f*.18, f*.2); }' }));
scene.add(atmo2);
const auroraMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: { value: 0 }, k: { value: 1 } },
  vertexShader: 'varying vec2 vu; void main(){ vu = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'varying vec2 vu; uniform float t; uniform float k; void main(){ float a = smoothstep(0.,.25,vu.y)*(1.-smoothstep(.55,1.,vu.y)); float r = .55+.45*sin(vu.x*38.+t*.0016+sin(vu.x*9.+t*.0007)*2.); vec3 c = mix(vec3(.2,1.,.7), vec3(.6,.3,1.), vu.y); gl_FragColor = vec4(c*a*r*.55*k, a*r*min(1.,k)); }' });
for (let k = 0; k < 3; k++) { const g = new THREE.PlaneGeometry(1, 1, 64, 1); const p = g.attributes.position; const r0 = R + 10 + k * 3, lat = 1.05 + k * .06;
  for (let i = 0; i <= 64; i++) for (let j = 0; j < 2; j++) { const idx = j * 65 + i; const ang = (i / 64) * Math.PI * 1.5 + k; const rr = r0 + j * 20; const lt = lat + Math.sin(i * .4 + k) * .05; p.setXYZ(idx, Math.cos(ang) * Math.sin(lt) * rr, Math.cos(lt) * rr, Math.sin(ang) * Math.sin(lt) * rr); }
  }

// ---------- models
const loader = new GLTFLoader(); const cache = {};
const load = (n) => cache[n] || (cache[n] = new Promise((res) => loader.load(`./models/${n}.glb`, (g) => res(g.scene), undefined, () => res(null))));
async function place(name, cell, scale = 1, yaw = 0, lift = 0) {
  const src = await load(name); if (!src) return null;
  const o = src.clone(true);
  o.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.userData.base = m.material.color.clone(); } });
  const g = new THREE.Group(); g.add(o); o.scale.setScalar(scale); o.rotation.y = yaw;
  const d = dirs[cell]; g.position.copy(d).multiplyScalar(R + qheight(cell) + lift);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  scene.add(g); return g;
}
// procedural cactus for desert biomes (no GLB needed)
const cactusMat = new THREE.MeshStandardMaterial({ color: 0x4e9e4f, roughness: .9, flatShading: true });
function placeCactus(cell, scale, yaw) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.32, .4, 2.2, 7), cactusMat.clone()); body.position.y = 1.1;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.32, 7, 5), body.material); cap.position.y = 2.2; cap.scale.y = .7;
  const a1 = new THREE.Mesh(new THREE.CylinderGeometry(.16, .18, 1, 6), body.material); a1.position.set(.5, 1.35, 0); a1.rotation.z = -.9;
  const a2 = new THREE.Mesh(new THREE.CylinderGeometry(.14, .16, .85, 6), body.material); a2.position.set(-.46, 1.7, .1); a2.rotation.z = .9;
  g.add(body, cap, a1, a2); g.scale.setScalar(scale);
  const d = dirs[cell]; g.position.copy(d).multiplyScalar(R + qheight(cell));
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); g.rotateY(yaw);
  scene.add(g); return g;
}
const props = []; // {obj, cell}
const COLORS = { grass: new THREE.Color(0x5d8a45), dry: new THREE.Color(0x9a8a45), soil: new THREE.Color(0x6a5442), char: new THREE.Color(0x1d1613), ice: new THREE.Color(0xcfe8ff), wet: new THREE.Color(0x3f6f5f), lava: new THREE.Color(0xff5a1c) };

// ---------- quests at the 12 icosahedron vertices
// cond ranges: h, m, w [min,max]; hold seconds; requires: ids
const Q = [
  { id: 1, name: '아침 빵 굽기', model: 'stallRed', h: [55, 85], m: [0, 100], w: [0, 100], hold: 12, req: [], tip: '화덕 근처 열을 55 이상으로 12초' },
  { id: 2, name: '얼어붙은 우물 녹이기', model: 'fountainRound', h: [40, 100], m: [0, 100], w: [0, 100], hold: 6, req: [], frozen: true, tip: '우물 주변 얼음을 열로 녹이세요' },
  { id: 3, name: '젖은 장작 말리기', model: 'log_stack', h: [35, 70], m: [0, 18], w: [20, 100], hold: 10, req: [], wetStart: true, tip: '열과 바람으로 습기를 18 아래로' },
  { id: 4, name: '증기 세탁소', model: 'poles', h: [45, 80], m: [55, 100], w: [0, 100], hold: 8, req: [2], tip: '열 + 습기: 증기를 빨래줄 위로 (우물 해결 후)' },
  { id: 5, name: '온실 키우기', model: 'crops_leafsStageB', h: [38, 58], m: [50, 100], w: [0, 50], hold: 14, req: [4], tip: '따뜻하고 촉촉하게, 바람은 약하게' },
  { id: 6, name: '대장장이 불', model: 'chimney', h: [85, 100], m: [0, 40], w: [40, 100], hold: 8, req: [3], tip: '장작이 말라야 함. 열 85 이상 + 풀무질(바람)' },
  { id: 7, name: '눈사람 살리기', model: 'tree_pineSmallA', h: [0, 12], m: [0, 100], w: [0, 100], hold: 8, req: [], tip: '열 금지! E로 식히세요' },
  { id: 8, name: '낡은 풍차 돌리기', model: 'windmill', h: [0, 100], m: [0, 100], w: [55, 100], hold: 8, req: [], tip: 'Shift 돌풍을 계속 불어넣기' },
  { id: 9, name: '연날리기', model: 'bannerGreen', h: [50, 90], m: [0, 100], w: [45, 100], hold: 8, req: [8], tip: '열 기둥 + 바람 (풍차 해결 후)' },
  { id: 10, name: '불꽃놀이 준비', model: 'cart', h: [70, 100], m: [0, 30], w: [0, 35], hold: 6, req: [6], safe: true, tip: '화약통 점화. 주변이 불타면 실패 (대장장이 후)' },
  { id: 11, name: '얼음 호수 스케이트', model: 'lily_large', h: [0, 18], m: [45, 100], w: [0, 60], hold: 10, req: [7], tip: '얼음을 만들고 유지 (눈사람 해결 후)' },
  { id: 12, name: '마을 잔치 모닥불', model: 'campfire_logs', h: [75, 100], m: [0, 100], w: [0, 100], hold: 10, req: [1, 5, 10], tip: '1·5·10 해결 후 피날레' },
];
const perm = ico.map((_, i) => i); if (hasMod('shuffle')) for (let i = 11; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
const BONUS = ['fast', 'clean', 'frugal'];
const LIFE_NEED = .15, PLANT_NEED = 4;
Q.forEach((q, i) => { q.dir = ico[perm[i]]; q.bonus = BONUS[Math.floor(rnd() * 3)]; q.bonusOk = false; q.cell = nearest(q.dir); q.prog = 0; q.done = false; q.locked = false; q.cells = []; });
function cellsNear(c, depth) { const seen = new Set([c]); let f = [c]; for (let d = 0; d < depth; d++) { const nf = []; for (const x of f) for (const n of nbr[x]) if (!seen.has(n)) { seen.add(n); nf.push(n); } f = nf; } return [...seen]; }
Q.forEach((q) => { q.cells = cellsNear(q.cell, 5); });
setTimeout(() => Q.forEach((q) => { q.name = BIOME_KO[biomeOf(q.cell)] + ' 지역'; }), 0);
const reserved = new Set(Q.flatMap((q) => cellsNear(q.cell, 7)));
// initial conditions
Q.forEach((q) => {
  if (q.frozen) q.cells.forEach((c) => { ice[c] = 1; H[c] = 4; M[c] = 60; });
  if (q.id === 7 || q.id === 11) q.cells.forEach((c) => { H[c] = 42; M[c] = 55; });
  if (q.wetStart) q.cells.forEach((c) => { M[c] = 75; });
  if (q.id === 1 || q.id === 6 || q.id === 12) q.cells.forEach((c) => { H[c] = 20; });
});
if (hasMod('winter')) for (let i = 0; i < N; i++) if (noise(dirs[i].clone().multiplyScalar(R * 2.1)) > .38) { ice[i] = 1; H[i] = 4; M[i] = 60; }
const hearth = new Set([Q[0].cell, Q[5].cell, Q[11].cell]);

const visitMarks = [];
// ---------- decorations
const villagers = [];
const TREES = ['tree_default', 'tree_oak', 'tree_fat', 'tree_pineTallA', 'tree_pineRoundA'];
const DECO = ['rock_largeA', 'rock_tallA', 'rock_smallA', 'mushroom_redGroup', 'stump_round', 'plant_bush', 'flower_redA', 'flower_yellowA'];
async function populate() {
  // zone lamps
  for (const q of Q) {
    q.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex('!'), depthTest: true, depthWrite: false, transparent: true }));
    q.lamp.scale.set(4.6, 4.6, 1); q.lamp.position.copy(q.dir).multiplyScalar(R + 9); q.lamp.renderOrder = 10; scene.add(q.lamp);
    // ground ring showing the restoration area + pole from ground to the lamp
    { let rr = 0; for (const c of q.cells) rr = Math.max(rr, dirs[c].distanceTo(dirs[q.cell]) * R); rr = Math.max(4, rr * .8); q.ringR = rr;
      const gh = Math.max(heights[q.cell], .2); q.gh = gh;
      const ring = new THREE.Mesh(new THREE.RingGeometry(rr - .5, rr, 56), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }));
      const up = q.dir.clone(); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up); ring.position.copy(up).multiplyScalar(R + gh + 1.6); ring.renderOrder = 4; scene.add(ring); q.ring = ring;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: .5 }));
      pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); pole.position.copy(up).multiplyScalar(R + gh + 4); scene.add(pole); q.pole = pole; }
  }
  // remnant groves: 3 surviving pockets of life (seed sources), away from zone sites
  const gdirs = [0, 3, 7].map((i) => ico[i].clone().add(ico[(i + 1) % 12]).normalize());
  for (const gd of runSave ? [] : gdirs) {
    let gc = nearest(gd), tries = 0;
    while (reserved.has(gc) && tries++ < 5) gc = nbr[gc][0];
    const biome = biomeOf(gc);
    for (const c of cellsNear(gc, 3)) life[c] = 1;
    const spots = cellsNear(gc, 3).filter((c) => !water[c] && !plantAt.has(c) && !reserved.has(c)).slice(0, 6);
    for (const c of spots) { const p = await spawnPlant(c, biome, 2); if (p) { growVisual(p); M[c] = 70; } }
    // wild animals living in the remnant grove
    const sps = BIOME_ANIMALS[biome] || [];
    for (const sp of sps.slice(0, 2)) { const free = cellsNear(gc, 2).filter((c) => !water[c] && !plantAt.has(c)); if (free.length) await spawnAnimal(sp, free[(Math.random() * free.length) | 0]); }
  }
  // a few sea animals in open water
  for (const [sp] of runSave ? [] : [['shark'], ['clownfish'], ['clownfish']]) {
    for (let t = 0; t < 40; t++) { const c = (Math.random() * N) | 0; if (water[c]) { await spawnAnimal(sp, c); break; } }
  }
  // guarantee at least one big follow-animal somewhere on the planet
  if (!runSave && !animals.some((a) => a.size === 'big')) {
    for (let t = 0; t < 400; t++) {
      const c = (Math.random() * N) | 0;
      if (water[c] || pond[c] || plantAt.has(c) || reserved.has(c)) continue;
      const sps = (BIOME_ANIMALS[biomeOf(c)] || []).filter((sp) => ANIMAL_DEFS[sp][1] === 'big');
      if (sps.length) { await spawnAnimal(sps[(Math.random() * sps.length) | 0], c); break; }
    }
  }
}
function labelTex(txt) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e8741f'; x.strokeStyle = '#ffe6b0'; x.lineWidth = 8; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.stroke(); x.fill(); x.fillStyle = '#fff2d0'; x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 64, 70); return new THREE.CanvasTexture(c); }

const clouds = [];
{ const cm = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 1, flatShading: false, emissive: 0x20242c });
  for (let k = 0; k < 16; k++) { const g = new THREE.Group(); const n = 3 + Math.floor(rnd() * 3); for (let j = 0; j < n; j++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), cm); m.position.set((j - n / 2) * 1.3 + rnd() * .5, rnd() * .6, rnd() * 1.2); m.scale.setScalar(1.2 + rnd() * 1.1); g.add(m); }
    const d = new THREE.Vector3().randomDirection(); g.userData = { d, sp: (rnd() - .5) * .03, ax: new THREE.Vector3().randomDirection() }; g.position.copy(d).multiplyScalar(R + 17 + rnd() * 6); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); g.scale.setScalar(1.6); scene.add(g); clouds.push(g); } }
// ---------- spirit
const spirit = new THREE.Group();
const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 3), new THREE.MeshStandardMaterial({ color: 0x2a0e00, emissive: 0xff6a14, emissiveIntensity: 1.25, roughness: .55 }));
core.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.6, 2), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })));
const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 2), new THREE.MeshBasicMaterial({ color: 0xff5a1c, transparent: true, opacity: .1, depthWrite: false, blending: THREE.AdditiveBlending }));
const flames = []; const flameMat = (c, o) => new THREE.SpriteMaterial({ map: softTex, color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
for (let i = 0; i < 5; i++) { const f = new THREE.Sprite(flameMat(i % 2 ? 0xff7a2a : 0xffc24a, .7)); f.userData = { ph: Math.random() * 6, k: i }; spirit.add(f); flames.push(f); }
const eyeM = new THREE.MeshBasicMaterial({ color: 0x2a1000 }), shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 8), eyeM); e.position.set(sx * .62, .25, 1.35); e.scale.set(1, 1.35, .6); const sh = new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), shine); sh.position.set(sx * .62 + .08, .45, 1.5); spirit.add(e, sh); }
spirit.add(core, halo); spirit.scale.setScalar(1.6); scene.add(spirit);
// Quaternius Animated Wizard (CC0) as the player character; procedural core is the fallback until it loads
let wiz = null, mixer = null, curA = null, actT = 0, g_animN = -1; const clips = {};
new GLTFLoader().load('./models/wizard.glb', (g) => {
  const m = g.scene;
  m.traverse((x) => { if (x.isMesh) x.frustumCulled = false; });
  const bb = new THREE.Box3().setFromObject(m); const size = bb.getSize(new THREE.Vector3());
  m.scale.setScalar(3.4 / (size.y || 1));
  const bb2 = new THREE.Box3().setFromObject(m); m.position.y -= bb2.min.y;
  for (const ch of [...spirit.children]) ch.visible = false;
  spirit.add(m); wiz = m;
  mixer = new THREE.AnimationMixer(m);
  g_animN = g.animations.length;
  for (const c of g.animations) clips[c.name.split('|').pop()] = mixer.clipAction(c);
  playA('Idle');
}, undefined, (e) => { window.__wizErr = String(e && e.message || e); });
function playA(name, once = false) {
  if (!mixer || !clips[name]) return;
  if (curA === name && !once) return;
  const a = clips[name];
  a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.enabled = true;
  if (curA && clips[curA] && clips[curA] !== a) a.crossFadeFrom(clips[curA], .18, false);
  a.play(); curA = name;
  if (once) actT = a.getClip().duration * .92;
}
let sDir = new THREE.Vector3(0, 0, 1), sHead = new THREE.Vector3(0, 1, 0), sCell = nearest(sDir), energy = MAXE;

// ---------- particles
const PMAX = 900; const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 2.4, map: softTex, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(pts); const parts = [];
function emit(p, v, col, life) { if (parts.length >= PMAX) parts.shift(); parts.push({ p: p.clone(), v, c: col, life, max: life }); }
const tmpC = new THREE.Color();

// ---------- input
const keys = {}; addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyM') toggleMute(); if (e.code === 'Space') e.preventDefault(); }); addEventListener('keyup', (e) => { keys[e.code] = false; });
const touch = { x: 0, y: 0, A: false };
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) $('touch').style.display = 'block';
const joy = $('joy'), knob = joy.firstElementChild; let joyId = null;
joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); mv(e); });
joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) mv(e); });
joy.addEventListener('pointerup', () => { joyId = null; touch.x = touch.y = 0; knob.style.left = knob.style.top = '40px'; });
function mv(e) { orbit.on = false; const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - 60) / 50, y = (e.clientY - r.top - 60) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = -y; knob.style.left = 40 + x * 40 + 'px'; knob.style.top = 40 + y * 40 + 'px'; }
{ const b = $('bA'); b.addEventListener('pointerdown', () => { touch.A = true; }); ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, () => { touch.A = false; })); }

// ---------- free orbit camera: drag to rotate the planet view, wheel/pinch to zoom, movement keys / button / joystick returns to spirit-follow
const orbit = { on: false, yaw: 0, pitch: .5, dist: R + 70 };
const initOrbit = () => { const p = camera.position; orbit.dist = Math.max(R + 22, Math.min(R + 190, p.length())); orbit.yaw = Math.atan2(p.x, p.z); orbit.pitch = Math.asin(Math.max(-1, Math.min(1, p.y / p.length()))); };
const cvs = renderer.domElement; cvs.style.touchAction = 'none';
const ptrs = new Map(); let pinchD = 0;
cvs.addEventListener('pointerdown', (e) => { if (!started || !orbit.on) return; try { cvs.setPointerCapture(e.pointerId); } catch (err) {} ptrs.set(e.pointerId, [e.clientX, e.clientY]); });
cvs.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const [px, py] = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) { orbit.yaw -= (e.clientX - px) * .006; orbit.pitch = Math.max(-1.25, Math.min(1.25, orbit.pitch + (e.clientY - py) * .006)); }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinchD > 0 && d > 0) orbit.dist = Math.max(R + 22, Math.min(R + 190, orbit.dist * pinchD / d)); pinchD = d; }
});
const ptrEnd = (e) => { ptrs.delete(e.pointerId); pinchD = 0; };
cvs.addEventListener('pointerup', ptrEnd); cvs.addEventListener('pointercancel', ptrEnd);
cvs.addEventListener('wheel', (e) => { if (!started || !orbit.on) return; e.preventDefault(); orbit.dist = Math.max(R + 22, Math.min(R + 190, orbit.dist * (1 + e.deltaY * .0011))); }, { passive: false });
const exitOrbit = () => { orbit.on = false; };
addEventListener('keydown', (e) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(e.code)) exitOrbit(); });
const camBtn = $('cambtn');
const syncCamBtn = () => { camBtn.textContent = orbit.on ? '🔥 정령 시점' : '🌐 행성 돌려보기'; };
camBtn.addEventListener('click', () => { if (orbit.on) orbit.on = false; else { initOrbit(); orbit.on = true; } syncCamBtn(); });

// ---------- audio
let actx = null, muted = localStorage.getItem('gp-muted') === '1'; const aud = {};
function toggleMute() { muted = !muted; try { localStorage.setItem('gp-muted', muted ? '1' : '0'); } catch (e) {} if (actx) actx.suspend && (muted ? actx.suspend() : actx.resume()); const mb = document.getElementById('mbtn'); if (mb) mb.textContent = muted ? '🔇' : '🔊'; }
{ const mb = document.createElement('button'); mb.id = 'mbtn'; mb.textContent = muted ? '🔇' : '🔊';
  mb.style.cssText = 'position:fixed;top:64px;right:10px;z-index:6;font-size:16px;padding:6px 10px;border-radius:16px;border:1px solid #ffffff44;background:#1a1430cc;color:#fff;font-family:inherit';
  mb.onclick = (e) => { e.stopPropagation(); toggleMute(); }; document.body.appendChild(mb); }
async function initAudio() {
  actx = new (window.AudioContext || window.webkitAudioContext)();
  const mk = async (file, loop) => { const buf = await (await fetch(`./audio/${file}`)).arrayBuffer(); const ab = await actx.decodeAudioData(buf); const g = actx.createGain(); g.gain.value = 0; g.connect(actx.destination); const s = actx.createBufferSource(); s.buffer = ab; s.loop = loop; s.connect(g); s.start(); return { g, ab }; };
  try { aud.fire = await mk('fire.ogg', true); aud.wind = await mk('Wind.ogg', true); aud.rain = await mk('rain.ogg', true); const b = await (await fetch('./audio/fireball.wav')).arrayBuffer(); aud.fb = await actx.decodeAudioData(b); } catch (e) { console.warn('audio', e); }
}
let noiseBuf = null;
function stepSfx() {
  if (!actx || muted) return;
  if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate * .07, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); }
  const s = actx.createBufferSource(); s.buffer = noiseBuf;
  const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650 + Math.random() * 350; f.Q.value = 1.1;
  const g = actx.createGain(); g.gain.value = .1;
  s.connect(f); f.connect(g); g.connect(actx.destination); s.start();
}
function chirp(big) {
  if (!actx || muted) return;
  const t0 = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  const base = big ? 200 : 430;
  o.type = 'sine';
  o.frequency.setValueAtTime(base, t0);
  o.frequency.linearRampToValueAtTime(base * 1.6, t0 + .1);
  o.frequency.linearRampToValueAtTime(base * .9, t0 + .3);
  g.gain.setValueAtTime(.16, t0);
  g.gain.exponentialRampToValueAtTime(.001, t0 + .34);
  o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + .36);
}
function blip() { if (!actx || !aud.fb || muted) return; const s = actx.createBufferSource(), g = actx.createGain(); g.gain.value = .35; s.buffer = aud.fb; s.connect(g); g.connect(actx.destination); s.start(); }

// ---------- game state
let treesBurned = 0, energySpent = 0, started = false, tSim = 0, acc = 0, clock = 0, burningCount = 0, steamTotal = 0, finished = false, msgT = 0;
function say(t, d = 3) { const m = $('msg'); m.textContent = t; m.style.opacity = 1; msgT = d; }

// ---------- ending: soft glow + closing card
let ending = null;
let breedT = 0;
let saveT = 0;
let stepT = 0;
let glow = 0;
function startEnding(silent) {
  ending = { t: silent ? 99 : 0, card: !!silent };
  if (silent) { glow = 1; return; }
  say('🌸 12개 지역 모두 복원! 행성이 되살아났어요', 6);
  blip();
}
function showEndCard() {
  const m = Math.max(1, Math.round(clock / 60));
  $('ecStats').innerHTML = `⏱ 걸린 시간 약 ${m}분<br>🌱 지금 자라는 식물 ${plants.length}그루<br>🐾 정착한 동물 ${animals.length}마리`;
  $('endcard').style.display = 'flex';
}
$('ecKeep').onclick = () => { $('endcard').style.display = 'none'; };
const newPlanet = () => { try { localStorage.removeItem(RUN_KEY); } catch (e) {} location.href = location.pathname; };
$('ecNew').onclick = newPlanet;
$('newbtn').onclick = () => { saveRun(); location.reload(); };
let healT = 0, healFlowers = 0;
function updateEnding(dt) {
  if (!ending) return;
  ending.t += dt; glow = Math.min(1, glow + dt / 4);
  auroraMat.uniforms.k.value = 1 + glow * .5 + Math.min(.8, healFlowers / 60);
  if (ending.t < 8 && Math.random() < .6) { const d = new THREE.Vector3().randomDirection(); emit(d.clone().multiplyScalar(R + 4 + Math.random() * 6), d.clone().multiplyScalar(1.5 + Math.random() * 1.5), [1, .85 + Math.random() * .1, .6], 2.6); }
  if (ending.t > 4 && !ending.card) { ending.card = true; showEndCard(); }
  // healing mode: slow, gentle changes while the player wanders. fireflies drift over grown plants, new flowers open now and then
  if (plants.length && Math.random() < dt * 2.2) { const p = plants[(Math.random() * plants.length) | 0]; if (p.stage === 2) emit(dirs[p.cell].clone().multiplyScalar(R + qheight(p.cell) + 1.5 + Math.random() * 2), new THREE.Vector3().randomDirection().multiplyScalar(.6), [1, .95, .55], 3.2); }
  healT += dt;
  if (healT > 14 && healFlowers < 80) {
    healT = 0;
    for (let k = 0; k < 12; k++) { const c = (Math.random() * N) | 0; if (water[c] || pond[c] || plantAt.has(c) || biomeOf(c) === 'ocean') continue; healFlowers++; place(Math.random() < .5 ? 'flower_redA' : 'flower_yellowA', c, .9 + Math.random() * .5, Math.random() * 6); break; }
  }
}
const BONUS_TXT = { fast: '해금 후 90초 안에', clean: '나무를 태우지 않고', frugal: '불씨를 아껴서' };
// per-errand themed effects: w = while progressing (rate particles/sec), d = completion burst
const QFX = {
  1: { w: { col: [1, .75, .35], rate: 5, sp: 2, life: 1.0 }, d: { col: [1, .8, .4], n: 50 } },
  2: { w: { col: [.6, .8, 1], rate: 6, sp: 1.5, life: 1.2 }, d: { col: [.6, .85, 1], n: 60 } },
  3: { w: { col: [.85, .9, .95], rate: 5, sp: 2.5, life: 1.4 }, d: { col: [.9, .92, .95], n: 40 } },
  4: { w: { col: [.9, .92, .98], rate: 7, sp: 3.5, life: 1.6 }, d: { col: [.9, .95, 1], n: 50 } },
  5: { w: { col: [.5, .9, .4], rate: 4, sp: 1.2, life: 1.0 }, d: { col: [.55, .95, .45], n: 60 }, grow: true },
  6: { w: { col: [1, .55, .15], rate: 7, sp: 5, life: .7 }, d: { col: [1, .6, .2], n: 70 } },
  7: { w: { col: [.95, .97, 1], rate: 5, sp: .8, life: 2.0, fall: true }, d: { col: [.95, .97, 1], n: 60 } },
  8: { w: { col: [.7, .85, 1], rate: 6, sp: 6, life: .6, wind: true }, d: { col: [.7, .85, 1], n: 50 } },
  9: { w: { col: [1, .6, .75], rate: 5, sp: 4, life: 1.0 }, d: { col: [1, .65, .8], n: 60 } },
  10: { w: { col: [1, .5, .2], rate: 4, sp: 2, life: .8 }, d: { fireworks: true } },
  11: { w: { col: [.75, .9, 1], rate: 5, sp: 1, life: 1.4 }, d: { col: [.8, .92, 1], n: 50 } },
  12: { w: { col: [1, .6, .2], rate: 6, sp: 3, life: 1.2 }, d: { col: [1, .65, .25], n: 90 } },
};
function questBurst(q, fx) {
  const base = q.dir.clone().multiplyScalar(R + 4);
  if (fx.fireworks) { const cols = [[1, .4, .3], [.4, .8, 1], [1, .85, .3]]; for (let r = 0; r < 3; r++) for (let k = 0; k < 26; k++) emit(base, q.dir.clone().multiplyScalar(14 + r * 4).add(new THREE.Vector3().randomDirection().multiplyScalar(3 + r)), cols[r], 1.6 + r * .3); return; }
  for (let k = 0; k < fx.n; k++) emit(base, new THREE.Vector3().randomDirection().multiplyScalar(7).addScaledVector(q.dir, 6), fx.col.map((v) => v * (.7 + Math.random() * .5)), 1.4);
}
const windDir = new THREE.Vector3(1, 0, 0);

function sim(dt) {
  const nH = new Float32Array(H), nM = new Float32Array(M), nW = new Float32Array(W);
  burningCount = 0; steamTotal = 0;
  for (let i = 0; i < N; i++) {
    const ns = nbr[i]; let ah = 0, am = 0, aw = 0; for (const n of ns) { ah += H[n]; am += M[n]; aw += W[n]; } const k = ns.length;
    nH[i] += (ah / k - H[i]) * .35 * dt * 4 + (ice[i] ? (6 - H[i]) * .02 : ((hasMod('winter') ? 7 : 16) - H[i]) * .012) * dt * 4;
    nM[i] += (am / k - M[i]) * .25 * dt * 4;
    nW[i] += (aw / k - W[i]) * .45 * dt * 4 - W[i] * .25 * dt;
    // evaporation / steam
    if (H[i] > 55 && M[i] > 35) { const e = Math.min(M[i] - 30, 14 * dt); nM[i] -= e; nH[i] -= e * .5; steam[i] = Math.min(100, steam[i] + e * 2.4); }
    // steam drifts upward: cools into moisture on colder neighbours / when wind
    if (steam[i] > 0) { steam[i] -= 8 * dt; if (W[i] > 40 && steam[i] > 10) { const n = ns[(Math.random() * k) | 0]; const mv = Math.min(steam[i], 10 * dt); steam[i] -= mv; steam[n] = Math.min(100, steam[n] + mv); } if (H[i] < 35) { nM[i] += steam[i] * .05 * dt; } steamTotal += steam[i]; }
    // ice
    if (!ice[i] && H[i] < 12 && M[i] > 45) ice[i] = 1; else if (ice[i] && H[i] > 30) { ice[i] = 0; nM[i] += 10; }
    // fire
    if (fuel[i] > 0 && burn[i] <= 0 && H[i] > (hasMod('hazard') ? 60 : 70) && M[i] < 40) { burn[i] = 1; if (fuel[i] > 0) treesBurned++; }
    if (burn[i] > 0) {
      burningCount++; fuel[i] -= 14 * dt; nH[i] += 22 * dt; nM[i] -= 6 * dt;
      for (const n of ns) { const along = windDir.dot(dirs[n].clone().sub(dirs[i]).normalize()); if (fuel[n] > 0 && burn[n] <= 0) nH[n] += (5 + Math.max(0, along) * 10 + W[i] * .08) * (hasMod('hazard') ? 2 : 1) * dt; }
      if (M[i] > 60 || fuel[i] <= 0) { burn[i] = 0; if (fuel[i] <= 0) { fuel[i] = 0; burnedOut(i); } }
    }
    // charcoal cools but keeps scorch (fuel -1 flag) -- skip
    nH[i] = Math.max(0, Math.min(100, nH[i])); nM[i] = Math.max(0, Math.min(100, nM[i])); nW[i] = Math.max(0, Math.min(100, nW[i]));
  }
  H.set(nH); M.set(nM); W.set(nW);
}
const burned = new Uint8Array(N);
function burnedOut(i) { burned[i] = 1; for (const p of props) if (p.cell === i) p.obj.traverse((m) => { if (m.isMesh) { m.material.color.set(0x1d1613); } }); }

// ---------- eco restoration: carry loop, moisture, plants, life
const life = new Float32Array(N);          // 0 dead .. 1.2 lush (drives color)
const pond = new Uint8Array(N);            // player-made ponds (water source)
const pondProg = new Map();                // cell -> pours so far
const pondObjs = [];
function makePondDisc(cell) {
  const d = dirs[cell];
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 24), new THREE.MeshPhongMaterial({ color: 0x4fc3e8, transparent: true, opacity: .85, shininess: 200, specular: 0x4a5a66 }));
  disc.position.copy(d).multiplyScalar(R + qheight(cell) + .18); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
  scene.add(disc); pondObjs.push(disc);
}
const plants = [];                         // {cell, biome, stage 0|1|2, obj, t, healthy, seedT}
const plantAt = new Map();
const carry = [];                          // max 3: {type:'water'|'seed'|'plant', biome}
let prevA = false, lastEco = 0, lifeT = 0;
const BIOME_KO = { grass: '초원', jungle: '정글', snow: '설원', desert: '사막', rock: '바위' };
const SPECIES = {
  grass: [['tree_default', 3.2], ['tree_oak', 3.2], ['flower_redA', 2.4], ['plant_bush', 2.6], ['flower_yellowA', 2.4]],
  jungle: [['tree_fat', 3.4], ['treeHigh', 3.4], ['plant_bush', 2.6], ['mushroom_redGroup', 2.4]],
  snow: [['tree_pineTallA', 3.2], ['tree_pineRoundA', 3.2], ['tree_pineSmallA', 2.4]],
  desert: [['cactus', 2.6]],
  rock: [['mushroom_redGroup', 2.4], ['stump_round', 2.4]],
};
function biomeOf(i) {
  const lat = Math.abs(dirs[i].y), h = heights[i], cl = clim[i];
  if (lat + Math.max(0, h) * .035 > .6) return 'snow';
  if (h > 2.6) return 'rock';
  if (cl > .22) return 'jungle';
  if (cl < -.22) return 'desert';
  return 'grass';
}
async function spawnPlant(cell, biome, stage) {
  if (plantAt.has(cell)) return null;
  const sp = SPECIES[biome][Math.floor(rnd() * SPECIES[biome].length)];
  const obj = sp[0] === 'cactus' ? placeCactus(cell, sp[1] * .2, rnd() * 6) : await place(sp[0], cell, sp[1] * .2, rnd() * 6);
  if (!obj) return null;
  const p = { cell, biome, stage, obj, t: 0, healthy: true, fit: biomeOf(cell) === biome, pickT: stage === 2 ? 6 : 1e9, spreadT: 20, base: sp[1], species: sp[0] };
  plantAt.set(cell, p); plants.push(p);
  return p;
}
function growVisual(p) {
  const k = [.2, .55, 1][p.stage] * p.base * (p.fit ? 1.2 : .95);
  if (p.species === 'cactus') { p.obj.scale.setScalar(k); }
  else p.obj.children[0].scale.setScalar(k);
  const d = dirs[p.cell];
  for (let i = 0; i < 10; i++) emit(d.clone().multiplyScalar(R + qheight(p.cell) + 1.5), d.clone().multiplyScalar(2.5).add(new THREE.Vector3().randomDirection().multiplyScalar(1.5)), p.fit ? [.55, 1, .45] : [.6, .85, .4], p.fit ? 1.3 : 1.0);
}
// ---------- animals: wild herds in remnant groves; big = follow-toggle, small = carried
const ANIMAL_DEFS = {
  horse: [3.0, 'big', '말'], deer: [2.5, 'big', '사슴'], cow: [2.8, 'big', '소'],
  alpaca: [2.3, 'big', '알파카'], stag: [2.7, 'big', '순록'], bull: [2.6, 'big', '황소'],
  fox: [1.4, 'small', '여우'], husky: [1.5, 'small', '허스키'], wolf: [1.7, 'small', '늑대'],
  shark: [2.4, 'fish', '상어'], clownfish: [0.7, 'fish', '물고기'],
};
const BIOME_ANIMALS = {
  grass: ['horse', 'deer', 'cow'], jungle: ['fox'], snow: ['husky', 'wolf'],
  desert: ['alpaca'], rock: ['stag', 'bull'],
};
const animals = []; // {species, size, cell, dir, obj, mixer, clips, cur, follow, home, wanderDir, wanderT, swim}
const aGltf = {};
function loadGlbA(sp) {
  if (!aGltf[sp]) aGltf[sp] = new Promise((res) => new GLTFLoader().load('./models/animals/' + sp + '.glb', res, undefined, () => res(null)));
  return aGltf[sp];
}
async function spawnAnimal(sp, cell, scaleMul = 1) {
  const def = ANIMAL_DEFS[sp]; if (!def) return null;
  const g = await loadGlbA(sp); if (!g) return null;
  const obj = SkeletonUtils.clone(g.scene);
  obj.traverse((x) => { if (x.isMesh) x.frustumCulled = false; });
  const skBox = (o) => { o.updateMatrixWorld(true); o.traverse((x) => { if (x.isSkinnedMesh) x.skeleton.update(); }); return new THREE.Box3().expandByObject(o, true); };
  const bb = skBox(obj); const size = bb.getSize(new THREE.Vector3());
  const baseScale = def[0] / (size.y || 1);
  obj.scale.setScalar(baseScale * scaleMul);
  const bb2 = skBox(obj); obj.position.y -= bb2.min.y;
  const wrap = new THREE.Group(); wrap.add(obj); scene.add(wrap);
  const mixer = new THREE.AnimationMixer(obj); const clips = {};
  for (const c of g.animations) clips[c.name.split('|').pop()] = mixer.clipAction(c);
  const a = { species: sp, size: def[1], name: def[2], cell, dir: dirs[cell].clone(), obj: wrap, inner: obj, baseScale, scaleMul, mixer, clips, cur: null, follow: false, home: cell, wanderDir: null, wanderT: 2 + Math.random() * 4, swim: def[1] === 'fish', petT: 0, petCd: 0 };
  playAnim(a, 'Idle'); animals.push(a); placeAnimal(a, 0);
  return a;
}
function playAnim(a, name) {
  if (!a.clips[name] || a.cur === name) { if (!a.clips[name] && a.clips.Idle && a.cur !== 'Idle') name = 'Idle'; else if (a.cur === name || !a.clips[name]) return; }
  const nx = a.clips[name]; nx.reset(); nx.setLoop(THREE.LoopRepeat, Infinity); nx.enabled = true;
  if (a.cur && a.clips[a.cur] && a.clips[a.cur] !== nx) nx.crossFadeFrom(a.clips[a.cur], .25, false);
  nx.play(); a.cur = name;
}
function placeAnimal(a, dt) {
  a.cell = walkNearest(a.dir, a.cell);
  const alt = R + qheight(a.cell) + (a.swim ? -1.6 : .12);
  a.obj.position.copy(a.dir).multiplyScalar(alt);
  const want = (a.faceVec || a.moveVec || a.wanderDir || sHead).clone(); want.addScaledVector(a.dir, -want.dot(a.dir));
  if (want.lengthSq() < 1e-8) want.copy(sHead).addScaledVector(a.dir, -sHead.dot(a.dir));
  want.normalize();
  if (!a.hd) a.hd = want.clone();
  else { a.hd.addScaledVector(a.dir, -a.hd.dot(a.dir)); if (a.hd.lengthSq() < 1e-8) a.hd.copy(want); a.hd.normalize(); if (dt > 0) a.hd.lerp(want, Math.min(1, 5 * dt)); else a.hd.copy(want); a.hd.addScaledVector(a.dir, -a.hd.dot(a.dir)).normalize(); }
  const z = a.hd.clone();
  const x = new THREE.Vector3().crossVectors(a.dir, z).normalize(); const z2 = new THREE.Vector3().crossVectors(x, a.dir).normalize();
  a.obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, a.dir, z2));
}
function heartBurst(a, n = 8) {
  chirp(a.size === 'big');
  const p = a.dir.clone().multiplyScalar(R + qheight(a.cell) + 2.5);
  for (let i = 0; i < n; i++) emit(p, a.dir.clone().multiplyScalar(2.5).add(new THREE.Vector3().randomDirection().multiplyScalar(1.6)), [1, .42, .62], 1.3);
}
function updateAnimals(dt) {
  for (const a of animals) {
    a.mixer.update(dt);
    if (a.scaleMul < 1) { a.scaleMul = Math.min(1, a.scaleMul + dt / 120); a.inner.scale.setScalar(a.baseScale * a.scaleMul); }
    if (a.petCd > 0) a.petCd -= dt;
    let moving = false;
    if (a.follow) {
      const ang = a.dir.angleTo(sDir);
      if (ang > .12) {
        const axis = new THREE.Vector3().crossVectors(a.dir, sDir);
        if (axis.lengthSq() > 1e-6) { axis.normalize(); a.moveVec = sDir.clone().addScaledVector(a.dir, -sDir.dot(a.dir)).normalize(); a.dir.applyAxisAngle(axis, Math.min(ang, .55 * dt)); }
        moving = true;
      }
      if (ang <= .3) {
        for (const q of Q) {
          if (water[q.cell] || !q.cells.includes(a.cell)) continue;
          if (!(q.lifeAvg > LIFE_NEED * .8 || q.done)) continue;
          if ((BIOME_ANIMALS[biomeOf(q.cell)] || []).includes(a.species)) {
            a.follow = false; a.home = a.cell; heartBurst(a, 12);
            say('🐾 ' + a.name + '(이)가 ' + q.name + '에 정착했어요!', 2.5); blip();
            break;
          }
        }
      }
    } else if (a.swim) {
      a.wanderT -= dt;
      if (a.wanderT <= 0) {
        a.wanderT = 3 + Math.random() * 5;
        if (Math.random() < .7) { const opts = (nbr[a.cell] || []).filter((c) => water[c]); if (opts.length) a.wanderDir = dirs[opts[(Math.random() * opts.length) | 0]].clone(); } else a.wanderDir = null;
      }
      if (a.wanderDir) {
        const ang = a.dir.angleTo(a.wanderDir);
        if (ang > .01) { const axis = new THREE.Vector3().crossVectors(a.dir, a.wanderDir); if (axis.lengthSq() > 1e-6) { axis.normalize(); a.dir.applyAxisAngle(axis, Math.min(ang, .3 * dt)); } moving = true; } else a.wanderDir = null;
        if (!water[walkNearest(a.dir, a.cell)]) a.wanderDir = null;
      }
    } else {
      // land animals: idle (varied) -> pick a destination -> walk there -> idle; react to the player
      const pAng = a.dir.angleTo(sDir);
      a.faceVec = null;
      if (a.st === 'walk' && a.dest) {
        const ang = a.dir.angleTo(a.dest);
        const nxt = (() => { const ax = new THREE.Vector3().crossVectors(a.dir, a.dest); if (ax.lengthSq() < 1e-8) return null; ax.normalize(); const t = a.dir.clone().applyAxisAngle(ax, Math.min(ang, .02)); const c = walkNearest(t, a.cell); return (water[c] || pond[c]) ? null : ax; })();
        if (ang > (a.destStop || .012) && nxt) {
          a.moveVec = a.dest.clone().addScaledVector(a.dir, -a.dest.dot(a.dir)).normalize();
          a.dir.applyAxisAngle(nxt, Math.min(ang, (a.spd || .06) * dt)); moving = true;
        } else { a.st = 'idle'; a.dest = null; a.wanderT = 1 + Math.random() * 2.5; }
      } else {
        a.st = 'idle'; a.wanderT -= dt;
        if (pAng < .3) { a.faceVec = sDir.clone().addScaledVector(a.dir, -sDir.dot(a.dir)); }
        if (a.wanderT <= 0) {
          a.wanderT = 1.5 + Math.random() * 3;
          if (pAng < .3 && pAng > .07 && Math.random() < .45) { a.dest = sDir.clone(); a.destStop = .05; a.st = 'walk'; a.spd = a.size === 'big' ? .05 : .07; }
          else {
            const opts = cellsNear(a.cell, 5).filter((c) => !water[c] && !pond[c] && c !== a.cell && dirs[c].angleTo(dirs[a.home]) < .5);
            if (opts.length) { a.dest = dirs[opts[(Math.random() * opts.length) | 0]].clone(); a.destStop = .012; a.st = 'walk'; a.spd = (a.size === 'big' ? .045 : .06) * (.8 + Math.random() * .5); }
          }
        }
      }
    }
    placeAnimal(a, dt);
    if (!a.swim) {
      let want;
      if (moving) want = a.follow ? 'Gallop' : 'Walk';
      else {
        a.clipT = (a.clipT || 0) - dt;
        if (a.clipT <= 0 || !a.idleClip) { const r = Math.random(); const pool = ['Idle', 'Idle', 'Idle_2', 'Eating', 'Idle_Headlow', 'Idle_2_HeadLow'].filter((n) => a.clips[n]); a.idleClip = pool[(Math.random() * pool.length) | 0] || 'Idle'; a.clipT = 2.5 + Math.random() * 3.5; }
        want = a.idleClip;
      }
      playAnim(a, want); const act = a.clips[a.cur]; if (act) act.timeScale = a.cur === 'Walk' ? 1.15 : 1;
    } else { const sw = a.clips.Swim ? (moving ? 'Swim_Fast' : 'Swim') : (moving ? 'Swimming_Fast' : 'Swimming_Normal'); playAnim(a, sw); }
    if (!a.swim && !a.follow && Math.abs(speed) < .15 && 1 - a.dir.dot(sDir) < .0008) {
      a.petT += dt;
      if (a.petT > 2 && a.petCd <= 0) {
        a.petCd = 30; a.petT = 0; heartBurst(a);
        playAnim(a, a.clips.Jump ? 'Jump' : 'Idle');
        say('💗 ' + a.name + '(이)가 쓰다듬어줘서 좋아해요!', 2);
      }
    } else a.petT = 0;
  }
}
function nearestPickup() {
  const ring = cellsNear(sCell, 2);
  let y = null, m = null, w = false, yd = 1e9, md = 1e9, an = null, ad = 1e9;
  for (const p of plants) {
    const d = 1 - dirs[p.cell].dot(sDir);
    if (d > .0006) continue;
    if (p.stage < 2 && d < yd) { yd = d; y = p; }
    else if (p.stage === 2 && p.pickT <= 0 && d < md) { md = d; m = p; }
  }
  for (const a of animals) {
    if (a.swim) continue;
    const d = 1 - a.dir.dot(sDir);
    if (d < .0012 && d < ad) { ad = d; an = a; }
  }
  for (const c of ring) if (water[c] || pond[c]) { w = true; break; }
  if (an) return { kind: 'animal', a: an, label: '🐾 ' + an.name + (an.size === 'big' ? ' 작게 안아 가방에 담기' : ' 안아 들기') };
  if (y) return { kind: 'plant', p: y, label: '🌱 어린 ' + BIOME_KO[y.biome] + ' 식물 들기' };
  if (m) return { kind: 'seed', p: m, label: '🌰 씨앗 채집 (' + BIOME_KO[m.biome] + ')' };
  if (w) return { kind: 'water', label: '💧 물 퍼기' };
  return null;
}
// bag: water (max 5) and seeds/plants (max 5) are stored separately; one animal in arms
const BAG_W = 5, BAG_S = 5;
const cnt = () => ({ w: carry.filter((c) => c.type === 'water').length, s: carry.filter((c) => c.type === 'seed' || c.type === 'plant').length, a: carry.filter((c) => c.type === 'animal').length });
function canPick(pk) { const n = cnt(); if (pk.kind === 'water') return n.w < BAG_W; if (pk.kind === 'seed' || pk.kind === 'plant') return n.s < BAG_S; if (pk.kind === 'animal') return n.a < 1; return true; }
// an animal in the arms goes down first when this spot is inside a zone that still needs that kind of animal, or when no seed can be planted here
function animalFirstIdx() {
  const ai = carry.findIndex((c) => c.type === 'animal'); if (ai < 0 || water[sCell] || pond[sCell]) return -1;
  const q = Q.find((z) => !z.done && !z.animalOk && z.cells.includes(sCell));
  if (q && (BIOME_ANIMALS[biomeOf(q.cell)] || []).includes(carry[ai].species)) return ai;
  const n = cnt(); const wetOk = M[sCell] >= 35 || n.w > 0;
  if (!(n.s > 0 && !plantAt.has(sCell) && wetOk)) return ai;
  return -1;
}
// what will Space do right now? (drives both the action and the foot-disc color)
function decideAction() {
  const pk = nearestPickup(); const n = cnt();
  const wetOk = M[sCell] >= 35 || n.w > 0;
  const canPlantHere = n.s > 0 && !water[sCell] && !pond[sCell] && !plantAt.has(sCell) && wetOk;
  if (animalFirstIdx() >= 0 && !(pk && pk.kind === 'animal')) return { t: 'place', c: 0xf7a6d0, icon: '💗' };
  if (pk && canPick(pk)) {
    if (pk.kind === 'water' && n.w === 0) return { t: 'pick', pk, c: 0x7fd0ff, icon: '🔵' };
    if (canPlantHere && pk.kind === 'water') return { t: 'place', c: 0x9be37a, icon: '🟩' };
    const col = pk.kind === 'water' ? 0x7fd0ff : pk.kind === 'seed' ? 0xffc36b : pk.kind === 'plant' ? 0xffb08a : pk.kind === 'animal' ? 0xf7a6d0 : 0xc3a6f7;
    const icon = pk.kind === 'water' ? '🔵' : pk.kind === 'seed' || pk.kind === 'plant' ? '🟠' : pk.kind === 'animal' ? '💗' : '🟣';
    return { t: 'pick', pk, c: col, icon };
  }
  if (pk && !canPick(pk) && pk.kind === 'water' && !carry.length) return { t: 'none' };
  if (carry.length) {
    const it = carry.find((c) => c.type !== 'water') || carry[0];
    if (it.type === 'animal') return water[sCell] || pond[sCell] ? { t: 'place', c: 0xf29a8a, icon: '🔴' } : { t: 'place', c: 0xf7a6d0, icon: '💗' };
    if (it.type === 'water') return M[sCell] >= 60 && !water[sCell] && !pond[sCell] && heights[sCell] >= .9 ? { t: 'place', c: 0xf29a8a, icon: '🔴' } : { t: 'place', c: 0x5fe0c8, icon: '🟢' };
    if (!canPlantHere) return { t: 'place', c: 0xf29a8a, icon: '🔴' };
    return { t: 'place', c: biomeOf(sCell) === it.biome ? 0x9be37a : 0xe8e07a, icon: '🟩' };
  }
  return { t: 'none' };
}
function doAction() {
  const a = decideAction();
  if (a.t === 'pick') { pickupItem(a.pk); return; }
  if (a.t === 'place') { placeItem(); return; }
  say('가져갈 게 없어요. 물가·식물·씨앗 근처로 가 보세요', 2.5);
}
function pickupItem(pk) {
  if (pk.kind === 'follow') {
    pk.a.follow = !pk.a.follow;
    say(pk.a.follow ? '🐾 ' + pk.a.name + '(이)가 따라와요!' : '🐾 ' + pk.a.name + '(이)가 여기서 기다려요', 1.8);
    return;
  }
  playA('PickUp', true);
  if (pk.kind === 'animal') {
    const a = pk.a;
    carry.push({ type: 'animal', species: a.species, name: a.name, ref: a });
    animals.splice(animals.indexOf(a), 1); scene.remove(a.obj);
    say(a.size === 'big' ? '🐾 ' + a.name + '을(를) 작게 안아 가방에 담았어요' : '🐾 ' + a.name + '을(를) 안았어요', 1.8);
    return;
  }
  if (pk.kind === 'water') {
    carry.push({ type: 'water' }); say('💧 물을 담았어요 (물통 ' + cnt().w + '/' + BAG_W + ')', 1.6);
    emit(spirit.position, sDir.clone().multiplyScalar(3), [.4, .75, 1], .8);
  } else if (pk.kind === 'seed') {
    carry.push({ type: 'seed', biome: pk.p.biome }); pk.p.pickT = 22; say('🌰 씨앗을 채집했어요 (씨앗 주머니 ' + cnt().s + '/' + BAG_S + ')', 1.6);
  } else {
    const p = pk.p; carry.push({ type: 'plant', biome: p.biome });
    plantAt.delete(p.cell); plants.splice(plants.indexOf(p), 1); scene.remove(p.obj);
    say('🌱 식물을 담았어요 (씨앗 주머니 ' + cnt().s + '/' + BAG_S + ')', 1.6);
  }
}
// wet-spot rings: show where water was poured, fading as the soil dries
const wetRings = [];
function addWetRing(cell) { return;
  /* rings removed: wet soil is shown by ground color only */
  let r = wetRings.find((w) => w.cell === cell);
  if (!r) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1.4, 3.0, 28), new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 8; scene.add(m); r = { cell, m }; wetRings.push(r);
    if (wetRings.length > 30) { const o = wetRings.shift(); scene.remove(o.m); }
  }
  r.m.position.copy(dirs[cell]).multiplyScalar(R + qheight(cell) + .22);
  r.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dirs[cell]);
}
function updateWetRings(tm) { return;
  for (let i = wetRings.length - 1; i >= 0; i--) { const w = wetRings[i]; const f = (M[w.cell] - 34) / 50; if (f <= 0) { scene.remove(w.m); wetRings.splice(i, 1); continue; } w.m.material.opacity = Math.min(.9, f+.15) * (.75 + .25 * Math.sin(tm * .004)); }
}
// goal guide: what to do next + arrow to the target
const goalEl = document.createElement('div'); goalEl.id = 'goal'; goalEl.style.display = 'none'; goalEl.innerHTML = '<span id="garr">➤</span><span id="gtxt"></span>'; document.body.appendChild(goalEl);
function nearestCell(pred) { let best = -1, bd = -2; for (let i = 0; i < N; i++) { if (!pred(i)) continue; const d = dirs[i].dot(sDir); if (d > bd) { bd = d; best = i; } } return best; }
function guide() {
  let target = null, tname = '', step = '';
  const nz = Q.filter((q) => !q.done && q.req.every((id) => Q.find((x) => x.id === id).done)).sort((a, b) => b.dir.dot(sDir) - a.dir.dot(sDir))[0];
  const hasW = carry.some((c) => c.type === 'water'), hasP = carry.find((c) => c.type === 'seed' || c.type === 'plant'), hasA = carry.some((c) => c.type === 'animal');
  const dry = M[sCell] < 35 && !water[sCell] && !pond[sCell];
  const wetHere = M[sCell] >= 60 && !water[sCell] && !pond[sCell];
  const nearW = () => { const c = nearestCell((i) => water[i]); return c >= 0 ? dirs[c] : null; };
  const pk0 = started ? nearestPickup() : null;
  if (pk0 && pk0.kind === 'water' && !hasW) { return { target: null, tname: '', step: '💧 Space: 물 푸기 (물통 ' + cnt().w + '/' + BAG_W + ')' }; }
  if (visitMarks.length && !hasA && !hasP && !hasW) { const v = visitMarks[0]; return { target: v.a.dir, tname: v.a.name, step: '🐾 새 친구가 찾아왔어요! 화살표 쪽으로 가 보세요' }; }
  if (hasA) { target = nz ? nz.dir : null; tname = nz ? nz.name : ''; step = '🐾 동물을 ' + (nz ? '❗ ' + nz.name + ' 쪽' : '어울리는 지역') + '에 내려놓으세요 (Space)'; }
  else if (hasP) { if (dry && hasW) { step = '💧 Space: 물을 주며 심기'; }
  else if (dry) { const wc = nearestCell((i) => !water[i] && !pond[i] && M[i] >= 40); if (wc >= 0 && dirs[wc].dot(sDir) > .9) { target = dirs[wc]; tname = '젖은 땅'; step = '젖은 땅(어두운 색)에 심으세요'; } else { target = nearW(); tname = '물가'; step = '물이 필요해요: 물가에서 💧 푼 뒤 오세요 (💧 들고 Space = 물주며 심기)'; } } else { target = nz ? nz.dir : null; tname = nz ? nz.name : ''; step = '촉촉한 땅이에요. Space로 심으세요 (초록 원 = 딱 맞음)'; } }
  else if (hasW) { target = nz ? nz.dir : null; tname = nz ? nz.name : ''; step = wetHere ? '여긴 이미 젖었어요. 옆의 갈색 마른 땅으로 이동하세요' : dry ? '마른 땅이에요! Space로 💧 뿌리세요' : '❗ ' + (nz ? nz.name : '지역') + ' 쪽 갈색 마른 땅으로 가서 뿌리세요'; }
  else { const pk = started ? nearestPickup() : null; if (pk) { step = 'Space: ' + pk.label; } else { target = nearW(); tname = '물가'; step = plants.filter((p) => p.stage === 2).length >= 3 ? '🌳 다 자란 식물이 3그루 이상 모인 곳엔 동물이 찾아와요. 계속 심어 보세요' : '1) 파란 물가로 가서 💧 푸기 → 2) 씨앗 심기 → 3) 식물이 자라면 동물이 찾아와요'; } }
  return { target, tname, step };
}
const zinfoEl = document.createElement('div'); zinfoEl.id = 'zinfo'; zinfoEl.className = 'pill'; zinfoEl.style.display = 'none'; document.body.appendChild(zinfoEl);
function renderZone() {
  if (!started || finished) { zinfoEl.style.display = 'none'; return; }
  const open = Q.filter((q) => !q.done && !q.locked && q.req.every((id) => Q.find((x) => x.id === id).done)).sort((a, b) => b.dir.dot(sDir) - a.dir.dot(sDir))[0];
  if (!open) { zinfoEl.style.display = 'none'; return; }
  let m2 = 0; for (const c of open.cells) { const p = plantAt.get(c); if (p && p.stage === 2) m2 += p.fit ? 1 : .65; }
  const lf = Math.round((open.lifeAvg || 0) * 100), ln = Math.round(LIFE_NEED * 100), ang = Math.round(open.dir.angleTo(sDir) * R);
  const ok = (b) => (b ? '✅' : '⬜'); const inz = ang < (open.ringR || 6);
  zinfoEl.style.display = 'block';
  zinfoEl.innerHTML = '<b>📍 ' + open.name + '</b> ' + (inz ? '(구역 안)' : ang + 'm') + '<br>' + ok(m2 >= PLANT_NEED) + ' 🌳 다 자란 식물 ' + Math.floor(m2) + '/' + PLANT_NEED + '<br>' + ok(lf >= ln) + ' 🌱 생명도 ' + Math.min(lf, 99) + '/' + ln + '%<br>' + ok(!!open.animalOk) + ' 🐾 동물 ' + (open.animalOk ? 1 : 0) + '/1';
}
function renderGoal() {
  if (!started || finished) { goalEl.style.display = 'none'; return; }
  goalEl.style.display = 'flex';
  const g = guide(); const ic = curAct ? curAct.icon + ' ' : ''; $('gtxt').textContent = ic + g.step;
  const arr = $('garr');
  if (!g.target) { arr.style.display = 'none'; return g; }
  const ang = Math.acos(Math.max(-1, Math.min(1, g.target.dot(sDir)))) * R;
  if (ang < 9) { arr.style.display = 'none'; return g; }
  const a = g.target.clone().multiplyScalar(R + 4).project(camera), b = spirit.position.clone().project(camera);
  let dx = a.x - b.x, dy = a.y - b.y; if (a.z > 1) { dx = -dx; dy = -dy; }
  arr.style.display = 'inline-block'; arr.style.transform = 'rotate(' + (Math.atan2(dx, dy) * 180 / Math.PI - 90) + 'deg)';
  $('gtxt').textContent = ic + g.step + (g.tname ? ' · ' + g.tname + ' ' + Math.round(ang) + 'm' : '');
  return g;
}
function placeItem() {
  // context choice: dry soil -> water first; moist -> seed/plant first
  let idx = -1;
  idx = animalFirstIdx(); if (idx < 0) idx = carry.findIndex((c) => c.type !== 'water');
  if (idx < 0) idx = 0;
  const it = carry.splice(idx, 1)[0];
  playA('Spell1', true);
  if (it.type === 'animal') {
    if (water[sCell] || pond[sCell]) { carry.splice(idx, 0, it); say('물 속엔 못 내려놓아요', 1.8); return; }
    const a = it.ref;
    a.dir.copy(sDir); a.cell = sCell; a.home = sCell; a.follow = false; a.wanderDir = null;
    animals.push(a); scene.add(a.obj); placeAnimal(a, 0); playAnim(a, 'Idle');
    const fit = BIOME_ANIMALS[biomeOf(sCell)] && BIOME_ANIMALS[biomeOf(sCell)].includes(a.species);
    say(fit ? '🐾 ' + it.name + '(이)가 새 집에 정착했어요!' : '🐾 ' + it.name + '을(를) 내려놓았어요 (원래 서식지: ' + ({ grass: '초원', jungle: '정글', snow: '설원', desert: '사막', rock: '바위' })[Object.keys(BIOME_ANIMALS).find((b) => BIOME_ANIMALS[b].includes(a.species))] + ')', 2.2);
    return;
  }
  if (it.type === 'water') {
    const wetNow = M[sCell] >= 60 && !water[sCell] && !pond[sCell];
    const pondOk = !water[sCell] && !pond[sCell] && heights[sCell] < .9;
    if (wetNow && !pondOk) { carry.splice(idx, 0, it); addWetRing(sCell); say('💧 여긴 이미 촉촉해요 (물은 그대로 있어요). 갈색 마른 땅으로 옮겨 뿌리거나 씨앗을 심으세요', 3); return; }
    addWetRing(sCell);
    for (const c of cellsNear(sCell, 3)) M[c] = Math.min(90, M[c] + 60);
    M[sCell] = 90;
    for (let k = 0; k < 14; k++) emit(dirs[sCell].clone().multiplyScalar(R + qheight(sCell) + 2), dirs[sCell].clone().multiplyScalar(3).add(new THREE.Vector3().randomDirection().multiplyScalar(2)), [.45, .8, 1], .9);
    if (!water[sCell] && !pond[sCell] && heights[sCell] < .9) {
      const n = (pondProg.get(sCell) || 0) + 1; pondProg.set(sCell, n);
      if (n >= 4) {
        pond[sCell] = 1; M[sCell] = 90;
        makePondDisc(sCell); say('⛲ 연못이 생겼어요!', 2.5);
      } else say('💧 흠뻑 젖었어요 (' + n + '/4 → 연못)', 1.8);
    } else say('💧 땅이 촉촉해졌어요', 1.6);
    return;
  }
  // planting
  if (water[sCell] || pond[sCell]) { carry.unshift(it); say('물 위엔 못 심어요', 1.8); return; }
  if (plantAt.has(sCell)) { carry.unshift(it); say('여긴 이미 심어져 있어요', 1.8); return; }
  let autoW = false;
  if (M[sCell] < 35) {
    const wi = carry.findIndex((c) => c.type === 'water');
    if (wi < 0) { carry.unshift(it); say('💧 마른 땅이에요. 물을 먼저 푸거나 젖은 땅(어두운 색)에 심으세요', 2.4); return; }
    carry.splice(wi, 1); autoW = true;
    for (const c of cellsNear(sCell, 3)) M[c] = Math.min(90, M[c] + 60);
    M[sCell] = 90;
    for (let k = 0; k < 14; k++) emit(dirs[sCell].clone().multiplyScalar(R + qheight(sCell) + 2), dirs[sCell].clone().multiplyScalar(3).add(new THREE.Vector3().randomDirection().multiplyScalar(2)), [.45, .8, 1], .9);
  }
  const stage = it.type === 'plant' ? 1 : 0;
  spawnPlant(sCell, it.biome, stage).then((p) => { if (p) { growVisual(p); if (!p.fit) say((autoW ? '💧 물을 주며 ' : '🌿 ') + BIOME_KO[it.biome] + ' 식물을 심었어요. 어울리는 땅(초록 원)에서는 더 크고 예쁘게 자라요', 3); else say((autoW ? '💧 물을 주며 ' : '🌱 ') + BIOME_KO[it.biome] + ' 씨앗을 심었어요', 1.8); } });
}
function updateEco(dt) {
  // moisture relaxes toward dry baseline (except open water / ponds)
  for (let i = 0; i < N; i++) { if (water[i] || pond[i]) continue; const base = 12 + clim[i] * 8; M[i] += (base - M[i]) * .0007; }
  // growth + spread
  for (const p of plants) {
    p.t += dt;
    if (p.healthy && M[p.cell] > 30) {
      if (p.stage < 2 && p.t * (p.fit ? 1.4 : 1) > (p.stage ? 16 : 11)) { p.stage++; p.t = 0; growVisual(p); if (p.stage === 2) p.pickT = 6; }
    }
    if (p.stage === 2) {
      if (p.pickT > 0) p.pickT -= dt;
      if (p.healthy) {
        p.spreadT -= dt;
        if (p.spreadT <= 0) {
          p.spreadT = 25;
          const opts = cellsNear(p.cell, 2).filter((c) => !water[c] && !pond[c] && !plantAt.has(c) && M[c] > 35);
          if (opts.length) spawnPlant(opts[(Math.random() * opts.length) | 0], p.biome, 0).then((q) => q && growVisual(q));
        }
      }
    }
  }
  // life field from moisture + plants
  lifeT += dt;
  if (lifeT > .3) {
    lifeT = 0;
    for (let i = 0; i < N; i++) life[i] = water[i] ? 1 : M[i] > 45 ? .32 : M[i] > 30 ? .16 : 0;
    for (const p of plants) {
      const w = [.25, .5, .8][p.stage] * (p.fit ? 1 : .7);
      life[p.cell] += w;
      for (const n of nbr[p.cell]) life[n] += w * .45;
    }
    for (let i = 0; i < N; i++) life[i] = Math.min(1.2, life[i]);
  }
  // zones
  for (const q of Q) {
    if (q.done) continue;
    let m2 = 0, lf = 0, n2 = 0;
    for (const c of q.cells) { lf += Math.min(1, life[c]); n2++; const p = plantAt.get(c); if (p && p.stage === 2) m2 += p.fit ? 1 : .65; }
    q.lifeAvg = lf / n2;
    const zb = biomeOf(q.cell);
    q.animalOk = water[q.cell] ? true : animals.some((a) => q.cells.includes(a.cell) && !a.swim && (BIOME_ANIMALS[zb] || []).includes(a.species));
    if (m2 >= PLANT_NEED && q.lifeAvg > LIFE_NEED && !q.animalOk && !q.hinted) { q.hinted = true; say('🐾 ' + q.name + '에 어울리는 동물을 데려와 정착시켜 주세요', 3.5); }
    if (q.lamp) { const wantPaw = q.hinted && !q.animalOk && !q.done; if (!!q.pawLamp !== wantPaw) { q.pawLamp = wantPaw; q.lamp.material.map = labelTex(wantPaw ? '🐾' : '!'); q.lamp.material.needsUpdate = true; } }
    if (m2 >= PLANT_NEED && q.lifeAvg > LIFE_NEED && q.animalOk) {
      q.done = true; say(`🌸 ${q.name} 복원!`, 3); blip();
      for (let k = 0; k < 6; k++) { const c = q.cells[(Math.random() * q.cells.length) | 0]; if (water[c] || pond[c] || plantAt.has(c)) continue; place(Math.random() < .5 ? 'flower_redA' : 'flower_yellowA', c, .9 + Math.random() * .5, Math.random() * 6); }
      questBurst(q, { n: 70, col: [.5, .95, .5] });
      const nd = Q.filter((z) => z.done).length;
      if (nd === 12 && !finished) { finished = true; startEnding(); saveRun(); }
    }
  }
  // wild visitors: a native animal is drawn to a cluster of grown plants that has no animal nearby
  arriveT += dt;
  if (arriveT > 20 && started) {
    arriveT = 0;
    const needy = Q.filter((q) => !q.done && q.hinted && !q.animalOk && !water[q.cell]);
    if (animals.length < 30 || needy.length) {
      let cands = [];
      for (const p of plants) {
        if (p.stage < 2 || !BIOME_ANIMALS[biomeOf(p.cell)]) continue;
        const near = cellsNear(p.cell, 3);
        let mature = 0; for (const c of near) { const q2 = plantAt.get(c); if (q2 && q2.stage === 2) mature++; }
        if (mature < 3) continue;
        const wide = cellsNear(p.cell, 5);
        if (animals.some((a) => !a.swim && wide.includes(a.cell) && BIOME_ANIMALS[biomeOf(p.cell)].includes(a.species))) continue;
        cands.push(p);
      }
      const inNeed = (c) => needy.some((q) => q.cells.includes(c.cell)) ? 0 : 1;
      if (animals.length >= 30) cands = cands.filter((c) => inNeed(c) === 0);
      if (cands.length) {
        cands.sort((x, y) => (inNeed(x) - inNeed(y)) || (dirs[x.cell].angleTo(sDir) - dirs[y.cell].angleTo(sDir)));
        const p = cands[0];
        const spList = BIOME_ANIMALS[biomeOf(p.cell)]; const sp = spList[(Math.random() * spList.length) | 0];
        const free = cellsNear(p.cell, 3).filter((c) => !water[c] && !pond[c] && !plantAt.has(c) && !nbr[c].some((n) => plantAt.has(n)));
        if (!free.length) free.push(...cellsNear(p.cell, 3).filter((c) => !water[c] && !pond[c] && !plantAt.has(c)));
        if (free.length) spawnAnimal(sp, free[(Math.random() * free.length) | 0], 1.2).then((a) => { if (a) { heartBurst(a, 14); const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex('🐾'), depthTest: false, depthWrite: false, transparent: true })); mk.scale.set(1.3, 1.3, 1); mk.renderOrder = 12; scene.add(mk); const halo = new THREE.Mesh(new THREE.CircleGeometry(2.2, 28), new THREE.MeshBasicMaterial({ color: 0xff9ec8, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide })); halo.renderOrder = 5; scene.add(halo); visitMarks.push({ a, mk, halo, t: 40 }); say('🐾 숲 소리에 이끌려 ' + a.name + '(이)가 찾아왔어요! 머리 위 🐾 표시를 찾아보세요', 5); } });
      }
    }
  }
  // settled pairs in thriving zones occasionally raise a baby
  breedT += dt;
  if (breedT > 45) {
    breedT = 0;
    if (animals.length < 26) {
      for (const q of Q) {
        if (water[q.cell] || !(q.done || q.lifeAvg > LIFE_NEED)) continue;
        const zb = biomeOf(q.cell);
        const here = animals.filter((a) => !a.swim && q.cells.includes(a.cell));
        for (const sp of BIOME_ANIMALS[zb] || []) {
          const same = here.filter((a) => a.species === sp);
          if (same.length >= 2 && here.length < 4 && Math.random() < .5) {
            const c = same[0].cell;
            spawnAnimal(sp, c, .5).then((b) => { if (b) { heartBurst(b, 10); say('🐣 아기 ' + b.name + '(이)가 태어났어요!', 2.5); } });
            return;
          }
        }
      }
    }
  }
}
function renderHud() {
  const nd = Q.filter((q) => q.done).length;
  $('hearts').title = '복원한 지역 수 (탭하면 목록)'; $('hearts').innerHTML = '<small style="opacity:.85;letter-spacing:0">복원 지역</small> ' + Q.map((q) => `<span class="h ${q.done ? 'on' : ''}">♥</span>`).join('') + ` <small style="opacity:.8;letter-spacing:0">${nd}/12</small>`;
  const lst = $('list');
  if (lst.style.display === 'block') lst.innerHTML = Q.map((q) => `<div class="${q.done ? 'done' : 'on'}">${q.id}. ${q.name} ${q.done ? '✔' : Math.round((q.lifeAvg || 0) * 100) + '%'}${q.animalOk ? ' 🐾' : ''}</div>`).join('');
  const card = $('card');
  const hint = guide().step;
  card.style.display = 'block';
  card.innerHTML = `<b>🌱 생태계 복원 ${Math.round(lastEco * 100)}%</b><div class="pb"><i style="width:${Math.round(lastEco * 100)}%"></i></div><small>${hint}</small><small>복원된 지역 ${nd}/12</small>`;
}
// planting ghost preview: green = perfect biome, yellow = plantable but wrong biome, red = cannot plant here
const ghost = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide }));
ghost.visible = false; ghost.scale.setScalar(1.4); ghost.renderOrder = 9; scene.add(ghost);
let nearQ = null, curAct = null, arriveT = 0;

const CL = { sea: new THREE.Color(0x33b5d6), shallow: new THREE.Color(0x9fe0d8), foam: new THREE.Color(0xeafbff), deep: new THREE.Color(0x175e86), sand: new THREE.Color(0xe8d79c), desert: new THREE.Color(0xdfa94f), jungle: new THREE.Color(0x2e7d3f), soil: new THREE.Color(0xc9ad74), grass: new THREE.Color(0x8cc65c), forest: new THREE.Color(0x679c50), rock: new THREE.Color(0x8b8578), snow: new THREE.Color(0xfbfdff), ice: new THREE.Color(0xbfdfe9), lava: new THREE.Color(0xff6a24), glow: new THREE.Color(0xffb060), char: new THREE.Color(0x2a2220), wet: new THREE.Color(0x6b5a3e) };
const BIOME_COL = { grass: CL.grass, jungle: CL.jungle, snow: CL.snow, desert: CL.desert, rock: CL.rock };
const DEAD = {}; { const o = {}; for (const k in BIOME_COL) { const c = BIOME_COL[k].clone(); c.getHSL(o); DEAD[k] = new THREE.Color().setHSL(.07 + o.h * .3, Math.min(.5, o.s * .5 + .12), Math.max(.13, o.l * .52)); } }
const sM = new Float32Array(N), sM2 = new Float32Array(N);
function updateColors(tm = 0) {
  for (let i = 0; i < N; i++) { let s = M[i]; const nb = nbr[i]; for (let j = 0; j < nb.length; j++) s += M[nb[j]]; sM[i] = s / (nb.length + 1); }
  for (let i = 0; i < N; i++) { let s = sM[i]; const nb = nbr[i]; for (let j = 0; j < nb.length; j++) s += sM[nb[j]]; sM2[i] = s / (nb.length + 1); }
  for (let i = 0; i < N; i++) {
    const h = heights[i]; let c;
    if (water[i]) { const t = Math.min(1, wDepth[i] / 5); c = tmpC.copy(CL.shallow).lerp(CL.deep, .2 + .8 * t); if (ice[i]) c.copy(CL.ice); else if (H[i] > 40) c.lerp(CL.glow, Math.min(.7, (H[i] - 40) / 60)); }
    else if (burn[i] > 0) c = tmpC.copy(CL.lava).lerp(CL.glow, Math.random() * .5);
    else if (burned[i]) c = tmpC.copy(CL.char);
    else if (ice[i]) c = tmpC.copy(CL.ice).lerp(CL.snow, .4);
    else {
      const al = tmpC2.copy(BIOME_COL[biomeOf(i)]);
      if (shore[i]) al.lerp(CL.sand, .45 * (1 - ss(1.3, 2.3, h)));
      const L = Math.min(1, life[i]);
      c = tmpC.copy(DEAD[biomeOf(i)]).lerp(al, L);
      if (M[i] > 45 && L < 1) c.lerp(CL.wet, .25 * (1 - L));
      if (shore[i]) c.lerp(CL.foam, .4 * Math.max(0, Math.sin(tm * .004 - i * 0.9)) * Math.max(.25, L));
    }
    pcol[i * 3] = c.r; pcol[i * 3 + 1] = c.g; pcol[i * 3 + 2] = c.b;
  }
  let es = 0, en2 = 0; for (let i = 0; i < N; i++) if (!water[i]) { es += Math.min(1, life[i]); en2++; }
  lastEco = en2 ? es / en2 : 0;
  geo.attributes.color.needsUpdate = true;
}

// ---------- main loop
const up = new THREE.Vector3(), fwd = new THREE.Vector3(), camTarget = new THREE.Vector3(), camPos = new THREE.Vector3();
let last = performance.now(), colT = 0, speed = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (started) {
    clock += dt; if (msgT > 0 && (msgT -= dt) <= 0 && !finished) $('msg').style.opacity = 0;
    // input
    let fw = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + touch.y;
    let tn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x;
    const doA = keys.Space || touch.A; if (doA && !prevA) doAction(); prevA = doA;
    const slow = false;
    speed += (Math.max(-.4, Math.min(1, fw)) * (slow ? .25 : 1) - speed) * Math.min(1, dt * 4);
    sHead.applyAxisAngle(sDir, -tn * 1.9 * dt);
    const axis = new THREE.Vector3().crossVectors(sDir, sHead).normalize();
    const ang = (speed * 16 * dt) / R; sDir.applyAxisAngle(axis, ang); sHead.applyAxisAngle(axis, ang);
    sDir.normalize(); sHead.addScaledVector(sDir, -sHead.dot(sDir)).normalize();
    sCell = walkNearest(sDir, sCell);
    energy = MAXE;
    // wind drift
    windDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * (hasMod('wind') ? .6 : .15)).normalize();
    if (hasMod('wind') && Math.random() < dt / 5) { const gc = (Math.random() * N) | 0; for (const c of cellsNear(gc, 6)) W[c] = Math.min(100, W[c] + 60); }
    if (Math.abs(speed) > .15) { stepT += dt * Math.abs(speed); if (stepT > .34) { stepT = 0; if (wiz) stepSfx(); } } else stepT = .2;
    if (speed > .2 && Math.random() < .8) emit(spirit.position.clone().addScaledVector(sHead, -2), sHead.clone().multiplyScalar(-3).add(new THREE.Vector3().randomDirection().multiplyScalar(1.2)), [1, .45, .12], .8);
    // sim
    acc += dt; while (acc > .1) { acc -= .1; tSim += .1; updateEco(.1); }
    updateAnimals(dt); updateEnding(dt); saveT += dt; if (saveT > 15) { saveT = 0; saveRun(); }
    colT += dt; if (colT > .12) { colT = 0; updateColors(now); renderHud(); renderZone(); renderGoal(); updateWetRings(now);
      const prog = Q.reduce((s, q) => s + (q.done ? 1 : Math.min(.99, (q.lifeAvg || 0) / .5)), 0) / 12;
      scene.background.copy(SKY_DEAD).lerp(SKY_ALIVE, prog);
      stars.material.opacity = .9 - prog * .55;
      bloom.strength = .3 + prog * .15 + glow * .2; }
    // props: scale burning trees
    for (const p of props) { if (burn[p.cell] > 0 && Math.random() < .2) emit(dirs[p.cell].clone().multiplyScalar(R + qheight(p.cell) + 3), dirs[p.cell].clone().multiplyScalar(4 + Math.random() * 3).add(windDir.clone().multiplyScalar(2)), [1, .4 + Math.random() * .3, .1], 1.1); }
    for (let i = 0; i < N; i += 7) if (steam[i] > 25 && Math.random() < .15) emit(dirs[i].clone().multiplyScalar(R + qheight(i) + 1), dirs[i].clone().multiplyScalar(3), [.85, .85, .9], 1.6);
    { const act = started && !finished ? decideAction() : { t: 'none' };
      if (act.t !== 'none' && !water[sCell]) {
        ghost.material.color.set(act.c); ghost.material.opacity = .5 + .12 * Math.sin(clock * 4);
        ghost.position.copy(sDir).multiplyScalar(R + qheight(sCell) + .25);
        ghost.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sDir);
        ghost.visible = true; curAct = act;
      } else { ghost.visible = false; curAct = null; }
    }
    nearQ = null; let bd = 9; for (const q of Q) { const d = q.dir.clone().multiplyScalar(R).distanceTo(sDir.clone().multiplyScalar(R)); if (d < bd) { bd = d; nearQ = q; } }
    const eco = Math.round(lastEco * 100); $('en').textContent = eco; $('enb').style.width = eco + '%';
    { const n = cnt(); $('carry').textContent = '🎒 💧' + n.w + '/' + BAG_W + '  🌰' + n.s + '/' + BAG_S + (n.a ? '  🐾' + n.a : ''); }
    if (aud.fire && aud.wind && aud.rain) { const v = Math.min(.6, burningCount * .03); aud.fire.g.gain.value = muted ? 0 : v; aud.wind.g.gain.value = muted ? 0 : Math.min(.4, W[sCell] / 200); aud.rain.g.gain.value = muted ? 0 : Math.min(.25, steamTotal / 3000); }
  }
  // spirit visuals
  const alt = R + qheight(sCell) + (wiz ? .15 : 3 + Math.sin(now * .004) * .3);
  spirit.position.copy(sDir).multiplyScalar(alt);
  if (!wiz) {
    const s = .85 + energy / MAXE * .4 + Math.sin(now * .012) * .05; core.scale.setScalar(s); halo.scale.setScalar(s * (1 + Math.sin(now * .02) * .08));
    flames.forEach((f, i) => { const t = now * .006 + f.userData.ph; const k = (.55 + energy / MAXE * .6); f.position.set(Math.sin(t * 1.7 + i) * .7, 1.2 + i * .35 + Math.sin(t) * .25, -.6 - i * .45); f.scale.setScalar((2.0 - i * .2) * k * (1 + Math.sin(t * 2.3) * .12)); f.material.opacity = .3 + .16 * Math.sin(t * 3 + i); });
    core.material.emissive.setHSL(.065 + energy / MAXE * .025, 1, .48 + Math.sin(now * .01) * .05);
  }
  { const z = sHead.clone(), y = sDir.clone(), x = new THREE.Vector3().crossVectors(y, z).normalize(); spirit.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  if (mixer) {
    mixer.update(dt);
    if (actT > 0) actT -= dt;
    else { const sp = Math.abs(speed); playA(sp > .55 ? 'Run' : sp > .12 ? 'Walk' : 'Idle'); }
  }
  spiritLight.position.copy(spirit.position); spiritLight.intensity = wiz ? 4 : 12 + energy * .32;
  // sun cycle
  const ph = (started ? clock : 0) * .03 + 1.2; if (started) sun.position.set(Math.cos(ph) * 200, Math.sin(ph * .7) * 120 + 60, Math.sin(ph) * 200); else sun.position.copy(camera.position).multiplyScalar(1.6).add(new THREE.Vector3(60, 80, 0));
  const dayk = Math.max(0, Math.min(1, (sun.position.y + 20) / 120)); sun.intensity = 1.3 + dayk * 1.3; hemi.intensity = .6 + dayk * .55; 
  nebula.material.uniforms.t.value = now; auroraMat.uniforms.t.value = now;
  // villagers bob
  for (const v of villagers) v.children[0].position.y = Math.abs(Math.sin(now * .004 + v.userData.bob)) * .25;
  for (const q of Q) if (q.done && q.obj) {
    if (q.id === 8) q.obj.rotation.y += dt * 1.2;
    if (q.growK !== undefined && q.growK < 1) { q.growK = Math.min(1, q.growK + dt * .5); const e = 1 - (1 - q.growK) ** 3; const b = q.obj.userData.baseScale || 7; q.obj.children[0].scale.setScalar(b * (.55 + .45 * e)); }
    if (Math.random() < .35) emit(q.dir.clone().multiplyScalar(R + 4), q.dir.clone().multiplyScalar(2.5 + Math.random() * 2).add(new THREE.Vector3().randomDirection().multiplyScalar(.8)), q.id === 6 || q.id === 10 ? [.55, .5, .5] : [1, .5 + Math.random() * .4, .6], 1.8);
  }
  for (const g of clouds) { g.position.applyAxisAngle(g.userData.ax, g.userData.sp * dt); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), g.position.clone().normalize()); }
  for (let i = visitMarks.length - 1; i >= 0; i--) { const v = visitMarks[i]; v.t -= dt; if (v.t <= 0 || !animals.includes(v.a)) { scene.remove(v.mk); scene.remove(v.halo); visitMarks.splice(i, 1); continue; } v.halo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.a.dir); v.halo.position.copy(v.a.dir).multiplyScalar(R + qheight(v.a.cell) + .35); v.halo.scale.setScalar(1 + .12 * Math.sin(now * .006)); v.mk.position.copy(v.a.dir).multiplyScalar(R + qheight(v.a.cell) + 4 + Math.sin(now * .006) * .5); }
  // quest lamps
  for (const q of Q) if (q.lamp) { q.lamp.visible = !q.done && !q.locked; if (q.ring) { q.ring.visible = q.pole.visible = !q.done && !q.locked; q.ring.material.opacity = .45 + .2 * Math.sin(now * .004 + q.id); } q.lamp.position.copy(q.dir).multiplyScalar(R + (q.gh || 0) + 8.5 + Math.sin(now * .004 + q.id) * .5); }
  // particles
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.p.addScaledVector(p.v, dt); }
  for (let i = 0; i < PMAX; i++) { const p = parts[i]; if (p) { pPos.set([p.p.x, p.p.y, p.p.z], i * 3); const k = p.life / p.max; pCol.set([p.c[0] * k, p.c[1] * k, p.c[2] * k], i * 3); } else { pPos.set([0, 0, 0], i * 3); pCol.set([0, 0, 0], i * 3); } }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  // camera
  if (!started) {
    const a = now * .00007; camPos.set(Math.cos(a) * 130, 42 + Math.sin(a * 1.7) * 15, Math.sin(a) * 130); camera.position.lerp(camPos, Math.min(1, dt * 2)); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0);
  } else if (orbit.on) {
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    camPos.set(Math.sin(orbit.yaw) * cp, sp, Math.cos(orbit.yaw) * cp).multiplyScalar(orbit.dist);
    camera.position.lerp(camPos, Math.min(1, dt * 6)); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0);
  } else {
    up.copy(sDir); fwd.copy(sHead);
    const port = camera.aspect < 1;
    camTarget.copy(sDir).multiplyScalar(R + 2).addScaledVector(fwd, 6);
    camPos.copy(sDir).multiplyScalar(R + (port ? 23 : 13)).addScaledVector(fwd, port ? -19 : -11);
    { const cc = walkNearest(camPos.clone().normalize(), sCell); const minAlt = R + qheight(cc) + 4; if (camPos.length() < minAlt) camPos.setLength(minAlt); }
    camera.position.lerp(camPos, Math.min(1, dt * 3)); camera.up.lerp(fwd, Math.min(1, dt * 3)).normalize(); camera.lookAt(camTarget);
  }
  if (camBtn && camBtn.dataset.s !== String(orbit.on)) { camBtn.dataset.s = String(orbit.on); syncCamBtn(); }
  oceanT.value = now;
  fpsSample();
  if (postOn) { fin.uniforms.uTime.value = now; composer.render(); } else renderer.render(scene, camera);
}
requestAnimationFrame(frame);
let titleOn = true;
function begin() { if (!titleOn || !window.__ready) return; titleOn = false; $('newbtn').style.display = 'block'; $('title').style.display = 'none'; $('press').style.display = 'none'; document.querySelectorAll('#dbtn').forEach((b) => (b.style.display = 'none')); started = true; say(runSaveRestored ? '저장된 진행을 이어서 플레이합니다 🌱' : '메마른 행성… 물가에서 💧를 푸고, 초록이 남은 곳에서 🌰를 얻어 옮기세요. 떠 있는 ❗는 복원할 지역, 🐾는 동물이 필요한 지역 표시예요', 8); initAudio(); }
addEventListener('keydown', (e) => { if (titleOn && !e.metaKey && !e.ctrlKey) begin(); });
$('title').addEventListener('pointerdown', begin);
$('press').textContent = '불러오는 중…';
async function restoreRun() {
  if (!runSave) return;
  const sv = runSave; runSaveRestored = true;
  for (let i = 0; i < N; i++) { M[i] = sv.M[i] || 0; pond[i] = sv.pond[i] || 0; }
  for (const [c, n] of sv.pp || []) pondProg.set(+c, n);
  for (let i = 0; i < N; i++) if (pond[i]) makePondDisc(i);
  for (const [cell, biome, stage, healthy] of sv.plants) { const p = await spawnPlant(cell, biome, stage); if (p) { p.stage = stage; p.healthy = true; p.fit = biomeOf(cell) === biome; growVisual(p); } }
  for (const [sp, cell, f, home, sm] of sv.animals) { const a = await spawnAnimal(sp, cell, sm); if (a) { a.follow = false; a.home = home; } }
  for (const [type, biome, species] of sv.carry) { if (type === 'animal') { if (!species) continue; const a = await spawnAnimal(species, 0, 1); if (a) { animals.splice(animals.indexOf(a), 1); scene.remove(a.obj); carry.push({ type: 'animal', species, name: a.name, ref: a }); } } else carry.push(biome ? { type, biome } : { type }); }
  for (const q of Q) { q.done = sv.done.includes(q.id); q.hinted = sv.hinted.includes(q.id); }
  clock = sv.clock || 0; tSim = sv.tSim || 0;
  if (sv.sCell != null && dirs[sv.sCell]) { sDir.copy(dirs[sv.sCell]); sCell = sv.sCell; sHead.set(0, 1, 0).addScaledVector(sDir, -sDir.y).normalize(); }
  if (sv.finished) { finished = true; startEnding(true); }
}
let runSaveRestored = false;
populate().then(async () => { await restoreRun(); updateColors(0); window.__ready = true; $('press').textContent = ('ontouchstart' in window) ? '화면을 터치하세요' : '아무 키나 누르세요'; });
window.__dbg = { endNow() { finished = true; startEnding(); saveRun(); }, THREE, R, rawH, Q, spirit, camera, scene, visitMarks, get actInfo() { return curAct ? { t: curAct.t, c: curAct.c.toString(16), icon: curAct.icon } : null; }, life, plants, carry, pond, biomeOf, water, heights, animals, spawnAnimal, spawnPlant, plantAt, ghost, saveRun, get restored(){ return runSaveRestored; }, get ending(){ return ending; }, act: () => doAction(), tick(sec){ for (let k = 0; k < sec * 10; k++) updateEco(.1); }, get curA(){ return curA; }, get actT(){ return actT; }, get clipT(){ return curA && clips[curA] ? clips[curA].time : -1; }, get anims(){ return Object.keys(clips); }, get mixerOn(){ return !!mixer; }, get wizErr(){ return window.__wizErr || null; }, get wizN(){ return g_animN; }, eco: () => lastEco, M, tpCell(i){ sDir.copy(dirs[i]); sCell = i; sHead.set(0, 1, 0).addScaledVector(sDir, -sDir.y).normalize(); }, get orbit(){ return { on: orbit.on, yaw: orbit.yaw, pitch: orbit.pitch, dist: orbit.dist }; }, get waterN(){ let a=0; for (let i=0;i<N;i++) a+=water[i]; return a; }, N, get hmin(){ return Math.min(...heights); }, tp(i){ const q=Q[i]; sDir.copy(q.dir); sCell=q.cell; sHead.set(0,1,0).addScaledVector(sDir,-sDir.y).normalize(); }, get energy(){return energy}, camera, renderer, scene, sun, planet, hemi, Q, H, M, W, burn, get sCell() { return sCell; }, nbr, dirs, setStarted: () => begin(), begin };

// ---------- run summary / meta progression
const UPS = { energy: ['불씨 용량 +20', '시작 에너지와 최대치'], reach: ['열 범위/세기', '불어넣기 범위 +1칸(2단계부터), 세기 +15%'], regen: ['불씨 회복', '화덕/불 위에서 회복 +25%'] };
function showSummary() {
  const bonus = Q.filter((q) => q.bonusOk).length; const t = clock;
  const stars = 1 + (t < 900 ? 1 : 0) + (treesBurned <= 12 ? 1 : 0) + (bonus >= 6 ? 1 : 0) + (bonus >= 10 ? 1 : 0);
  const gain = Math.round((10 + stars * 6 + bonus * 3) * modMult);
  save.shards += gain; save.runs++; save.bestStars = Math.max(save.bestStars, stars); save.bestTime = save.bestTime ? Math.min(save.bestTime, t) : t; save.mods = [];
  persist();
  const modKeys = Object.keys(MODS).sort(() => Math.random() - .5).slice(0, 3);
  const box = document.createElement('div'); box.id = 'sum';
  box.style.cssText = 'position:fixed;inset:0;background:#120a18f2;z-index:9;overflow:auto;padding:18px;text-align:center;color:#ffe9c9';
  const render = () => {
    box.innerHTML = `<h1 style="color:#ffb347;margin:6px">🔥 마을이 따뜻해졌어요!</h1>
    <p>시간 ${Math.floor(t / 60)}분 ${Math.floor(t % 60)}초 · 태운 나무 ${treesBurned} · 숨은 조건 ${bonus}/12 · ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</p>
    <p>불씨 조각 +${gain} (보유 ${save.shards}) ${daily ? '· 오늘의 행성' : ''}</p>
    <h3>영구 강화</h3>${Object.keys(UPS).map((k) => { const lv = save.up[k], cost = 20 * (lv + 1); return `<button data-up="${k}" ${lv >= 3 || save.shards < cost ? 'disabled' : ''} style="margin:4px;padding:8px 12px">${UPS[k][0]} Lv${lv}/3<br><small>${UPS[k][1]}${lv < 3 ? ' · ' + cost + '조각' : ' · MAX'}</small></button>`; }).join('')}
    <h3>다음 판 변형 (최대 3개, 조각 보상 +25%씩)</h3>${modKeys.map((k) => `<button data-mod="${k}" style="margin:4px;padding:8px 12px;${save.mods.includes(k) ? 'background:#ff8a3d' : ''}">${MODS[k][0]}<br><small>${MODS[k][1]}</small></button>`).join('')}
    <p><button id="again" style="font-size:18px;padding:10px 28px;border:0;border-radius:24px;background:#ff8a3d;font-weight:700">다시 도전</button> <button id="dly" style="padding:10px 18px;border-radius:24px">오늘의 행성</button></p>`;
    box.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { const k = b.dataset.up, cost = 20 * (save.up[k] + 1); if (save.shards >= cost && save.up[k] < 3) { save.shards -= cost; save.up[k]++; persist(); render(); } });
    box.querySelectorAll('[data-mod]').forEach((b) => b.onclick = () => { const k = b.dataset.mod; const i = save.mods.indexOf(k); if (i >= 0) save.mods.splice(i, 1); else if (save.mods.length < 3) save.mods.push(k); persist(); render(); });
    box.querySelector('#again').onclick = () => { location.href = location.pathname; };
    box.querySelector('#dly').onclick = () => { location.href = location.pathname + '?daily=1'; };
  };
  render(); document.body.appendChild(box);
}
// title: show active meta
(() => { $('meta').innerHTML = `12개 지역에 식물을 되살리고 동물을 정착시켜 행성을 되살리세요${daily ? '<br>오늘의 행성 (모두 같은 지형)' : ''}`; const mk = (txt, fn) => { const x = document.createElement('button'); x.id = 'dbtn'; x.style.cssText = 'position:static;transform:none;margin-top:12px;font-size:12px;padding:6px 14px;border-radius:16px;border:1px solid #ffffff55;background:#ffffff1a;color:#fff;font-family:inherit'; x.textContent = txt; x.addEventListener('pointerdown', (e) => e.stopPropagation()); x.onclick = (e) => { e.stopPropagation(); fn(); }; $('title').appendChild(x); }; mk('🌍 새 행성 (무작위)', () => { location.href = location.pathname; }); if (!daily) mk('📅 오늘의 행성', () => { location.search = '?daily=1'; }); if (runSave) mk('처음부터 (저장 삭제)', () => { localStorage.removeItem(RUN_KEY); location.reload(); }); const isTouch = 'ontouchstart' in window; $('keys').style.display = isTouch ? 'none' : 'flex'; if (!isTouch) $('press').style.bottom = '12vh'; })();
