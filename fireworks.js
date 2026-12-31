// Fireworks engine. Every spark is one instanced streak whose flight (launch speed, air drag,
// gravity) is solved in the vertex shader, so JavaScript only writes a spark once, when it is born.
import * as THREE from "three";

export const rand = (min, max) => min + Math.random() * (max - min);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

const linear = (hex) => new THREE.Color(hex);
export const COLORS = {
  gold: linear(0xffb03a),
  amber: linear(0xff7a1a),
  red: linear(0xff2436),
  pink: linear(0xff3fa4),
  violet: linear(0x9a55ff),
  blue: linear(0x2f8dff),
  cyan: linear(0x2fe6ff),
  green: linear(0x2dff7e),
  lime: linear(0xb6ff3a),
  silver: linear(0xe6eeff),
  orange: linear(0xff5512),
  magenta: linear(0xff1fd0),
  mint: linear(0x1fffc0),
};
// In rainbow order, so neighbours blend and opposites contrast
export const WHEEL = ["red", "orange", "gold", "lime", "green", "mint", "cyan", "blue", "violet", "magenta", "pink"].map((k) => COLORS[k]);
const BRIGHT = WHEEL;
// A colour from the far side of the wheel, so two-colour shells never look like one
const against = (color) => WHEEL[(Math.max(0, WHEEL.indexOf(color)) + 3 + Math.floor(Math.random() * 6)) % WHEEL.length];

// How far a spark has travelled after t seconds, per unit of launch speed, and how far it has dropped
const reach = (k, t) => (1 - Math.exp(-k * t)) / k;
const drop = (g, k, t) => (g * (t - reach(k, t))) / k;

const VERTEX = /* glsl */ `
  uniform float uTime, uGravity, uDrag, uGain, uOpening, uAspect, uPixel;
  uniform vec3 uOrigin;
  attribute vec3 aOff, aVel, aCol, aCol2;
  attribute vec4 aLife;   // delay, life, trail (seconds), size
  attribute vec2 aFx;     // seed, twinkle
  varying vec2 vQuad;
  varying vec3 vCol;

  vec3 path(float t) {
    float e = (1.0 - exp(-uDrag * t)) / uDrag;
    vec3 p = uOrigin + aOff + aVel * e;
    p.y -= uGravity * (t - e) / uDrag;
    return p;
  }
  vec4 toClip(vec3 p) { return projectionMatrix * viewMatrix * vec4(p, 1.0); }
  vec2 toScreen(vec4 c) { return c.xy / c.w * vec2(uAspect, 1.0); }

  void main() {
    float t = uTime - aLife.x;
    float life = aLife.y;
    if (t < 0.0 || t > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

    float u = position.x;
    float tv = max(t - u * aLife.z, 0.0);
    vec4 here = toClip(path(tv));
    vec2 dir = toScreen(toClip(path(tv + 0.015))) - toScreen(here);
    float speed = length(dir);
    dir = speed > 1e-6 ? dir / speed : vec2(0.0, 1.0);

    float wide = aLife.w * projectionMatrix[1][1] / here.w;
    float w = max(wide, 1.1 * uPixel);
    float dim = min(1.0, wide / w + 0.25);
    float len = distance(toScreen(toClip(path(t))), toScreen(toClip(path(max(t - aLife.z, 0.0)))));

    float moving = smoothstep(0.0, w * 4.0, len);
    w *= mix(1.0, 0.45, u * moving) * 2.2;
    vec2 offset = vec2(-dir.y, dir.x) * position.y * w + dir * position.z * w;
    here.xy += offset / vec2(uAspect, 1.0) * here.w;
    gl_Position = here;
    vQuad = position.yz;

    float age = t / life;
    vec3 col = mix(aCol, aCol2, smoothstep(0.3, 0.85, age));
    col += vec3(1.0, 0.9, 0.75) * exp(-t * 6.0) * 0.4;
    float fade = 1.0 - smoothstep(0.6, 1.0, age);
    // Sparks start on top of each other: hold them back until they spread, or the centre burns out
    fade *= mix(uOpening, 1.0, smoothstep(0.05, 0.8, t));
    float blink = step(0.55, fract(sin(floor(t * 16.0 + aFx.x * 40.0) * 12.9898 + aFx.x * 78.233) * 43758.5453)) * 2.6;
    fade *= mix(1.0, blink, aFx.y * smoothstep(0.3, 0.55, age));
    // A spark that has almost stopped shows as a round dot, a fast one as a tapering streak
    float taper = mix(1.0, pow(1.0 - u, 1.5), moving);
    vCol = col * fade * taper * dim * uGain;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vQuad;
  varying vec3 vCol;
  void main() {
    float glow = exp(-dot(vQuad, vQuad) * 4.5) - 0.0111;
    if (glow <= 0.0) discard;
    gl_FragColor = vec4(vCol * glow, 1.0);
  }
`;

