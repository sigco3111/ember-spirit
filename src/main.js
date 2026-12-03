import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const R = 46;
const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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
addEventListener('keydown', (e) => { if (e.code === 'KeyP') postOn = !postOn; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); fin.uniforms.uRes.value.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
fin.uniforms.uRes.value.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());

// ---------- save, seed, modifiers
const SAVE_KEY = 'ember_save_v1';
const save = Object.assign({ shards: 0, up: { energy: 0, reach: 0, regen: 0 }, mods: [], runs: 0, bestTime: 0, bestStars: 0, codex: {} }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
const daily = new URLSearchParams(location.search).has('daily');
const d0 = new Date(); let seed = daily ? d0.getFullYear() * 10000 + (d0.getMonth() + 1) * 100 + d0.getDate() : (Date.now() >>> 0);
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
  if (h < -0.55 && !nearQuest) { water[i] = 1; h = -1.1; } else if (nearQuest) h = Math.max(h, 0.2);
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
scene.background = new THREE.Color(0x03040a);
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
const auroraMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { t: { value: 0 } },
  vertexShader: 'varying vec2 vu; void main(){ vu = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'varying vec2 vu; uniform float t; void main(){ float a = smoothstep(0.,.25,vu.y)*(1.-smoothstep(.55,1.,vu.y)); float r = .55+.45*sin(vu.x*38.+t*.0016+sin(vu.x*9.+t*.0007)*2.); vec3 c = mix(vec3(.2,1.,.7), vec3(.6,.3,1.), vu.y); gl_FragColor = vec4(c*a*r*.55, a*r); }' });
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
Q.forEach((q, i) => { q.dir = ico[perm[i]]; q.bonus = BONUS[Math.floor(rnd() * 3)]; q.bonusOk = false; q.cell = nearest(q.dir); q.prog = 0; q.done = false; q.cells = []; });
function cellsNear(c, depth) { const seen = new Set([c]); let f = [c]; for (let d = 0; d < depth; d++) { const nf = []; for (const x of f) for (const n of nbr[x]) if (!seen.has(n)) { seen.add(n); nf.push(n); } f = nf; } return [...seen]; }
Q.forEach((q) => { q.cells = cellsNear(q.cell, 5); });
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

// ---------- decorations
const villagers = [];
const TREES = ['tree_default', 'tree_oak', 'tree_fat', 'tree_pineTallA', 'tree_pineRoundA'];
const DECO = ['rock_largeA', 'rock_tallA', 'rock_smallA', 'mushroom_redGroup', 'stump_round', 'plant_bush', 'flower_redA', 'flower_yellowA'];
async function populate() {
  for (const q of Q) {
    const g = await place(q.model, q.cell, q.id === 8 ? 5 : 7, rnd() * 6, 0); q.obj = g; if (g) g.userData.baseScale = q.id === 8 ? 5 : 7;
    for (let k = 0; k < 2; k++) {
      const vc = nbr[q.cell][k]; const cell = cellsNear(q.cell, 4)[14 + k * 12];
      const v = await place('character-' + (rnd() < .5 ? 'female' : 'male') + '-' + 'abcdef'[Math.floor(rnd() * 6)], cell, 8.5, rnd() * 6);
      if (v) { v.userData.bob = rnd() * 6; villagers.push(v); }
    }
    q.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex('!'), depthTest: true, depthWrite: false, transparent: true }));
    q.lamp.scale.set(4.6, 4.6, 1); q.lamp.position.copy(q.dir).multiplyScalar(R + 9); q.lamp.renderOrder = 10; scene.add(q.lamp);
  }
  for (let i = 0; i < N; i += 2) {
    if (reserved.has(i) || water[i]) continue;
    const lat = Math.abs(dirs[i].y), h = heights[i], mo = M[i], cl = clim[i];
    const dry = 1 - ss(16, 34, mo + cl * 26), cold = ss(.58, .8, lat + Math.max(0, h) * .035), wet = ss(36, 52, mo + cl * 18);
    let name, isTree = false, dens = .07, sc = 3, fl = 0;
    if (cold > .5 || h > 4.6) { dens = .1; if (rnd() < .55) { name = rnd() < .7 ? 'tree_pineTallA' : 'tree_pineRoundA'; isTree = true; sc = 3.4; } else name = rnd() < .5 ? 'rock_smallA' : 'rock_tallA'; }
    else if (dry > .55 && h < 2.4) { dens = .055; if (rnd() < .5) { name = 'cactus'; sc = 2.6; fl = 20; } else name = rnd() < .6 ? 'rock_tallA' : 'rockLarge'; }
    else if (wet > .5 && h < 1.8) { dens = .12; if (rnd() < .6) { name = rnd() < .5 ? 'tree_fat' : 'treeHigh'; isTree = true; sc = 3.4; } else { name = rnd() < .5 ? 'plant_bush' : 'mushroom_redGroup'; fl = 40; } }
    else { isTree = rnd() < .55; name = isTree ? TREES[Math.floor(rnd() * TREES.length)] : DECO[Math.floor(rnd() * DECO.length)]; sc = isTree ? 3.4 : 3; if (!isTree && (name.startsWith('plant') || name.startsWith('flower'))) fl = 40; }
    if (rnd() > dens) continue;
    const o = name === 'cactus' ? placeCactus(i, sc, rnd() * 6) : await place(name, i, sc, rnd() * 6);
    if (o) { props.push({ obj: o, cell: i, tree: isTree }); if (isTree) fuel[i] = 100; else if (fl) fuel[i] = fl; }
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
// Quaternius Fireball (CC0) as the spirit body when it loads; procedural core is the fallback
let fb = null, fbBase = 1;
new GLTFLoader().load('./models/fireball.glb', (g) => {
  const m = g.scene; let flame = null;
  m.traverse((x) => { if (x.isMesh) { if (x.material && x.material.name === 'Atlas_Unlit') x.visible = false; else { flame = x; if (x.material.emissive) { x.material.emissive = new THREE.Color(0xff5a10); x.material.emissiveIntensity = .25; } } } });
  if (!flame) return;
  const bb = new THREE.Box3().setFromObject(flame); const size = bb.getSize(new THREE.Vector3());
  fbBase = 3.0 / (size.y || 1); m.scale.setScalar(fbBase);
  const bb2 = new THREE.Box3().setFromObject(flame); m.position.sub(bb2.getCenter(new THREE.Vector3()));
  spirit.add(m); fb = m; core.visible = false;
}, undefined, () => {});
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
const touch = { x: 0, y: 0, H: false, C: false, W: false };
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) $('touch').style.display = 'block';
const joy = $('joy'), knob = joy.firstElementChild; let joyId = null;
joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); mv(e); });
joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) mv(e); });
joy.addEventListener('pointerup', () => { joyId = null; touch.x = touch.y = 0; knob.style.left = knob.style.top = '40px'; });
function mv(e) { orbit.on = false; const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - 60) / 50, y = (e.clientY - r.top - 60) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = -y; knob.style.left = 40 + x * 40 + 'px'; knob.style.top = 40 + y * 40 + 'px'; }
[['bH', 'H'], ['bC', 'C'], ['bW', 'W']].forEach(([id, k]) => { const b = $(id); b.addEventListener('pointerdown', () => { touch[k] = true; }); ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, () => { touch[k] = false; })); });

