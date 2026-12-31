// The setting: Ho Chi Minh City at night seen across the Saigon River. Sky, skyline with Landmark 81
// and Bitexco, Ba Son bridge, boats, street lights and the river that mirrors all of it.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Seeded, so the skyline is the same on every visit
let seed = 20270101;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min, max) => min + random() * (max - min);
const choose = (list) => list[Math.floor(random() * list.length)];

export const LANDMARK = new THREE.Vector3(25, 0, -24);
const BITEXCO = new THREE.Vector3(-25, 0, -14);
export const BRIDGE = { a: new THREE.Vector3(47, 4, -9), b: new THREE.Vector3(104, 5.5, 78) };

// Two channels of soft, tileable noise, used for smoke and for ripples
function createNoise(size = 256) {
  const data = new Uint16Array(size * size * 4);
  for (let channel = 0; channel < 2; channel++) {
    const field = new Float32Array(size * size);
    let total = 0;
    for (let cells = 4, weight = 1; cells <= 64; cells *= 2, weight *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      const at = (x, y) => grid[(y % cells) * cells + (x % cells)];
      const ease = (f) => f * f * (3 - 2 * f);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells;
          const gy = (y / size) * cells;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          const fx = ease(gx - ix);
          const fy = ease(gy - iy);
          const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
          const bottom = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
          field[y * size + x] += (top * (1 - fy) + bottom * fy) * weight;
        }
      }
      total += weight;
    }
    field.forEach((v, i) => (data[i * 4 + channel] = THREE.DataUtils.toHalfFloat(v / total)));
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType); // 8 bits would show as steps in the water
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// ---------- Sky ----------