// A ribbon along the spark's path: x = 0 at the head … 1 at the tail, y = side, z = rounded end caps
function createRibbon() {
  const rows = [[0, 1], [0, 0], [0.2, 0], [0.4, 0], [0.6, 0], [0.8, 0], [1, 0], [1, -1]];
  const positions = [];
  const index = [];
  rows.forEach(([u, cap], i) => {
    positions.push(u, -1, cap, u, 1, cap);
    if (i) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  return { position: new THREE.Float32BufferAttribute(positions, 3), index };
}

const FIELDS = { aOff: 3, aVel: 3, aCol: 3, aCol2: 3, aLife: 4, aFx: 2 };

export function createFireworks(scene, { small = false, calm = false } = {}) {
  const shared = { uAspect: { value: 1 }, uPixel: { value: 0.002 } };
  const ribbon = createRibbon();
  const listeners = [];
  const queue = [];
  let time = 0;
  const density = small ? 0.6 : 1;

  function createSlot(capacity) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", ribbon.position);
    geometry.setIndex(ribbon.index);
    for (const [name, size] of Object.entries(FIELDS)) {
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
    }
    const uniforms = {
      ...shared,
      uTime: { value: 0 },
      uGravity: { value: 3 },
      uDrag: { value: 1.5 },
      uGain: { value: 1 },
      uOpening: { value: 1 },
      uOrigin: { value: new THREE.Vector3() },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 5;
    scene.add(mesh);
    return { mesh, geometry, uniforms, capacity, born: 0, ends: -1 };
  }

  const tiny = Array.from({ length: small ? 32 : 60 }, () => createSlot(40));
  const large = Array.from({ length: small ? 34 : 76 }, () => createSlot(small ? 340 : 560));

  // Lights the sky and the buildings in the colour of each burst
  const flashes = Array.from({ length: 6 }, () => ({ position: new THREE.Vector3(), color: new THREE.Color(0), power: 0, fall: 2 }));
  const flashUniforms = {
    uFlashPos: { value: flashes.map((f) => f.position) },
    uFlashCol: { value: flashes.map(() => new THREE.Vector3()) },
  };

  function flash(position, color, power, fall = 2.4) {
    if (calm) return;
    const f = flashes.reduce((a, b) => (b.power < a.power ? b : a));
    f.position.copy(position);
    f.color.copy(color);
    f.power = power;
    f.fall = fall;
  }

  const notify = (kind, position, size = 1) => listeners.forEach((fn) => fn(kind, position, size));
  const after = (delay, fn) => queue.push({ at: time + delay, fn });

  // write(i, spark) fills in one spark; anything it leaves out keeps the default below
  function emit({ origin, count, gravity = 3, drag = 1.5, gain = 1, write }) {
    const pool = count <= 40 ? tiny : large;
    const slot = pool.reduce((a, b) => (b.ends < a.ends ? b : a)); // a free one, else the oldest
    const n = Math.min(count, slot.capacity);
    const attr = slot.geometry.attributes;
    let longest = 0;
    for (let i = 0; i < n; i++) {
      const s = { off: null, vel: null, color: COLORS.gold, color2: null, delay: 0, life: 2, trail: 0.3, size: 0.2, twinkle: 0 };
      write(i, s);
      const c2 = s.color2 || s.color;
      attr.aOff.setXYZ(i, s.off ? s.off.x : 0, s.off ? s.off.y : 0, s.off ? s.off.z : 0);
      attr.aVel.setXYZ(i, s.vel.x, s.vel.y, s.vel.z);
      attr.aCol.setXYZ(i, s.color.r, s.color.g, s.color.b);
      attr.aCol2.setXYZ(i, c2.r, c2.g, c2.b);
      attr.aLife.setXYZW(i, s.delay, s.life, s.trail, s.size);
      attr.aFx.setXY(i, Math.random(), s.twinkle);
      longest = Math.max(longest, s.delay + s.life);
    }
    for (const [name, size] of Object.entries(FIELDS)) {
      attr[name].clearUpdateRanges();
      attr[name].addUpdateRange(0, n * size);
      attr[name].needsUpdate = true;
    }
    slot.geometry.instanceCount = n;
    slot.uniforms.uOrigin.value.copy(origin);
    slot.uniforms.uGravity.value = gravity;
    slot.uniforms.uDrag.value = drag;
    slot.uniforms.uGain.value = gain;
    slot.uniforms.uOpening.value = count > 100 ? 0.07 : 0.5;
    slot.uniforms.uTime.value = 0;
    slot.born = time;
    slot.ends = time + longest;
    slot.mesh.visible = true;
  }

  // ---------- Shapes ----------

  // Evenly spread directions on a sphere, slightly shaken so it does not look like a grid
  function direction(i, n, shake = 0.08) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    return new THREE.Vector3(
      Math.cos(a) * r + rand(-shake, shake),
      y + rand(-shake, shake),
      Math.sin(a) * r + rand(-shake, shake)
    );
  }
  const amount = (n) => Math.round(n * density);

  function crackle(origin, radius, delay = 1.2) {
    emit({
      origin, count: amount(260), gravity: 2, drag: 3, gain: 2.6,
      write(i, s) {
        s.off = direction(i, 260, 0.3).multiplyScalar(radius * rand(0.5, 1.05));
        s.off.y -= 2;
        s.vel = new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3));
        s.color = Math.random() < 0.5 ? COLORS.silver : COLORS.gold;
        s.delay = delay + rand(0, 1.1);
        s.life = rand(0.12, 0.32);
        s.trail = 0.08;
        s.size = 0.2;
      },
    });
    after(delay, () => notify("crackle", origin));
  }

  const shells = {
    peony(origin, { r = 21, a = pick(BRIGHT), b = against(a) } = {}) {
      const outer = amount(400);
      const inner = amount(130);
      const k = 1.9;
      emit({
        origin, count: outer + inner, gravity: 3.2, drag: k, gain: 2.5,
        write(i, s) {
          const core = i >= outer;
          s.vel = (core ? direction(i - outer, inner) : direction(i, outer, 0.05)).multiplyScalar(k * r * (core ? 0.42 : rand(0.92, 1.02)));
          s.color = core ? b : a;
          s.life = rand(1.7, 2.4);
          s.trail = 0.45;
          s.size = 0.21;
          s.twinkle = core ? 0.7 : 0;
        },
      });
      return a;
    },
    chrysanthemum(origin, { r = 23, a = pick(BRIGHT), b = against(a) } = {}) {
      const n = amount(400);
      const k = 1.5;
      emit({
        origin, count: n, gravity: 3.4, drag: k, gain: 2.1,
        write(i, s) {
          s.vel = direction(i, n).multiplyScalar(k * r * rand(0.85, 1.05));
          s.color = b;
          s.color2 = a;
          s.life = rand(2.2, 3);
          s.trail = 0.75;
          s.size = 0.17;
          s.twinkle = 0.35;
        },
      });
      return a;
    },
    willow(origin, { r = 24, a = COLORS.gold } = {}) {
      const n = amount(300);
      const k = 1.15;
      emit({
        origin, count: n, gravity: 6.2, drag: k, gain: 2,
        write(i, s) {
          s.vel = direction(i, n).multiplyScalar(k * r * rand(0.6, 1));
          s.vel.y += 4;
          s.color = a;
          s.color2 = a === COLORS.gold ? COLORS.amber : a;
          s.life = rand(3.6, 5);
          s.trail = 1.7;
          s.size = 0.15;
          s.twinkle = 0.5;
        },
      });
      return a;
    },
    palm(origin, { r = 22, a = pick(BRIGHT), b = against(a) } = {}) {
      const arms = 15;
      const per = small ? 6 : 10;
      const k = 1.5;
      const axes = Array.from({ length: arms }, (_, i) => direction(i, arms, 0.2));
      emit({
        origin, count: arms * per + 40, gravity: 5, drag: k, gain: 2.1,
        write(i, s) {
          if (i < arms * per) {
            const f = (i % per) / per;
            s.vel = axes[Math.floor(i / per)].clone().multiplyScalar(k * r * (1 - f * 0.22));
            s.vel.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)));
            s.color = b;
            s.color2 = a;
            s.trail = 0.95;
            s.size = f ? 0.17 : 0.4;
            s.life = rand(2.2, 2.9);
          } else {
            s.vel = direction(i - arms * per, 40, 0.3).multiplyScalar(k * 5);
            s.color = a;
            s.life = 1.4;
          }
        },
      });
      return a;
    },
    ring(origin, { r = 22, a = pick(BRIGHT), b = against(a) } = {}) {
      const loop = amount(130);
      const core = amount(180);
      const k = 1.8;
      const tilt = new THREE.Euler(rand(0.9, 1.5), 0, rand(-0.6, 0.6));
      emit({
        origin, count: loop + core, gravity: 2.8, drag: k, gain: 2.5,
        write(i, s) {
          if (i < loop) {
            const angle = (i / loop) * Math.PI * 2;
            s.vel = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).applyEuler(tilt).multiplyScalar(k * r);
            s.color = a;
            s.size = 0.24;
          } else {
            s.vel = direction(i - loop, core).multiplyScalar(k * r * 0.5);
            s.color = b;
          }
          s.life = rand(1.9, 2.4);
          s.trail = 0.28;
        },
      });
      return a;
    },
    crossette(origin, { r = 17, a = pick(BRIGHT) } = {}) {
      const arms = small ? 14 : 22;
      const k = 1.5;
      const g = 3;
      const splitAt = 0.75;
      const vel = Array.from({ length: arms }, (_, i) => direction(i, arms, 0.12).multiplyScalar(k * r));
      emit({
        origin, count: arms, gravity: g, drag: k, gain: 2.2,
        write(i, s) {
          s.vel = vel[i];
          s.color = COLORS.silver;
          s.color2 = a;
          s.life = splitAt + 0.15;
          s.trail = 0.5;
          s.size = 0.3;
        },
      });
      const per = 8;
      emit({
        origin, count: arms * per, gravity: g, drag: 2, gain: 2.1,
        write(i, s) {
          const v = vel[Math.floor(i / per)];
          s.off = v.clone().multiplyScalar(reach(k, splitAt));
          s.off.y -= drop(g, k, splitAt);
          const angle = ((i % 4) / 4) * Math.PI * 2 + 0.5;
          s.vel = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).multiplyScalar(i % per < 4 ? 15 : 10);
          s.vel.addScaledVector(v, 0.25);
          s.delay = splitAt;
          s.color = a;
          s.life = rand(1.1, 1.5);
          s.trail = 0.35;
          s.size = 0.2;
        },
      });
      after(splitAt, () => notify("crackle", origin));
      return a;
    },
    // Every colour of the wheel, in slices around the ball
    rainbow(origin, { r = 24 } = {}) {
      const n = amount(480);
      const k = 1.8;
      const turn = rand(0, 1);
      emit({
        origin, count: n, gravity: 3, drag: k, gain: 2.3,
        write(i, s) {
          const d = direction(i, n, 0.05);
          const slice = (Math.atan2(d.y, d.x) / (Math.PI * 2) + 1 + turn) % 1;
          s.color = WHEEL[Math.floor(slice * WHEEL.length)];
          s.vel = d.multiplyScalar(k * r * rand(0.9, 1.02));
          s.life = rand(2, 2.8);
          s.trail = 0.5;
          s.size = 0.21;
        },
      });
      return pick(WHEEL);
    },
    // Three balls inside each other, three colours
    layers(origin, { r = 25, a = pick(WHEEL) } = {}) {
      const start = WHEEL.indexOf(a);
      const rings = [[amount(290), 1, a], [amount(150), 0.66, WHEEL[(start + 4) % WHEEL.length]], [amount(70), 0.34, WHEEL[(start + 7) % WHEEL.length]]];
      const k = 1.8;
      const sparks = rings.flatMap(([n, reachOut, color]) =>
        Array.from({ length: n }, (_, i) => ({ vel: direction(i, n, 0.04).multiplyScalar(k * r * reachOut), color }))
      );
      emit({
        origin, count: sparks.length, gravity: 2.8, drag: k, gain: 2.3,
        write(i, s) {
          Object.assign(s, sparks[i]);
          s.life = rand(2, 2.6);
          s.trail = 0.3;
          s.size = 0.23;
        },
      });
      return a;
    },
    // Changes colour in mid-air
    chameleon(origin, { r = 23, a = pick(WHEEL), b = against(a) } = {}) {
      const n = amount(420);
      const k = 1.6;
      emit({
        origin, count: n, gravity: 2.6, drag: k, gain: 2.3,
        write(i, s) {
          s.vel = direction(i, n, 0.05).multiplyScalar(k * r * rand(0.94, 1.02));
          s.color = a;
          s.color2 = b;
          s.life = rand(2.8, 3.4);
          s.trail = 0.4;
          s.size = 0.22;
          s.twinkle = 0.3;
        },
      });
      return a;
    },
    // One shell that scatters into eight small ones, each its own colour
    bouquet(origin, { r = 22 } = {}) {
      const heads = 8;
      const per = small ? 40 : 66;
      const k = 2.2;
      const first = Math.floor(rand(0, WHEEL.length));
      const centres = Array.from({ length: heads }, (_, i) => {
        const angle = (i / (heads - 1)) * Math.PI * 2;
        const out = i === heads - 1 ? 0 : r * rand(0.62, 0.82);
        return { at: new THREE.Vector3(Math.cos(angle) * out, Math.sin(angle) * out * 0.8, rand(-5, 5)), delay: i * 0.09 };
      });
      emit({
        origin, count: heads * per, gravity: 2.8, drag: k, gain: 2.4,
        write(i, s) {
          const head = Math.floor(i / per);
          s.off = centres[head].at;
          s.delay = centres[head].delay;
          s.vel = direction(i % per, per, 0.08).multiplyScalar(k * r * 0.42);
          s.color = WHEEL[(first + head * 3) % WHEEL.length];
          s.life = rand(1.7, 2.3);
          s.trail = 0.35;
          s.size = 0.2;
        },
      });
      after(0.35, () => notify("crackle", origin));
      return WHEEL[first];
    },
    strobe(origin, { r = 20, a = COLORS.silver } = {}) {
      const n = amount(380);
      const k = 1.7;
      emit({
        origin, count: n, gravity: 1.8, drag: k, gain: 2.3,
        write(i, s) {
          s.vel = direction(i, n, 0.15).multiplyScalar(k * r * Math.cbrt(rand(0.15, 1)));
          s.color = a;
          s.life = rand(2.6, 3.6);
          s.trail = 0.12;
          s.size = 0.21;
          s.twinkle = 1;
        },
      });
      return a;
    },
    dahlia(origin, { r = 21, a = pick(BRIGHT), b = against(a) } = {}) {
      const n = amount(420);
      const k = 1.8;
      const split = new THREE.Vector3(rand(-1, 1), rand(-1, 1), 0.2).normalize();
      emit({
        origin, count: n, gravity: 3, drag: k, gain: 2.3,
        write(i, s) {
          const d = direction(i, n, 0.05);
          s.color = d.dot(split) > 0 ? a : b;
          s.vel = d.multiplyScalar(k * r);
          s.life = rand(1.8, 2.5);
          s.trail = 0.4;
          s.size = 0.21;
        },
      });
      crackle(origin, r * 0.8, 1.3);
      return a;
    },
  };

  function burst(type, position, options = {}) {
    const color = shells[type](position, options);
    const size = (options.r || 19) / 19;
    flash(position, color, 0.75 * size, type === "willow" ? 1.1 : 2.2);
    notify("boom", position, size);
  }

  // ---------- Things that fly up from the ground ----------

  // A rocket rises from `from`, reaches `to` after `duration` seconds and bursts
  function launch(type, to, { from, duration = 1.35, ...options } = {}) {
    const start = from || new THREE.Vector3(to.x * 0.75 + rand(-6, 6), 0.6, rand(6, 18));
    const g = 9;
    const k = 0.9;
    const vel = to.clone().sub(start);
    vel.y += drop(g, k, duration);
    vel.divideScalar(reach(k, duration));
    emit({
      origin: start, count: 14, gravity: g, drag: k, gain: 1.5,
      write(i, s) {
        s.vel = i ? vel.clone().multiplyScalar(rand(0.9, 0.995)).add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1))) : vel;
        s.color = i ? COLORS.amber : COLORS.silver;
        s.life = i ? duration * rand(0.6, 0.95) : duration;
        s.trail = i ? 0.35 : 0.28;
        s.size = i ? 0.1 : 0.24;
        s.twinkle = i ? 0.8 : 0;
      },
    });
    notify("launch", start);
    after(duration, () => burst(type, to, options));
  }

  // A fan of comets shot from one point, tilted by `lean` (radians) and `spread` wide
  function fan(from, { count = 9, spread = 1.1, lean = 0, speed = 42, color = pick(BRIGHT), sweep = 0 } = {}) {
    const per = 4;
    emit({
      origin: from, count: count * per, gravity: 9, drag: 0.9, gain: 2,
      write(i, s) {
        const arm = Math.floor(i / per);
        const angle = lean + (count > 1 ? arm / (count - 1) - 0.5 : 0) * spread;
        const v = speed * (1 - (i % per) * 0.05);
        s.vel = new THREE.Vector3(Math.sin(angle) * v + rand(-0.6, 0.6), Math.cos(angle) * v, rand(-1, 1));
        s.color = i % per ? COLORS.gold : color;
        s.color2 = color;
        s.delay = sweep * arm;
        s.life = rand(1.6, 2);
        s.trail = 0.5;
        s.size = i % per ? 0.15 : 0.34;
      },
    });
    flash(from.clone().setY(14), color, 0.45, 3);
    notify("mine", from);
  }

  // A curtain of silver-gold sparks pouring off the line a → b (the bridge deck)
  function waterfall(a, b, duration = 7) {
    const n = small ? 320 : 540;
    const batches = 2;
    for (let part = 0; part < batches; part++) {
      emit({
        origin: a, count: n, gravity: 5, drag: 1.6, gain: 1.6,
        write(i, s) {
          s.off = b.clone().sub(a).multiplyScalar(Math.random());
          s.vel = new THREE.Vector3(rand(-1, 1), rand(-2, 0.5), rand(-1, 1));
          s.color = COLORS.silver;
          s.color2 = COLORS.gold;
          s.delay = rand(0, duration);
          s.life = rand(1.1, 1.8);
          s.trail = 0.55;
          s.size = 0.1;
          s.twinkle = 0.4;
        },
      });
    }
    notify("crackle", a);
  }

  // Sparks that fly out and settle into the shape of a word
  function word(text, position, width, { color = COLORS.gold, color2 = COLORS.amber, hold = 4.6 } = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 200;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.font = '900 190px "Big Shoulders Display", "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 240, 108, 470);
    const { data } = ctx.getImageData(0, 0, 480, 200);
    const points = [];
    const step = small ? 9 : 5.6;
    for (let y = 0; y < 200; y += step) {
      for (let x = 0; x < 480; x += step) {
        if (data[(Math.floor(y) * 480 + Math.floor(x)) * 4 + 3] > 128) points.push([(x - 240) / 480, (100 - y) / 480]);
      }
    }
    const k = 3.2;
    const size = Math.max(0.16, width * 0.0055);
    const chunk = large[0].capacity;
    for (let start = 0; start < points.length; start += chunk) {
      const part = points.slice(start, start + chunk);
      emit({
        origin: position, count: Math.max(41, part.length), gravity: 0.35, drag: k, gain: 2.1,
        write(i, s) {
          const [x, y] = part[i % part.length];
          s.vel = new THREE.Vector3(x * width * k, y * width * k, rand(-1, 1));
          s.color = color;
          s.color2 = color2;
          s.life = hold * rand(0.85, 1);
          s.trail = 0.1;
          s.size = size;
          s.twinkle = 0.25;
        },
      });
    }
    flash(position, color, 1.6, 0.9);
    notify("boom", position, 1.5);
  }

  function update(dt) {
    time += dt;
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].at <= time) queue.splice(i, 1)[0].fn();
    }
    for (const pool of [tiny, large]) {
      for (const slot of pool) {
        if (!slot.mesh.visible) continue;
        slot.uniforms.uTime.value = time - slot.born;
        if (time > slot.ends) slot.mesh.visible = false;
      }
    }
    flashes.forEach((f, i) => {
      f.power *= Math.exp(-f.fall * dt);
      flashUniforms.uFlashCol.value[i].set(f.color.r, f.color.g, f.color.b).multiplyScalar(f.power);
    });
  }

  return {
    update, burst, launch, fan, waterfall, word, after, flashUniforms,
    onEvent: (fn) => listeners.push(fn),
    setView(aspect, heightInPixels) {
      shared.uAspect.value = aspect;
      shared.uPixel.value = 2 / heightInPixels;
    },
  };
}