// ---------- free orbit camera: drag to rotate the planet view, wheel/pinch to zoom, movement keys / button / joystick returns to spirit-follow
const orbit = { on: false, yaw: 0, pitch: .5, dist: R + 70 };
const initOrbit = () => { const p = camera.position; orbit.dist = Math.max(R + 22, Math.min(R + 190, p.length())); orbit.yaw = Math.atan2(p.x, p.z); orbit.pitch = Math.asin(Math.max(-1, Math.min(1, p.y / p.length()))); };
const cvs = renderer.domElement; cvs.style.touchAction = 'none';
const ptrs = new Map(); let pinchD = 0;
cvs.addEventListener('pointerdown', (e) => { if (!started) return; try { cvs.setPointerCapture(e.pointerId); } catch (err) {} ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (!orbit.on) initOrbit(); orbit.on = true; });
cvs.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  const [px, py] = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) { orbit.yaw -= (e.clientX - px) * .006; orbit.pitch = Math.max(-1.25, Math.min(1.25, orbit.pitch + (e.clientY - py) * .006)); }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinchD > 0 && d > 0) orbit.dist = Math.max(R + 22, Math.min(R + 190, orbit.dist * pinchD / d)); pinchD = d; }
});
const ptrEnd = (e) => { ptrs.delete(e.pointerId); pinchD = 0; };
cvs.addEventListener('pointerup', ptrEnd); cvs.addEventListener('pointercancel', ptrEnd);
cvs.addEventListener('wheel', (e) => { if (!started) return; e.preventDefault(); if (!orbit.on) initOrbit(); orbit.on = true; orbit.dist = Math.max(R + 22, Math.min(R + 190, orbit.dist * (1 + e.deltaY * .0011))); }, { passive: false });
const exitOrbit = () => { orbit.on = false; };
addEventListener('keydown', (e) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(e.code)) exitOrbit(); });
const camBtn = $('cambtn');
const syncCamBtn = () => { camBtn.textContent = orbit.on ? '🔥 정령 시점으로' : '🌐 행성 돌려보기'; };
camBtn.addEventListener('click', () => { if (orbit.on) orbit.on = false; else { initOrbit(); orbit.on = true; } syncCamBtn(); });