function createSky(shared, noise) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...shared, tNoise: { value: noise } },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uFlashPos[6], uFlashCol[6];
        uniform sampler2D tNoise;
        varying vec3 vWorld;
        void main() {
          vec3 dir = normalize(vWorld - cameraPosition);
          float h = max(dir.y, 0.0);
          vec3 col = mix(vec3(0.022, 0.022, 0.095), vec3(0.004, 0.007, 0.034), smoothstep(0.05, 0.5, h));
          col += vec3(0.27, 0.075, 0.11) * exp(-h * 11.0) * (0.65 + 0.35 * exp(-dir.x * dir.x * 6.0));
          col += vec3(0.20, 0.09, 0.02) * exp(-h * 26.0);

          // Smoke hanging where the shells burst, lit by whatever is burning
          float reach = (-40.0 - cameraPosition.z) / min(dir.z, -0.15);
          vec2 p = cameraPosition.xy + dir.xy * reach;
          float smoke = texture2D(tNoise, p * 0.0065 + vec2(uTime * 0.004, 0.0)).r;
          smoke = smoothstep(0.38, 0.72, smoke * 0.7 + texture2D(tNoise, p * 0.017 - vec2(uTime * 0.006, 0.01)).g * 0.3);
          for (int i = 0; i < 6; i++) {
            vec2 d = p - uFlashPos[i].xy;
            float q = dot(d, d);
            col += uFlashCol[i] * (exp(-q / 420.0) * (0.05 + 0.24 * smoke) + exp(-q / 3200.0) * (0.012 + 0.05 * smoke));
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
}

// ---------- Points of light: stars, lamps, traffic, beacons ----------

// Each light travels from `a` to `b` at `speed` (0 = stays at a); `blink` makes it pulse
function createLights(list, shared) {
  const geometry = new THREE.BufferGeometry();
  const n = list.length;
  const data = { position: new Float32Array(n * 3), aTo: new Float32Array(n * 3), aCol: new Float32Array(n * 3), aInfo: new Float32Array(n * 4) };
  list.forEach((l, i) => {
    const to = l.b || l.a;
    const c = new THREE.Color(l.color).multiplyScalar(l.power ?? 1);
    data.position.set([l.a.x, l.a.y, l.a.z], i * 3);
    data.aTo.set([to.x, to.y, to.z], i * 3);
    data.aCol.set([c.r, c.g, c.b], i * 3);
    data.aInfo.set([l.phase ?? Math.random(), l.speed ?? 0, l.size ?? 1, l.blink ?? 0], i * 4);
  });
  for (const [name, array] of Object.entries(data)) geometry.setAttribute(name, new THREE.BufferAttribute(array, name === "aInfo" ? 4 : 3));
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uPointScale;
        attribute vec3 aTo, aCol;
        attribute vec4 aInfo;
        varying vec3 vCol;
        void main() {
          vec3 p = mix(position, aTo, aInfo.y > 0.0 ? fract(aInfo.x + uTime * aInfo.y) : 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float px = aInfo.z * uPointScale / -mv.z;
          gl_PointSize = max(px, 2.0);
          float pulse = 0.5 + 0.5 * sin(uTime * (1.5 + aInfo.x * 2.0) + aInfo.x * 40.0);
          vCol = aCol * mix(1.0, pulse * pulse, aInfo.w) * min(1.0, px / 2.0 + 0.2);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float g = exp(-dot(d, d) * 18.0) - 0.0111;
          gl_FragColor = vec4(vCol * max(g, 0.0), 1.0);
        }`,
    })
  );
  points.frustumCulled = false;
  return points;
}

// ---------- Buildings ----------

const STYLE = { homes: 0, bands: 1, fins: 2, screen: 3 };

function createFacadeMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      attribute vec4 aInfo;  // seed, style, share of lit windows, height
      attribute vec3 aTint;
      varying vec3 vWorld, vNormalW, vTint;
      varying vec2 vFace;    // position on the facade, in world units
      varying vec4 vInfo;
      void main() {
        vec4 world = vec4(position, 1.0);
        vNormalW = normal;
        vFace = uv;
        #ifdef USE_INSTANCING
          vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vFace = vec2((abs(normal.x) > 0.5 ? position.z * s.z : position.x * s.x), position.y * s.y);
          world = instanceMatrix * world;
        #endif
        world = modelMatrix * world;
        vWorld = world.xyz;
        vTint = aTint;
        vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uParty;
      uniform vec3 uFlashPos[6], uFlashCol[6];
      varying vec3 vWorld, vNormalW, vTint;
      varying vec2 vFace;
      varying vec4 vInfo;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      vec3 rainbow(float x) { return 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67))); }

      void main() {
        float up = clamp(vWorld.y / vInfo.w, 0.0, 1.0);
        float side = 1.0 - step(0.5, abs(vNormalW.y));
        vec3 wall = vec3(0.012, 0.015, 0.034) * (0.7 + 0.6 * max(vNormalW.z, 0.0));
        vec3 col = wall;

        // Windows
        vec2 cell = vInfo.y > 0.5 ? vec2(0.62, 0.86) : vec2(0.95, 0.95);
        vec2 g = vFace / cell + vInfo.x * 17.0;
        vec2 id = floor(g);
        vec2 f = abs(fract(g) - 0.5);
        vec2 aa = fwidth(g) * 0.75;
        float pane = (1.0 - smoothstep(0.32 - aa.x, 0.32 + aa.x, f.x)) * (1.0 - smoothstep(0.27 - aa.y, 0.27 + aa.y, f.y));
        float r = hash(id + vInfo.x * 91.0);
        float shift = hash(id * 1.7 + floor(uTime * 0.07 + r * 9.0));
        float lit = step(r * 0.75 + shift * 0.25, vInfo.z);
        float tone = hash(id + 7.3);
        vec3 lamp = tone < 0.62 ? vec3(1.0, 0.60, 0.24) : tone < 0.88 ? vec3(0.95, 0.86, 0.68) : vec3(0.45, 0.72, 1.0);
        col += lamp * pane * lit * (0.18 + 0.75 * hash(id + 2.1)) * side;

        // LED lighting
        float party = 0.65 + 0.55 * uParty;
        float wave = 0.5 + 0.5 * sin(up * 9.0 - uTime * (1.2 + uParty * 2.4) + vInfo.x * 20.0);
        if (vInfo.y > 0.5 && vInfo.y < 1.5) {
          float line = smoothstep(0.80, 0.90, fract(vFace.y / 2.58));
          col += vTint * line * (0.25 + 1.1 * wave) * party * side;
        } else if (vInfo.y > 1.5 && vInfo.y < 2.5) {
          float fin = smoothstep(0.34, 0.46, abs(fract(vFace.x / 1.55) - 0.5));
          col += vTint * fin * (0.12 + 1.0 * wave * wave) * party * side;
        } else if (vInfo.y > 2.5) {
          vec2 px = fract(vFace / 0.43) - 0.5;
          float dotMask = 1.0 - smoothstep(0.10, 0.22, dot(px, px));
          float sweep = up * 0.9 + sin(vFace.x * 0.35 + uTime * 0.6) * 0.16 - uTime * (0.08 + 0.12 * uParty);
          float shape = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(up * 16.0 + sin(vFace.x * 0.6 + uTime) * 2.0 - uTime * 1.7));
          col += rainbow(sweep) * dotMask * (0.10 + 0.95 * shape) * party * side;
        }
        // Lit crown
        col += vTint * smoothstep(0.972, 0.985, up) * step(0.5, vInfo.y) * 1.2 * side;

        // Light from the fireworks
        for (int i = 0; i < 6; i++) {
          vec3 l = uFlashPos[i] - vWorld;
          float d2 = dot(l, l);
          float facing = 0.35 + 0.65 * max(dot(vNormalW, l / sqrt(d2)), 0.0);
          col += uFlashCol[i] * facing * (0.035 + 0.10 * pane * side) / (1.0 + d2 / 900.0) * 2.2;
        }

        // City haze: farther and lower means hazier
        float haze = smoothstep(-15.0, -170.0, vWorld.z) * 0.78 + 0.22 * exp(-vWorld.y * 0.22);
        col = mix(col, vec3(0.13, 0.05, 0.095), haze * 0.75);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

const TINTS = [0xff2f6d, 0x22d3ff, 0xffb02e, 0x8b5cff, 0x2dffa0, 0xff5a2a, 0x3b82ff];

function createBlocks(material, count) {
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const rows = [
    { share: 0.3, z: [-170, -115], x: 270, h: [9, 30], w: [6, 13] },
    { share: 0.36, z: [-95, -42], x: 190, h: [8, 27], w: [5, 10] },
    { share: 0.34, z: [-30, -5], x: 150, h: [3.5, 14], w: [4, 9] },
  ];
  const mesh = new THREE.InstancedMesh(box, material, count);
  const info = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const beacons = [];
  let i = 0;
  rows.forEach((row, rowIndex) => {
    const n = rowIndex === rows.length - 1 ? count - i : Math.floor(count * row.share);
    for (let j = 0; j < n; j++, i++) {
      const x = ((j + between(0.1, 0.9)) / n - 0.5) * 2 * row.x;
      const z = between(...row.z);
      let h = row.h[0] + (row.h[1] - row.h[0]) * Math.pow(random(), 1.7);
      // Taller toward downtown, and low in front of the two famous towers so they stand clear
      h *= 0.62 + 0.55 * Math.exp(-(x * x) / 5200);
      const nearHero = Math.min(Math.abs(x - LANDMARK.x), Math.abs(x - BITEXCO.x));
      if (rowIndex === 2 && nearHero < 11) h = Math.min(h, 5);
      if (rowIndex === 1 && nearHero < 9) h = Math.min(h, 13);
      const w = between(...row.w);
      dummy.position.set(x, 0, z);
      dummy.scale.set(w, h, between(4, 8));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const style = h > 11 && random() < 0.62 ? choose([STYLE.bands, STYLE.fins, STYLE.fins]) : STYLE.homes;
      info.set([random(), style, between(0.26, 0.6), h], i * 4);
      tint.set(color.set(choose(TINTS)).toArray(), i * 3);
      if (h > 17) beacons.push({ a: new THREE.Vector3(x, h + 0.4, z), color: 0xff2020, power: 2.2, size: 1.5, blink: 1 });
    }
  });
  mesh.geometry.setAttribute("aInfo", new THREE.InstancedBufferAttribute(info, 4));
  mesh.geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  mesh.frustumCulled = false;
  return { mesh, beacons };
}

// Give a hand-made tower the attributes the facade material reads
function dress(geometry, { style, tint, height, lit = 0.5 }) {
  const n = geometry.attributes.position.count;
  const c = new THREE.Color(tint);
  const s = random();
  geometry.setAttribute("aInfo", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [s, style, lit, height]).flat(), 4));
  geometry.setAttribute("aTint", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return geometry;
}

function tower(x, z, w, d, h, look) {
  const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const { position, normal, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) : position.getX(i), position.getY(i));
  }
  g.translate(x, 0, z);
  return dress(g, { height: h, ...look });
}

function createFamousTowers(material) {
  const parts = [];

  // Landmark 81: a bundle of square tubes stepping up to a spire
  const gold = { style: STYLE.fins, tint: 0xffc46b, lit: 0.62 };
  const { x: lx, z: lz } = LANDMARK;
  [
    [0, 0, 47], [-2.9, 0, 41], [2.9, 0, 37.5], [0, 2.9, 38.5], [0, -2.9, 43],
    [-2.9, 2.9, 32], [2.9, 2.9, 27], [-2.9, -2.9, 35], [2.9, -2.9, 30],
    [-5.8, 0, 22], [5.8, 0, 18.5], [-5.8, 2.9, 14], [5.8, 2.9, 11.5],
  ].forEach(([dx, dz, h]) => parts.push(tower(lx + dx, lz + dz, 2.75, 2.75, h, gold)));
  const spire = new THREE.CylinderGeometry(0.05, 0.42, 9, 6).toNonIndexed().translate(lx, 51.5, lz);
  parts.push(dress(spire, { style: STYLE.fins, tint: 0xfff0c8, height: 48 }));

  // Bitexco: a lotus bud with a helipad sticking out near the top
  const { x: bx, z: bz } = BITEXCO;
  const H = 33;
  const profile = [[3.5, 0], [3.95, 0.16], [4.15, 0.34], [4.0, 0.52], [3.5, 0.68], [2.7, 0.82], [1.7, 0.92], [0.7, 0.98], [0.05, 1]];
  const bud = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y * H)), 40);
  for (let i = 0; i < bud.attributes.uv.count; i++) bud.attributes.uv.setXY(i, bud.attributes.uv.getX(i) * 25, bud.attributes.position.getY(i));
  bud.scale(1, 1, 0.72).translate(bx, 0, bz);
  parts.push(dress(bud, { style: STYLE.bands, tint: 0x25c8ff, height: H, lit: 0.55 }));
  const pad = new THREE.CylinderGeometry(2.5, 1.7, 0.55, 28).translate(bx + 4.3, H * 0.7, bz + 0.6);
  parts.push(dress(pad, { style: STYLE.bands, tint: 0x9fe8ff, height: H * 0.7 }));

  // The rest of the riverfront
  parts.push(tower(-11, -13, 5.4, 4, 26, { style: STYLE.fins, tint: 0x2dffa0, lit: 0.6 }));
  parts.push(tower(-8.2, -15, 3, 4, 22, { style: STYLE.fins, tint: 0x2dffa0, lit: 0.6 }));
  parts.push(tower(6, -12, 7, 5, 29, { style: STYLE.screen, tint: 0xffffff, lit: 0.2 }));
  parts.push(tower(-44, -16, 6.5, 5, 23, { style: STYLE.screen, tint: 0xff7ac2, lit: 0.2 }));
  parts.push(tower(-60, -18, 5, 5, 18, { style: STYLE.fins, tint: 0xff2f6d, lit: 0.5 }));
  parts.push(tower(42, -22, 5.5, 5, 22, { style: STYLE.bands, tint: 0xff3d8b, lit: 0.5 }));
  parts.push(tower(62, -26, 6, 5, 25, { style: STYLE.fins, tint: 0x8b5cff, lit: 0.5 }));

  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const mesh = new THREE.Mesh(mergeGeometries(flat), material);
  mesh.frustumCulled = false;
  const beacons = [
    { a: new THREE.Vector3(lx, 56.2, lz), color: 0xff2a2a, power: 4, size: 2.6, blink: 1 },
    { a: new THREE.Vector3(bx, H + 0.5, bz), color: 0xff2a2a, power: 3, size: 2, blink: 1 },
  ];
  return { mesh, beacons };
}

// The sign running down Landmark 81: the year, or the last ten seconds
function createSign() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const height = 21;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.62, height),
    new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(1.7, 1.7, 1.7) })
  );
  mesh.position.set(LANDMARK.x, 37.6 - height / 2, LANDMARK.z + 2.9 + 1.42);

  function write(text, color = "#ffd27a") {
    ctx.fillStyle = "#090612";
    ctx.fillRect(0, 0, 64, 512);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cell = 512 / text.length;
    ctx.font = `900 ${Math.min(128, cell * 0.98)}px "Big Shoulders Display", "Arial Narrow", Arial, sans-serif`;
    [...text].forEach((ch, i) => ctx.fillText(ch, 32, cell * (i + 0.54), 60));
    texture.needsUpdate = true;
  }
  return { mesh, write };
}

// ---------- Ba Son bridge ----------

function createBridge(shared) {
  const group = new THREE.Group();
  const { a, b } = BRIDGE;
  const along = b.clone().sub(a);
  const at = (s) => a.clone().addScaledVector(along, s);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, along.length()), new THREE.MeshBasicMaterial({ color: 0x0d0e1c }));
  deck.position.copy(at(0.5));
  deck.lookAt(b);
  group.add(deck);

  // One mast leaning back over the river, with a fan of lit cables
  const foot = at(0.24);
  const top = foot.clone().addScaledVector(along, -0.07).add(new THREE.Vector3(0, 25, 0));
  const bend = foot.clone().lerp(top, 0.5).addScaledVector(along, 0.018);
  const mast = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([foot.clone().setY(0), foot, bend, top]), 24, 0.55, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.34, 0.12) })
  );
  group.add(mast);

  const positions = [];
  const phases = [];
  const cable = (from, to, phase) => {
    positions.push(...from.toArray(), ...to.toArray());
    phases.push(phase, phase + 0.35);
  };
  for (let i = 0; i < 26; i++) {
    const f = i / 25;
    cable(foot.clone().lerp(top, 0.45 + 0.55 * f), at(0.3 + 0.4 * f), f);
    if (i < 12) cable(foot.clone().lerp(top, 0.6 + 0.4 * (i / 11)), at(0.17 - 0.14 * (i / 11)), i / 11);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
  const cables = new THREE.LineSegments(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying float vPhase;
        void main() { vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uParty;
        varying float vPhase;
        void main() {
          vec3 c = 0.5 + 0.5 * cos(6.28318 * (vPhase * 0.6 - uTime * (0.07 + 0.2 * uParty) + vec3(0.0, 0.33, 0.67)));
          gl_FragColor = vec4(c * (0.55 + 0.45 * uParty), 1.0);
        }`,
    })
  );
  group.add(cables);

  const lights = [];
  for (let i = 0; i <= 44; i++) lights.push({ a: at(i / 44).add(new THREE.Vector3(0, 0.75, 0)), color: 0xffb765, power: 1.4, size: 1 });
  for (let i = 0; i < 26; i++) {
    const near = i % 2 === 0;
    const lane = new THREE.Vector3(near ? 0.7 : -0.7, 0.6, 0);
    const [from, to] = near ? [b, a] : [a, b];
    lights.push({ a: from.clone().add(lane), b: to.clone().add(lane), color: near ? 0xff3524 : 0xfff2d0, power: 1.5, size: 0.8, phase: random(), speed: 0.035 });
  }
  return { group, lights };
}

