// Travel globe: dotted Earth with a glowing atmosphere, city markers and animated flight arcs.
// Edit CITIES and ROUTES to add places; lat/lon in degrees.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const CITIES = {
  "Toronto": [43.65, -79.38], "Halifax": [44.65, -63.57], "Montreal": [45.5, -73.57], "Ottawa": [45.42, -75.7],
  "Quebec City": [46.81, -71.21], "Victoria": [48.43, -123.37], "Canmore": [51.09, -115.36],
  "Los Angeles": [34.05, -118.24], "Santa Barbara": [34.42, -119.7], "San Diego": [32.72, -117.16],
  "San Francisco": [37.77, -122.42], "New York City": [40.71, -74.01], "Newark": [40.74, -74.17],
  "Lisbon": [38.72, -9.14], "Barcelona": [41.39, 2.17], "Malta": [35.9, 14.51], "Milan": [45.46, 9.19],
  "Como": [45.81, 9.09], "Rome": [41.9, 12.5], "Budapest": [47.5, 19.04], "Berlin": [52.52, 13.4],
  "Frankfurt": [50.11, 8.68], "Warsaw": [52.23, 21.01], "Krakow": [50.06, 19.94], "Rzeszow": [50.04, 22.0],
  "Amsterdam": [52.37, 4.9], "Paris": [48.86, 2.35], "Nice": [43.7, 7.27], "Monaco": [43.74, 7.42],
  "Taipei": [25.03, 121.57], "Osaka": [34.69, 135.5], "Kyoto": [35.01, 135.77], "Tokyo": [35.68, 139.69],
  "Hong Kong": [22.32, 114.17],
};
// Connected in the order travelled/listed.
const ORDER = Object.keys(CITIES);
const ROUTES = ORDER.slice(1).map((c, i) => [ORDER[i], c]);

const host = document.getElementById("globe");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 3.9);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableZoom = false;
controls.enablePan = false;
controls.enableDamping = true;
controls.rotateSpeed = 0.5;
controls.autoRotate = !reduceMotion;
controls.autoRotateSpeed = 0.35;

const R = 1;
const toVec = (lat, lon, r = R) => {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
};

const globe = new THREE.Group();
scene.add(globe);

// Dark core (also hides dots on the far side).
const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 0.995, 64, 64), new THREE.MeshBasicMaterial({ color: 0x050608 }));
globe.add(coreMesh);