// ---------- audio
let actx = null, muted = false; const aud = {};
function toggleMute() { muted = !muted; if (actx) actx.suspend && (muted ? actx.suspend() : actx.resume()); }
async function initAudio() {
  actx = new (window.AudioContext || window.webkitAudioContext)();
  const mk = async (file, loop) => { const buf = await (await fetch(`./audio/${file}`)).arrayBuffer(); const ab = await actx.decodeAudioData(buf); const g = actx.createGain(); g.gain.value = 0; g.connect(actx.destination); const s = actx.createBufferSource(); s.buffer = ab; s.loop = loop; s.connect(g); s.start(); return { g, ab }; };
  try { aud.fire = await mk('fire.ogg', true); aud.wind = await mk('Wind.ogg', true); aud.rain = await mk('rain.ogg', true); const b = await (await fetch('./audio/fireball.wav')).arrayBuffer(); aud.fb = await actx.decodeAudioData(b); } catch (e) { console.warn('audio', e); }
}
function blip() { if (!actx || !aud.fb || muted) return; const s = actx.createBufferSource(), g = actx.createGain(); g.gain.value = .35; s.buffer = aud.fb; s.connect(g); g.connect(actx.destination); s.start(); }

// ---------- game state
let treesBurned = 0, energySpent = 0, started = false, tSim = 0, acc = 0, clock = 0, burningCount = 0, steamTotal = 0, finished = false, msgT = 0;
function say(t, d = 3) { const m = $('msg'); m.textContent = t; m.style.opacity = 1; msgT = d; }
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

function updateQuests(dt) {
  let doneN = 0;
  for (const q of Q) {
    if (q.done) { doneN++; continue; }
    const locked = q.req.some((r) => !Q[r - 1].done);
    let ah = 0, am = 0, aw = 0; for (const c of q.cells) { ah += H[c]; am += M[c]; aw += W[c]; } const n = q.cells.length; ah /= n; am /= n; aw /= n;
    q.cur = { h: ah, m: am, w: aw };
    q.locked = locked;
    if (locked) { q.prog = 0; continue; }
    if (q.t0 === undefined) { q.t0 = clock; q.b0 = treesBurned; q.e0 = energySpent; }
    const ok = ah >= q.h[0] && ah <= q.h[1] && am >= q.m[0] && am <= q.m[1] && aw >= q.w[0] && aw <= q.w[1] && !(q.safe && q.cells.some((c) => burn[c] > 0));
    q.prog = ok ? q.prog + dt : Math.max(0, q.prog - dt * (hasMod('forget') ? 1.8 : .6));
    const fx = QFX[q.id];
    if (ok && fx && Math.random() < fx.w.rate * dt) { const c0 = q.cells[(Math.random() * q.cells.length) | 0]; const p = dirs[c0].clone().multiplyScalar(R + qheight(c0) + 1.5); const v = fx.w.fall ? dirs[c0].clone().multiplyScalar(-fx.w.sp) : fx.w.wind ? windDir.clone().multiplyScalar(fx.w.sp).add(new THREE.Vector3().randomDirection()) : dirs[c0].clone().multiplyScalar(fx.w.sp).add(new THREE.Vector3().randomDirection().multiplyScalar(.6)); emit(p, v, fx.w.col, fx.w.life); }
    if (q.prog >= q.hold) { q.done = true; doneN++;
      q.bonusOk = q.bonus === 'fast' ? clock - q.t0 < 90 : q.bonus === 'clean' ? treesBurned - q.b0 === 0 : energySpent - q.e0 < 30;
      if (q.bonusOk) setTimeout(() => say(`★ 숨은 조건 달성: ${BONUS_TXT[q.bonus]}`, 2.5), 1200); say(`❤ ${q.name} 완료!`, 3.5); blip(); if (fx) questBurst(q, fx.d); if (fx && fx.grow && q.obj) q.growK = 0; const nx = Q.filter((z) => !z.done && z.req.includes(q.id)); if (nx.length) setTimeout(() => say(`새 심부름: ${nx.map((z) => z.name).join(', ')}`, 3), 2200); }
  }
  if (doneN === 12 && !finished) { finished = true; setTimeout(showSummary, 2500); }
}
function renderHud() {
  const nd = Q.filter((q) => q.done).length;
  $('hearts').innerHTML = Q.map((q) => `<span class="h ${q.done ? 'on' : ''}">♥</span>`).join('') + ` <small style="opacity:.8;letter-spacing:0">${nd}/12</small>`;
  const lst = $('list');
  if (lst.style.display === 'block') lst.innerHTML = Q.map((q) => `<div class="${q.done ? 'done' : q.locked ? 'lock' : 'on'}">${q.id}. ${q.name} ${q.done ? '✔' : q.locked ? '🔒' : Math.floor((q.prog / q.hold) * 100) + '%'}</div>`).join('');
  let t = nearQ; if (!t || t.done) t = Q.find((q) => !q.done && !q.locked) || null;
  const card = $('card');
  if (!t) { card.style.display = 'none'; return; }
  card.style.display = 'block';
  card.innerHTML = `<b>${t.id}. ${t.name}</b>${t.locked ? ' 🔒' : ''}<div class="pb"><i style="width:${Math.min(100, (t.prog / t.hold) * 100)}%"></i></div><small>${t.locked ? '먼저 ' + t.req.filter((r) => !Q[r - 1].done).map((r) => Q[r - 1].name).join(', ') + ' 해결' : t.tip}</small><small>★ 숨은 조건: ${BONUS_TXT[t.bonus]}</small>`;
}
$('hearts').addEventListener('click', () => { const l = $('list'); l.style.display = l.style.display === 'block' ? 'none' : 'block'; renderHud(); });
let nearQ = null;