// ---------- Riverfront and boats ----------

function createQuay() {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(620, 1, 240), new THREE.MeshBasicMaterial({ color: 0x07070f }));
  mesh.position.set(0, 0.35, -121);
  const lights = [];
  for (let x = -165; x <= 165; x += 3.4) lights.push({ a: new THREE.Vector3(x, 1.9, -1.4), color: 0xffa04a, power: 1.7, size: 1.7 });
  for (let i = 0; i < 90; i++) {
    const right = i % 2 === 0;
    const y = 1.15;
    const from = new THREE.Vector3(right ? -165 : 165, y, right ? -2.2 : -3);
    const to = new THREE.Vector3(right ? 165 : -165, y, from.z);
    lights.push({ a: from, b: to, color: right ? 0xff3322 : 0xffeecb, power: 1.4, size: 0.95, phase: random(), speed: between(0.008, 0.013) });
  }
  return { mesh, lights };
}

function createBoat(shared, { z, speed, length, tint, start }) {
  const group = new THREE.Group();
  const hull = new THREE.MeshBasicMaterial({ color: 0x0b0a16 });
  const cabin = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.34, 0.12) });
  const add = (w, h, d, y, material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.y = y;
    group.add(m);
  };
  add(length, 0.8, 2.2, 0.4, hull);
  add(length * 0.78, 0.55, 1.7, 1.1, cabin);
  add(length * 0.82, 0.2, 1.9, 1.5, hull);
  add(length * 0.6, 0.5, 1.5, 1.85, cabin);
  add(length * 0.64, 0.15, 1.7, 2.2, hull);
  const lights = [];
  const n = Math.round(length * 2.2);
  for (let i = 0; i <= n; i++) {
    const f = i / n - 0.5;
    lights.push({ a: new THREE.Vector3(f * length, 0.95, 1.15), color: tint, power: 1.6, size: 0.6 });
    lights.push({ a: new THREE.Vector3(f * length * 0.66, 2.5 + (0.25 - f * f) * 3, 0.9), color: 0xffd9a0, power: 1.6, size: 0.55 });
  }
  group.add(createLights(lights, shared));
  group.position.z = z;
  const span = 130;
  return { group, move: (t) => (group.position.x = (((start + t * speed) % span) + span) % span - span / 2) };
}