// Atmosphere: fresnel rim, gold on top fading to blue underneath.
const atmo = new THREE.Mesh(
  new THREE.SphereGeometry(R * 1.13, 64, 64),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vW;
      void main(){ vN = normalize(normalMatrix * normal); vW = normalize((modelMatrix * vec4(position,1.0)).xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; varying vec3 vW;
      void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.2);
        vec3 gold = vec3(0.89, 0.64, 0.36); vec3 blue = vec3(0.26, 0.36, 1.0);
        vec3 c = mix(blue, gold, smoothstep(-0.6, 0.6, vW.y));
        gl_FragColor = vec4(c, 1.0) * i * 1.15; }`,
  })
);
scene.add(atmo);

// Stars.
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(18 + Math.random() * 10);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true, opacity: 0.55 })));
}

// Land dots + country borders. Hovering a country turns its dots and outline red.
const hovered = { value: -1 };
const tip = document.createElement("span");
tip.className = "globe-tip";
host.appendChild(tip);
let dotDirs = null, dotCountry = null, names = [];
fetch("globe-data.json")
  .then((r) => r.json())
  .then((data) => {
    names = data.names;
    const n = data.dots.length / 2, pos = new Float32Array(n * 3), cid = new Float32Array(n);
    dotDirs = new Float32Array(n * 3);
    dotCountry = data.dotCountry;
    for (let i = 0; i < n; i++) {
      const v = toVec(data.dots[i * 2], data.dots[i * 2 + 1], R * 1.002);
      pos.set([v.x, v.y, v.z], i * 3);
      dotDirs.set([v.x / R, v.y / R, v.z / R], i * 3);
      cid[i] = data.dotCountry[i];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("cid", new THREE.BufferAttribute(cid, 1));
    globe.add(new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { size: { value: 1.9 * renderer.getPixelRatio() }, hovered },
      vertexShader: `uniform float size; uniform float hovered; attribute float cid; varying float vHot;
        void main(){ vHot = abs(cid - hovered) < 0.5 ? 1.0 : 0.0; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * (3.0 / -mv.z) * (1.0 + vHot * 0.35); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vHot; void main(){ vec2 c = gl_PointCoord - 0.5; if (dot(c,c) > 0.25) discard;
          gl_FragColor = mix(vec4(0.92, 0.93, 0.96, 0.85), vec4(0.95, 0.18, 0.22, 1.0), vHot); }`,
    })));

    // Borders: one line-segment buffer; each vertex knows its country.
    const bp = [], bc = [];
    data.borders.forEach((lines, c) => {
      for (const flat of lines) {
        for (let i = 0; i + 3 < flat.length; i += 2) {
          if (Math.abs(flat[i + 1] - flat[i + 3]) > 90) continue; // skip the ±180° wrap
          const a = toVec(flat[i], flat[i + 1], R * 1.003), b = toVec(flat[i + 2], flat[i + 3], R * 1.003);
          bp.push(a.x, a.y, a.z, b.x, b.y, b.z);
          bc.push(c, c);
        }
      }
    });
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bp), 3));
    bg.setAttribute("cid", new THREE.BufferAttribute(new Float32Array(bc), 1));
    globe.add(new THREE.LineSegments(bg, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { hovered },
      vertexShader: `uniform float hovered; attribute float cid; varying float vHot;
        void main(){ vHot = abs(cid - hovered) < 0.5 ? 1.0 : 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying float vHot; void main(){ gl_FragColor = mix(vec4(0.85, 0.87, 0.92, 0.28), vec4(1.0, 0.25, 0.28, 1.0), vHot); }`,
    })));
  });

// Hover: ray-cast to the globe, then find the nearest land dot and use its country.
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
const core = coreMesh;
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dotDirs) return;
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObject(core)[0];
  let best = -1;
  if (hit) {
    const p = globe.worldToLocal(hit.point.clone()).normalize();
    let bestDot = Math.cos(THREE.MathUtils.degToRad(1.0));
    for (let i = 0; i < dotCountry.length; i++) {
      const d = p.x * dotDirs[i * 3] + p.y * dotDirs[i * 3 + 1] + p.z * dotDirs[i * 3 + 2];
      if (d > bestDot) { bestDot = d; best = dotCountry[i]; }
    }
  }
  hovered.value = best;
  tip.textContent = best >= 0 ? names[best] : "";
  tip.style.opacity = best >= 0 ? "1" : "0";
  tip.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
  controls.autoRotate = !reduceMotion && best < 0; // pause the spin while reading a country
});
renderer.domElement.addEventListener("pointerleave", () => {
  hovered.value = -1;
  tip.style.opacity = "0";
  controls.autoRotate = !reduceMotion;
});

// City markers + labels.
const gold = new THREE.Color(0xe2a35c);
const labels = [];
for (const [name, [lat, lon]] of Object.entries(CITIES)) {
  const p = toVec(lat, lon, R * 1.004);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), new THREE.MeshBasicMaterial({ color: gold }));
  dot.position.copy(p);
  globe.add(dot);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.015, 0.02, 24), new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  halo.position.copy(p);
  halo.lookAt(p.clone().multiplyScalar(2));
  globe.add(halo);
  const el = document.createElement("span");
  el.className = "globe-label";
  el.textContent = name.toUpperCase();
  host.appendChild(el);
  labels.push({ el, p, halo });
}

// Flight arcs: a faint path plus a bright comet that travels along it.
const arcs = [];
for (const [a, b] of ROUTES) {
  const va = toVec(...CITIES[a]), vb = toVec(...CITIES[b]);
  const lift = 0.015 + va.angleTo(vb) * 0.22;
  const N = Math.max(24, Math.round(va.angleTo(vb) * 120)), pos = new Float32Array(N * 3), t = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1);
    const v = new THREE.Vector3().copy(va).lerp(vb, s).normalize().multiplyScalar(R * (1 + Math.sin(Math.PI * s) * lift));
    pos.set([v.x, v.y, v.z], i * 3);
    t[i] = s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("t", new THREE.BufferAttribute(t, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { head: { value: 0 } },
    vertexShader: `attribute float t; varying float vT; void main(){ vT = t; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float head; varying float vT;
      void main(){ float d = head - vT; float comet = d > 0.0 ? exp(-d * 14.0) : 0.0;
        vec3 c = vec3(0.89, 0.64, 0.36); gl_FragColor = vec4(c * (0.8 + comet * 2.4), 0.75 + comet); }`,
  });
  globe.add(new THREE.Line(g, mat));
  arcs.push(mat);
}

// Start looking at the North Atlantic, between the routes.
globe.rotation.y = THREE.MathUtils.degToRad(-60);
globe.rotation.x = THREE.MathUtils.degToRad(20);

function resize() {
  const w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
resize();
addEventListener("resize", resize);

const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
let start = performance.now();
renderer.setAnimationLoop((now) => {
  controls.update();
  const s = ((now - start) / 2600) % 1.4;
  arcs.forEach((m, i) => (m.uniforms.head.value = (s + i * 0.37) % 1.4));
  const w = host.clientWidth, h = host.clientHeight;
  camDir.copy(camera.position).normalize();
  const placed = [];
  for (const L of labels) {
    tmp.copy(L.p).applyMatrix4(globe.matrixWorld);
    const facing = tmp.clone().normalize().dot(camDir);
    tmp.project(camera);
    const x = (tmp.x * 0.5 + 0.5) * w, y = (-tmp.y * 0.5 + 0.5) * h;
    // far side: hide. Crowded: nudge the label up/down until it no longer overlaps one already placed.
    const show = facing > 0.15;
    let dy = 0;
    if (show) {
      const lw = (L.w ||= L.el.offsetWidth || 60);
      const hit = (d) => placed.some((q) => x < q[0] + q[2] && q[0] < x + lw && Math.abs(q[1] - (y + d)) < 11);
      for (let k = 1; hit(dy) && k < 12; k++) dy = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 11;
      placed.push([x, y + dy, lw]);
    }
    L.el.style.transform = `translate(${x}px, ${y + dy}px)`;
    // leader line from a nudged label back to its dot
    L.el.style.setProperty("--t", Math.min(5, 14 - dy) + "px");
    L.el.style.setProperty("--h", (dy ? Math.abs(9 - dy) : 0) + "px");
    L.el.style.opacity = show ? "1" : "0";
    L.halo.scale.setScalar(1 + 0.35 * Math.sin(now / 400));
  }
  renderer.render(scene, camera);
});