const CL = { sea: new THREE.Color(0x33b5d6), shallow: new THREE.Color(0x9fe0d8), foam: new THREE.Color(0xeafbff), deep: new THREE.Color(0x175e86), sand: new THREE.Color(0xe8d79c), desert: new THREE.Color(0xdfa94f), jungle: new THREE.Color(0x2e7d3f), soil: new THREE.Color(0xc9ad74), grass: new THREE.Color(0x8cc65c), forest: new THREE.Color(0x679c50), rock: new THREE.Color(0x8b8578), snow: new THREE.Color(0xfbfdff), ice: new THREE.Color(0xbfdfe9), lava: new THREE.Color(0xff6a24), glow: new THREE.Color(0xffb060), char: new THREE.Color(0x2a2220) };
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
      const lat = Math.abs(dirs[i].y), cl = clim[i], mo = sM2[i];
      const dry = 1 - ss(16, 34, mo + cl * 26);
      const cold = ss(.58, .8, lat + Math.max(0, h) * .035);
      const gr = ss(10, 30, mo + cl * 10);
      c = tmpC.copy(CL.soil).lerp(CL.grass, .5 + .5 * gr);
      c.lerp(CL.jungle, ss(36, 52, mo + cl * 18) * (1 - cold) * (1 - ss(1.7, 2.7, h)) * .72);
      c.lerp(CL.desert, dry * (1 - cold) * (1 - ss(2.4, 3.4, h)));
      c.lerp(CL.rock, ss(2.6, 4.0, h) * .9);
      c.lerp(CL.snow, Math.max(ss(4.6, 6.2, h), cold * .9));
      c.lerp(CL.sand, sandW[i] * (1 - ss(1.3, 2.3, h)));
      if (H[i] > 45) c.lerp(CL.lava, Math.min(.55, (H[i] - 45) / 90));
      else if (H[i] < 12) c.lerp(CL.ice, .45);
      if (shore[i]) c.lerp(CL.foam, .4 * Math.max(0, Math.sin(tm * .004 - i * .9)));
    }
    pcol[i * 3] = c.r; pcol[i * 3 + 1] = c.g; pcol[i * 3 + 2] = c.b;
  }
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
    const doH = keys.Space || touch.H, doC = keys.KeyE || touch.C, doW = keys.ShiftLeft || keys.ShiftRight || touch.W;
    const slow = energy < 3;
    speed += (Math.max(-.4, Math.min(1, fw)) * (slow ? .25 : 1) - speed) * Math.min(1, dt * 4);
    sHead.applyAxisAngle(sDir, -tn * 1.9 * dt);
    const axis = new THREE.Vector3().crossVectors(sDir, sHead).normalize();
    const ang = (speed * 16 * dt) / R; sDir.applyAxisAngle(axis, ang); sHead.applyAxisAngle(axis, ang);
    sDir.normalize(); sHead.addScaledVector(sDir, -sHead.dot(sDir)).normalize();
    sCell = walkNearest(sDir, sCell);
    // actions
    const ring = cellsNear(sCell, 3 + (save.up.reach > 1 ? 1 : 0));
    if (doH && energy > 0.5) { energy -= 11 * dt * (hasMod('frail') ? 1.5 : 1); energySpent += 11 * dt; for (const c of ring) H[c] = Math.min(100, H[c] + 38 * dt * (1 + save.up.reach * .15) * (c === sCell ? 1.6 : 1)); if (Math.random() < .45) emit(spirit.position, new THREE.Vector3().randomDirection().multiplyScalar(5).addScaledVector(sDir, -4), [.7, .3, .08], .7); }
    if (doC) { for (const c of ring) { H[c] = Math.max(0, H[c] - 45 * dt); } energy = Math.min(MAXE, energy + 4 * dt); if (Math.random() < .5) emit(spirit.position, new THREE.Vector3().randomDirection().multiplyScalar(6), [.5, .8, 1], .6); }
    if (doW && energy > 0.5) { energy -= 5 * dt * (hasMod('frail') ? 1.5 : 1); energySpent += 5 * dt; for (const c of ring) W[c] = Math.min(100, W[c] + 55 * dt); for (let k = 0; k < 2; k++) emit(spirit.position, sHead.clone().multiplyScalar(14).add(new THREE.Vector3().randomDirection().multiplyScalar(3)), [.8, .9, 1], .6); }
    // energy economy
    const cold = H[sCell] < 22 || M[sCell] > 60;
    if (!doH && !doW) energy += ((burn[sCell] > 0 || hearth.has(sCell) || H[sCell] > 60) ? 14 * (1 + save.up.regen * .25) : (cold ? -3 * (hasMod('frail') ? 1.5 : 1) : -.4)) * dt + (slow ? 3 * dt : 0);
    energy = Math.max(0, Math.min(MAXE, energy));
    // wind drift
    windDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * (hasMod('wind') ? .6 : .15)).normalize();
    if (hasMod('wind') && Math.random() < dt / 5) { const gc = (Math.random() * N) | 0; for (const c of cellsNear(gc, 6)) W[c] = Math.min(100, W[c] + 60); }
    if (speed > .2 && Math.random() < .8) emit(spirit.position.clone().addScaledVector(sHead, -2), sHead.clone().multiplyScalar(-3).add(new THREE.Vector3().randomDirection().multiplyScalar(1.2)), [1, .45, .12], .8);
    // sim
    acc += dt; while (acc > .1) { acc -= .1; tSim += .1; sim(.1); updateQuests(.1); }
    colT += dt; if (colT > .12) { colT = 0; updateColors(now); renderHud(); }
    // props: scale burning trees
    for (const p of props) { if (burn[p.cell] > 0 && Math.random() < .2) emit(dirs[p.cell].clone().multiplyScalar(R + qheight(p.cell) + 3), dirs[p.cell].clone().multiplyScalar(4 + Math.random() * 3).add(windDir.clone().multiplyScalar(2)), [1, .4 + Math.random() * .3, .1], 1.1); }
    for (let i = 0; i < N; i += 7) if (steam[i] > 25 && Math.random() < .15) emit(dirs[i].clone().multiplyScalar(R + qheight(i) + 1), dirs[i].clone().multiplyScalar(3), [.85, .85, .9], 1.6);
    nearQ = null; let bd = 9; for (const q of Q) { const d = q.dir.clone().multiplyScalar(R).distanceTo(sDir.clone().multiplyScalar(R)); if (d < bd) { bd = d; nearQ = q; } }
    $('en').textContent = Math.round(energy); $('enb').style.width = (energy / MAXE * 100) + '%'; $('th').textContent = Math.round(H[sCell]); $('tm').textContent = Math.round(M[sCell]); $('tw').textContent = Math.round(W[sCell]);
    if (aud.fire && aud.wind && aud.rain) { const v = Math.min(.6, burningCount * .03); aud.fire.g.gain.value = muted ? 0 : v; aud.wind.g.gain.value = muted ? 0 : Math.min(.4, W[sCell] / 200); aud.rain.g.gain.value = muted ? 0 : Math.min(.25, steamTotal / 3000); }
  }
  // spirit visuals
  const alt = R + qheight(sCell) + 3 + Math.sin(now * .004) * .3;
  spirit.position.copy(sDir).multiplyScalar(alt);
  const s = .85 + energy / MAXE * .4 + Math.sin(now * .012) * .05; core.scale.setScalar(s); if (fb) fb.scale.setScalar(fbBase * s); halo.scale.setScalar(s * (1 + Math.sin(now * .02) * .08));
  { const z = sHead.clone(), y = sDir.clone(), x = new THREE.Vector3().crossVectors(y, z).normalize(); spirit.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  flames.forEach((f, i) => { const t = now * .006 + f.userData.ph; const k = (.55 + energy / MAXE * .6); f.position.set(Math.sin(t * 1.7 + i) * .7, 1.2 + i * .35 + Math.sin(t) * .25, -.6 - i * .45); f.scale.setScalar((2.0 - i * .2) * k * (1 + Math.sin(t * 2.3) * .12)); f.material.opacity = .3 + .16 * Math.sin(t * 3 + i); });
  core.material.emissive.setHSL(.065 + energy / MAXE * .025, 1, .48 + Math.sin(now * .01) * .05);
  spiritLight.position.copy(spirit.position); spiritLight.intensity = 12 + energy * .32;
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
  // quest lamps
  for (const q of Q) if (q.lamp) { q.lamp.visible = !q.done && !q.locked; q.lamp.position.copy(q.dir).multiplyScalar(R + 13 + Math.sin(now * .004 + q.id) * .8); }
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
    camTarget.copy(sDir).multiplyScalar(R * .45).addScaledVector(fwd, 5);
    camPos.copy(sDir).multiplyScalar(R + 62).addScaledVector(fwd, -24);
    camera.position.lerp(camPos, Math.min(1, dt * 3)); camera.up.lerp(fwd, Math.min(1, dt * 3)).normalize(); camera.lookAt(camTarget);
  }
  if (camBtn && camBtn.dataset.s !== String(orbit.on)) { camBtn.dataset.s = String(orbit.on); syncCamBtn(); }
  oceanT.value = now;
  if (postOn) { fin.uniforms.uTime.value = now; composer.render(); } else renderer.render(scene, camera);
}
requestAnimationFrame(frame);
let titleOn = true;
function begin() { if (!titleOn || !window.__ready) return; titleOn = false; $('title').style.display = 'none'; $('press').style.display = 'none'; $('dbtn') && ($('dbtn').style.display = 'none'); started = true; say('느낌표(!) 마을로 가 보세요. 먼저: 빵 굽기, 우물, 장작, 눈사람, 풍차', 7); initAudio(); }
addEventListener('keydown', (e) => { if (titleOn && !e.metaKey && !e.ctrlKey) begin(); });
$('title').addEventListener('pointerdown', begin);
$('press').textContent = '불러오는 중…';
populate().then(() => { updateColors(0); window.__ready = true; $('press').textContent = ('ontouchstart' in window) ? '화면을 터치하세요' : '아무 키나 누르세요'; });
window.__dbg = { get orbit(){ return { on: orbit.on, yaw: orbit.yaw, pitch: orbit.pitch, dist: orbit.dist }; }, get waterN(){ let a=0; for (let i=0;i<N;i++) a+=water[i]; return a; }, N, get hmin(){ return Math.min(...heights); }, tp(i){ const q=Q[i]; sDir.copy(q.dir); sCell=q.cell; sHead.set(0,1,0).addScaledVector(sDir,-sDir.y).normalize(); }, get energy(){return energy}, camera, sun, planet, hemi, Q, H, M, W, burn, get sCell() { return sCell; }, nbr, dirs, setStarted: () => begin(), begin };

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
(() => { $('meta').innerHTML = `불씨 조각 ${save.shards} · 도전 ${save.runs}회${save.mods.length ? '<br>이번 판 변형: ' + save.mods.map((m) => MODS[m][0]).join(', ') : ''}${daily ? '<br>오늘의 행성 (모두 같은 지형)' : ''}`; const d = document.createElement('button'); d.id = 'dbtn'; d.textContent = daily ? '무작위 행성으로' : '오늘의 행성으로'; d.onclick = (e) => { e.stopPropagation(); location.search = daily ? '' : '?daily=1'; }; document.body.appendChild(d); $('keys').style.display = ('ontouchstart' in window) ? 'none' : 'flex'; })();