// ---------- River ----------

function createRiver(shared, noise, resolution) {
  const river = new Reflector(new THREE.PlaneGeometry(900, 420), {
    textureWidth: resolution,
    textureHeight: resolution,
    multisample: 0,
    clipBias: 0.001,
    shader: {
      name: "River",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tNoise: { value: null }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse, tNoise;
        uniform float uTime;
        varying vec4 vUv;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          vec2 r = texture2D(tNoise, p * vec2(0.011, 0.034) + uTime * vec2(0.010, 0.016)).rg
                 + texture2D(tNoise, p * vec2(0.037, 0.092) - uTime * vec2(0.013, 0.021)).gr
                 + (texture2D(tNoise, p * vec2(0.11, 0.31) + uTime * vec2(-0.03, 0.05)).rg - 0.5) * 0.5 - 1.0;
          float far = length(cameraPosition - vWorld);
          float amp = mix(0.15, 0.045, smoothstep(20.0, 130.0, far));
          vec2 uv = vUv.xy / vUv.w + vec2(r.x * 0.22, r.y) * amp;

          // Ripples stretch reflections into long vertical streaks
          vec3 col = vec3(0.0);
          float total = 0.0;
          for (int i = 0; i < 6; i++) {
            float o = float(i) - 1.5;
            float w = exp(-o * o * 0.16);
            col += texture2D(tDiffuse, clamp(uv + vec2(0.0, o * 0.014), 0.002, 0.998)).rgb * w;
            total += w;
          }
          col /= total;
          vec3 view = normalize(cameraPosition - vWorld);
          float fresnel = 0.75 + 0.25 * pow(1.0 - max(view.y, 0.0), 4.0);
          float crest = smoothstep(0.10, 0.42, r.y);
          col = col * vec3(0.82, 0.90, 1.0) * fresnel * (1.15 + crest * 1.2) + vec3(0.003, 0.008, 0.022);
          gl_FragColor = vec4(col, 1.0);
        }`,
    },
  });
  river.material.uniforms.tNoise.value = noise;
  river.material.uniforms.uTime = shared.uTime;
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, 0, 200);
  return river;
}

// ---------- All together ----------

export function createCity(scene, flashUniforms, { small = false } = {}) {
  const shared = { uTime: { value: 0 }, uParty: { value: 0 }, uPointScale: { value: 1000 }, ...flashUniforms };
  const noise = createNoise();
  const facade = createFacadeMaterial(shared);

  scene.add(createSky(shared, noise));

  const stars = [];
  for (let i = 0; i < (small ? 120 : 260); i++) {
    const angle = between(-1.25, 1.25);
    const lift = between(0.16, 1.1);
    const a = new THREE.Vector3(Math.sin(angle) * Math.cos(lift), Math.sin(lift), -Math.cos(angle) * Math.cos(lift)).multiplyScalar(620);
    stars.push({ a, color: choose([0xffffff, 0xcfe0ff, 0xffe9cf]), power: between(0.15, 0.7), size: between(1.6, 3.4), blink: 0.6 });
  }

  const blocks = createBlocks(facade, small ? 190 : 300);
  const famous = createFamousTowers(facade);
  const sign = createSign();
  const bridge = createBridge(shared);
  const quay = createQuay();
  scene.add(blocks.mesh, famous.mesh, sign.mesh, bridge.group, quay.mesh);
  scene.add(createLights([...stars, ...blocks.beacons, ...famous.beacons, ...bridge.lights, ...quay.lights], shared));

  const boats = [
    { z: 16, speed: 1.1, length: 13, tint: 0xff4fa0, start: 30 },
    { z: 30, speed: -0.8, length: 10, tint: 0x35d6ff, start: 95 },
    { z: 9, speed: -1.3, length: 8, tint: 0x5dff9a, start: 70 },
  ].map((options) => createBoat(shared, options));
  boats.forEach((boat) => scene.add(boat.group));

  const river = createRiver(shared, noise, small ? 384 : 768);
  scene.add(river);

  let party = 0;
  return {
    sign: sign.write,
    setParty: (value) => (party = value),
    setPointScale: (value) => (shared.uPointScale.value = value),
    setReflection: (size) => river.getRenderTarget().setSize(size, size),
    update(t, dt) {
      shared.uTime.value = t;
      shared.uParty.value += (party - shared.uParty.value) * Math.min(1, dt * 2);
      boats.forEach((boat) => boat.move(t));
    },
  };
}
