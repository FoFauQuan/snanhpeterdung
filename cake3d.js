// A three-tier 3D birthday cake: dripping icing, piped cream, pearls, sprinkles, cherries,
// a name band, a heart topper and five candles that can be blown out and relit.
// Listens to the page's birthday:countdown / birthday:celebrate / birthday:relight events.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRenderer, createEnvironment, heartGeometry, PALETTE, rand, pick, reducedMotion, isSmall } from "./three-common.js";

const NAME = "Peter Dũng";

const TIERS = [
  { r: 2.4, h: 1.25, body: 0xff7aa8, drip: 0xfff6ec, dripMetal: 0, pearl: 0xffe9a8, sprinkles: 140, band: true },
  { r: 1.8, h: 1.05, body: 0xfff1dc, drip: 0xff6fa5, dripMetal: 0, pearl: 0xffffff, sprinkles: 70 },
  { r: 1.25, h: 0.9, body: 0x6e3a22, drip: 0xffcf5c, dripMetal: 0.85, pearl: 0xffd36e, sprinkles: 0 },
];
const FRONT_CLEAR = 0.85; // radians either side of the front kept free of long drips (for the name band)
// Name band text: white with a deep rose outline, sitting on the pink bottom tier
const CANDLE_COLORS = [PALETTE.mint, PALETTE.gold, PALETTE.sky, PALETTE.pink, PALETTE.lavender];
const SPRINKLE_COLORS = [PALETTE.pink, PALETTE.gold, PALETTE.mint, PALETTE.sky, PALETTE.lavender, 0xffffff, PALETTE.coral];

// ---------- Textures drawn on a 2D canvas ----------

function radialTexture(stops, size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, color]) => g.addColorStop(o, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function stripeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  // alphaMap reads the green channel: white stripes show, black is cut away
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#ffffff";
  ctx.translate(32, 32);
  ctx.rotate(-Math.PI / 4);
  for (let x = -96; x < 96; x += 22) ctx.fillRect(x, -96, 10, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function drawNameBand(canvas) {
  const ctx = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${h * 0.72}px "Dancing Script", "Segoe Script", cursive`;
  ctx.lineJoin = "round";
  ctx.lineWidth = h * 0.08;
  ctx.strokeStyle = "#a3124a";
  ctx.strokeText(NAME, w / 2, h * 0.52);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#ffe7a3");
  ctx.fillStyle = g;
  ctx.fillText(NAME, w / 2, h * 0.52);
  // little hearts either side of the name
  const textWidth = ctx.measureText(NAME).width;
  ctx.font = `${h * 0.42}px sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText("\u2665", w / 2 - textWidth / 2 - h * 0.4, h * 0.55);
  ctx.fillText("\u2665", w / 2 + textWidth / 2 + h * 0.4, h * 0.55);
}

// ---------- Geometry ----------

// Cake body with a rounded top edge, turned on a lathe
function tierGeometry(r, h, bevel = 0.1) {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r - 0.02, 0), new THREE.Vector2(r, 0.03), new THREE.Vector2(r, h - bevel)];
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, h - bevel + Math.sin(a) * bevel));
  }
  pts.push(new THREE.Vector2(0, h));
  return new THREE.LatheGeometry(pts, 128);
}

// Thick icing layer poured over the top
function capGeometry(r, h) {
  const cx = r - 0.06;
  const cy = h - 0.04;
  const pts = [new THREE.Vector2(r + 0.035, h - 0.2), new THREE.Vector2(r + 0.04, cy)];
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(cx + Math.cos(a) * 0.1, cy + Math.sin(a) * 0.1));
  }
  pts.push(new THREE.Vector2(0, cy + 0.1));
  return new THREE.LatheGeometry(pts, 128);
}

function teardropGeometry(height, width) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.7)) * width, t * height));
  }
  return new THREE.LatheGeometry(pts, 24);
}

const dummy = new THREE.Object3D();

export function createCakeScene(canvas) {
  const renderer = createRenderer(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.8;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const LOOK = new THREE.Vector3(0, 1.75, 0);
  camera.position.set(0, 5.4, 13.2);
  camera.lookAt(LOOK);

  // ----- Lights -----
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(4, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 6, bottom: -2, near: 1, far: 25 });
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rimPink = new THREE.PointLight(PALETTE.pink, 30, 0, 2);
  rimPink.position.set(-5, 3, -3);
  scene.add(rimPink);
  const rimBlue = new THREE.PointLight(PALETTE.sky, 22, 0, 2);
  rimBlue.position.set(5, 1.5, -2);
  scene.add(rimBlue);

  const cake = new THREE.Group();
  scene.add(cake);

  // ----- Plate and floor glow -----
  const plate = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0, 0], [2.6, 0], [3.0, 0.12], [3.15, 0.2], [3.1, 0.24], [2.7, 0.16], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)),
      128
    ),
    new THREE.MeshPhysicalMaterial({ color: 0xf8f4ff, roughness: 0.18, clearcoat: 1, metalness: 0.05 })
  );
  plate.receiveShadow = true;
  plate.position.y = -0.16;
  const plateRim = new THREE.Mesh(
    new THREE.TorusGeometry(3.12, 0.035, 12, 160),
    new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.2 })
  );
  plateRim.rotation.x = Math.PI / 2;
  plateRim.position.y = 0.06;
  cake.add(plate, plateRim);

  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(4.1, 64),
    new THREE.MeshBasicMaterial({
      map: radialTexture([[0, "rgba(255,170,210,0.75)"], [0.45, "rgba(255,111,174,0.25)"], [1, "rgba(255,111,174,0)"]]),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.2;
  scene.add(glow);

  const floorRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.45, 0.025, 8, 200),
    new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.85 })
  );
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.y = -0.18;
  const floorRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(3.75, 0.015, 8, 200, Math.PI * 1.4),
    new THREE.MeshBasicMaterial({ color: PALETTE.pink, transparent: true, opacity: 0.8 })
  );
  floorRing2.rotation.x = Math.PI / 2;
  floorRing2.position.y = -0.18;
  scene.add(floorRing, floorRing2);

  // ----- Tiers -----
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.45 });
  const dollopGeo = new THREE.SphereGeometry(0.13, 18, 12);
  const dollopTopGeo = new THREE.ConeGeometry(0.085, 0.16, 14);
  const pearlGeo = new THREE.SphereGeometry(0.075, 14, 10);
  const sprinkleGeo = new THREE.CapsuleGeometry(0.022, 0.1, 3, 6);
  const sprinkleMat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  const cherryGeo = new THREE.SphereGeometry(0.14, 20, 14);
  const cherryMat = new THREE.MeshPhysicalMaterial({ color: 0xd1102f, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f6b1f, roughness: 0.7 });
  const stemGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.26, 6);
  const dripCache = new Map();

  let base = 0;
  TIERS.forEach((tier, index) => {
    const { r, h } = tier;
    const group = new THREE.Group();
    group.position.y = base;
    cake.add(group);

    const bodyMat = new THREE.MeshStandardMaterial({ color: tier.body, roughness: 0.55 });
    const body = new THREE.Mesh(tierGeometry(r, h), bodyMat);
    body.castShadow = body.receiveShadow = true;

    const dripMat = new THREE.MeshPhysicalMaterial({
      color: tier.drip,
      roughness: tier.dripMetal ? 0.25 : 0.2,
      metalness: tier.dripMetal,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
    });
    const cap = new THREE.Mesh(capGeometry(r, h), dripMat);
    cap.castShadow = cap.receiveShadow = true;
    group.add(body, cap);

    // Drips running down the side
    const dripCount = Math.round(r * 15);
    const dripR = 0.07 + r * 0.008;
    const dripParts = [];
    for (let i = 0; i < dripCount; i++) {
      const a = (i / dripCount) * Math.PI * 2 + rand(-0.06, 0.06);
      const front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < FRONT_CLEAR && tier.band;
      const len = Math.round((front ? rand(0.04, 0.16) : rand(0.1, h * 0.5)) * 20) / 20;
      const keyName = `${dripR.toFixed(3)}:${len}`;
      if (!dripCache.has(keyName)) dripCache.set(keyName, new THREE.CapsuleGeometry(dripR, len, 6, 12));
      dripParts.push(dripCache.get(keyName).clone().translate(Math.sin(a) * (r + 0.02), h - 0.14 - len / 2, Math.cos(a) * (r + 0.02)));
    }
    const drips = new THREE.Mesh(mergeGeometries(dripParts), dripMat);
    drips.castShadow = true;
    group.add(drips);

    // Pearl border along the bottom
    const pearlCount = Math.round((Math.PI * 2 * r) / 0.155);
    const pearls = new THREE.InstancedMesh(
      pearlGeo,
      new THREE.MeshStandardMaterial({ color: tier.pearl, metalness: 0.35, roughness: 0.15 }),
      pearlCount
    );
    for (let i = 0; i < pearlCount; i++) {
      const a = (i / pearlCount) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * (r + 0.03), 0.075, Math.cos(a) * (r + 0.03));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pearls.setMatrixAt(i, dummy.matrix);
    }
    pearls.castShadow = true;
    group.add(pearls);

    // Piped cream rosettes around the top edge (not on the top tier, where the candles stand)
    if (index < 2) {
      const ringR = r - 0.17;
      const count = Math.round((Math.PI * 2 * ringR) / 0.3);
      const dollops = new THREE.InstancedMesh(dollopGeo, creamMat, count);
      const tips = new THREE.InstancedMesh(dollopTopGeo, creamMat, count);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const x = Math.sin(a) * ringR;
        const z = Math.cos(a) * ringR;
        dummy.rotation.set(0, a, 0);
        dummy.position.set(x, h + 0.13, z);
        dummy.scale.set(1, 0.85, 1);
        dummy.updateMatrix();
        dollops.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, h + 0.26, z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        tips.setMatrixAt(i, dummy.matrix);

        // A cherry on every other rosette of the bottom tier
        if (index === 0 && i % 2 === 0) {
          const cherry = new THREE.Mesh(cherryGeo, cherryMat);
          cherry.position.set(x, h + 0.36, z);
          cherry.castShadow = true;
          const stem = new THREE.Mesh(stemGeo, stemMat);
          stem.position.set(x + 0.04, h + 0.56, z);
          stem.rotation.z = -0.35;
          group.add(cherry, stem);
        }
      }
      dollops.castShadow = tips.castShadow = true;
      group.add(dollops, tips);
    }

    // Sprinkles on the exposed top ring
    if (tier.sprinkles) {
      const inner = TIERS[index + 1].r + 0.08;
      const outer = r - 0.34;
      const sprinkles = new THREE.InstancedMesh(sprinkleGeo, sprinkleMat, tier.sprinkles);
      const color = new THREE.Color();
      for (let i = 0; i < tier.sprinkles; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(rand(inner * inner, outer * outer));
        dummy.position.set(Math.sin(a) * rr, h + 0.075, Math.cos(a) * rr);
        dummy.rotation.set(Math.PI / 2, 0, Math.random() * Math.PI);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sprinkles.setMatrixAt(i, dummy.matrix);
        sprinkles.setColorAt(i, color.set(pick(SPRINKLE_COLORS)));
      }
      group.add(sprinkles);
    }

    // Name band curving around the front of the middle tier
    if (tier.band) {
      const bandCanvas = document.createElement("canvas");
      bandCanvas.width = 1024;
      bandCanvas.height = 168;
      drawNameBand(bandCanvas);
      const bandTex = new THREE.CanvasTexture(bandCanvas);
      bandTex.colorSpace = THREE.SRGBColorSpace;
      bandTex.anisotropy = 8;
      document.fonts?.load(`700 120px "Dancing Script"`).then(() => {
        drawNameBand(bandCanvas);
        bandTex.needsUpdate = true;
      });
      const arc = FRONT_CLEAR * 2;
      const bandHeight = (arc * (r + 0.015)) / (bandCanvas.width / bandCanvas.height);
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.015, r + 0.015, bandHeight, 64, 1, true, -arc / 2, arc),
        new THREE.MeshStandardMaterial({ map: bandTex, transparent: true, roughness: 0.4, depthWrite: false })
      );
      band.position.y = 0.52;
      group.add(band);
    }

    base += h;
  });
  const topY = base + 0.06;

  // ----- Heart topper -----
  const topper = new THREE.Group();
  const heart = new THREE.Mesh(
    heartGeometry,
    new THREE.MeshPhysicalMaterial({ color: PALETTE.rose, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0.1 })
  );
  heart.scale.setScalar(0.62);
  heart.position.y = 0.95;
  heart.castShadow = true;
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8),
    new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.25 })
  );
  stick.position.y = 0.35;
  topper.add(heart, stick);
  topper.position.y = topY;
  cake.add(topper);

  // ----- Candles -----
  const CANDLE_H = 0.82;
  const stripes = stripeTexture();
  const flameOuterGeo = teardropGeometry(0.34, 0.075);
  const flameCoreGeo = teardropGeometry(0.2, 0.04);
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xffa83d, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff7d6, transparent: true, opacity: 1, depthWrite: false });
  const glowTex = radialTexture([[0, "rgba(255,240,190,1)"], [0.25, "rgba(255,190,90,0.6)"], [1, "rgba(255,140,60,0)"]]);
  const candles = [];

  CANDLE_COLORS.forEach((color, i) => {
    const a = (i / CANDLE_COLORS.length) * Math.PI * 2 + Math.PI / CANDLE_COLORS.length;
    const candle = new THREE.Group();
    candle.position.set(Math.sin(a) * 0.8, topY, Math.cos(a) * 0.8);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, CANDLE_H, 24),
      new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.6 })
    );
    body.position.y = CANDLE_H / 2;
    body.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.077, 0.077, CANDLE_H, 24, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, alphaMap: stripes, transparent: true, roughness: 0.35, clearcoat: 0.6 })
    );
    stripe.position.y = CANDLE_H / 2;
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), new THREE.MeshBasicMaterial({ color: 0x2b1a12 }));
    wick.position.y = CANDLE_H + 0.05;

    const flame = new THREE.Group();
    flame.position.y = CANDLE_H + 0.06;
    const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    core.position.y = 0.02;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.setScalar(0.95);
    halo.position.y = 0.14;
    flame.add(outer, core, halo);

    candle.add(body, stripe, wick, flame);
    cake.add(candle);
    candles.push({ group: candle, flame, halo, phase: Math.random() * 10 });
  });

  const candleLight = new THREE.PointLight(0xffb15c, 9, 0, 2);
  candleLight.position.set(0, topY + CANDLE_H + 0.5, 0);
  cake.add(candleLight);

  // ----- Smoke puffs (when the candles go out) -----
  const smokeTex = radialTexture([[0, "rgba(255,255,255,0.7)"], [0.5, "rgba(230,225,245,0.25)"], [1, "rgba(220,215,240,0)"]]);
  const smoke = [];
  function puff(position) {
    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
      sprite.position.copy(position);
      sprite.scale.setScalar(0.15);
      sprite.userData = { life: 1 + i * 0.25, v: new THREE.Vector3(rand(-0.12, 0.12), rand(0.5, 0.8), rand(-0.12, 0.12)) };
      scene.add(sprite);
      smoke.push(sprite);
    }
  }

  // ----- Sparkler fountain (while celebrating) -----
  const SPARK_MAX = isSmall ? 300 : 500;
  const sparkPos = new Float32Array(SPARK_MAX * 3);
  const sparkCol = new Float32Array(SPARK_MAX * 3);
  const sparkVel = new Float32Array(SPARK_MAX * 3);
  const sparkLife = new Float32Array(SPARK_MAX);
  const sparkBase = new Float32Array(SPARK_MAX * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      size: 0.24,
      map: radialTexture([[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,255,255,0.8)"], [1, "rgba(255,255,255,0)"]], 64),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sparkColors = [0xffd36e, 0xfff3c4, 0xff6fae, 0xffffff, 0xffb347].map((c) => new THREE.Color(c));
  let sparkCursor = 0;
  let sparksActive = false;
  function emitSpark(origin, speed = 1) {
    sparksActive = true;
    const i = sparkCursor;
    sparkCursor = (sparkCursor + 1) % SPARK_MAX;
    const a = Math.random() * Math.PI * 2;
    const out = rand(0.4, 1.8) * speed;
    sparkPos.set([origin.x, origin.y, origin.z], i * 3);
    sparkVel.set([Math.cos(a) * out, rand(3, 5.5) * speed, Math.sin(a) * out], i * 3);
    const c = pick(sparkColors);
    sparkBase.set([c.r, c.g, c.b], i * 3);
    sparkLife[i] = rand(0.9, 1.6);
  }

  // Shockwave ring when the candles are blown out
  const shock = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.04, 8, 160),
    new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  shock.rotation.x = Math.PI / 2;
  shock.position.y = 0.1;
  scene.add(shock);
  let shockT = 1;

  // ----- State and events -----
  let lit = 1; // 0 = out, 1 = burning
  let litTarget = 1;
  let wind = 0;
  let celebrateT = -1;
  let spin = 0;
  let spinTarget = 0;

  window.addEventListener("birthday:countdown", () => (wind = 1));
  window.addEventListener("birthday:celebrate", () => {
    wind = 0;
    litTarget = 0;
    celebrateT = 0;
    shockT = 0;
    spinTarget += Math.PI * 2;
    candles.forEach((c) => puff(c.flame.getWorldPosition(new THREE.Vector3())));
  });
  window.addEventListener("birthday:relight", () => {
    litTarget = 1;
    celebrateT = -1;
  });

  // ----- Drag to turn the cake; a drag never counts as a click -----
  let drag = 0;
  let dragVel = 0;
  let pointerDown = null;
  let dragged = false;
  canvas.addEventListener("pointerdown", (e) => {
    pointerDown = { x: e.clientX, last: e.clientX };
    dragged = false;
  });
  window.addEventListener("pointermove", (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - pointerDown.last;
    pointerDown.last = e.clientX;
    if (Math.abs(e.clientX - pointerDown.x) > 6) {
      dragged = true;
      canvas.classList.add("is-dragging");
    }
    if (dragged) {
      drag += dx * 0.012;
      dragVel = dx * 0.012;
    }
  });
  window.addEventListener("pointerup", () => {
    pointerDown = null;
    canvas.classList.remove("is-dragging");
  });
  canvas.addEventListener(
    "click",
    (e) => {
      if (dragged) {
        e.stopImmediatePropagation();
        e.preventDefault();
        dragged = false;
      }
    },
    true
  );

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole cake in frame on narrow canvases
    camera.fov = w / h < 1 ? 30 / Math.max(w / h, 0.7) : 30;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const tmp = new THREE.Vector3();
  const sparkOrigin = new THREE.Vector3();

  return (t, dt) => {
    const motion = reducedMotion ? 0 : 1;

    // Turntable: gentle sway, drag with inertia, a full spin on celebration
    if (!pointerDown) {
      drag += dragVel;
      dragVel *= 0.92;
      drag *= 1 - Math.min(1, dt * 0.6); // drift back to face the front
    }
    spin += (spinTarget - spin) * Math.min(1, dt * 1.8);
    cake.rotation.y = Math.sin(t * 0.45) * 0.4 * motion + drag + spin;
    cake.position.y = Math.sin(t * 1.1) * 0.05 * motion;

    floorRing.rotation.z = t * 0.3;
    floorRing2.rotation.z = -t * 0.5;
    glow.material.opacity = 0.75 + Math.sin(t * 2) * 0.2 + (celebrateT >= 0 ? 0.3 : 0);
    heart.rotation.y = t * 1.2 * motion;
    heart.scale.setScalar(0.62 * (1 + Math.max(0, Math.sin(t * 5)) * 0.08 * motion));

    // Candles
    lit += (litTarget - lit) * Math.min(1, dt * (litTarget ? 3 : 9));
    wind = Math.max(0, wind - dt * 0.25);
    candles.forEach((c) => {
      const p = c.phase + t;
      const flicker = 1 + (Math.sin(p * 13) * 0.06 + Math.sin(p * 23.7) * 0.04) * (motion || 0.3);
      const lean = (Math.sin(p * 2.3) * 0.06 + wind * (0.35 + Math.sin(p * 18) * 0.25)) * motion;
      c.flame.scale.set(lit * (1 - wind * 0.2), lit * flicker * (1 + wind * 0.15), lit);
      c.flame.rotation.z = lean;
      c.flame.visible = lit > 0.02;
      c.halo.material.opacity = lit * (0.8 + Math.sin(p * 9) * 0.15);
    });
    candleLight.intensity = 9 * lit * (1 + Math.sin(t * 17) * 0.08);

    // Smoke
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i];
      const d = s.userData;
      d.life -= dt * 0.55;
      s.position.addScaledVector(d.v, dt);
      const age = 1.5 - d.life;
      s.scale.setScalar(0.15 + Math.max(0, age) * 0.5);
      s.material.opacity = Math.max(0, Math.min(1, age * 4)) * Math.max(0, Math.min(1, d.life)) * 0.55;
      if (d.life <= 0) {
        scene.remove(s);
        s.material.dispose();
        smoke.splice(i, 1);
      }
    }

    // Sparkler fountain from the heart topper
    if (celebrateT >= 0 && motion) {
      celebrateT += dt;
      const rate = celebrateT < 3 ? 150 : 0;
      heart.getWorldPosition(sparkOrigin);
      sparkOrigin.y += 0.35;
      for (let n = Math.round(rate * dt); n > 0; n--) emitSpark(sparkOrigin, celebrateT < 0.6 ? 1.3 : 1);
      // Side fountains from the bottom tier for the first seconds
      if (celebrateT < 2) {
        for (let k = 0; k < 2; k++) {
          tmp.set(k ? 2.3 : -2.3, 1.4, 0.6);
          for (let n = Math.round(40 * dt); n > 0; n--) emitSpark(tmp, 0.8);
        }
      }
    }
    let sparksAlive = false;
    for (let i = 0; sparksActive && i < SPARK_MAX; i++) {
      if (sparkLife[i] > 0) sparksAlive = true;
      if (sparkLife[i] <= 0) {
        sparkCol[i * 3] = sparkCol[i * 3 + 1] = sparkCol[i * 3 + 2] = 0;
        continue;
      }
      sparkLife[i] -= dt;
      const j = i * 3;
      sparkVel[j + 1] -= 6.5 * dt;
      sparkPos[j] += sparkVel[j] * dt;
      sparkPos[j + 1] += sparkVel[j + 1] * dt;
      sparkPos[j + 2] += sparkVel[j + 2] * dt;
      const fade = Math.min(1, sparkLife[i]) * (sparkLife[i] < 0.4 ? 0.5 + Math.random() * 0.5 : 1);
      sparkCol[j] = sparkBase[j] * fade;
      sparkCol[j + 1] = sparkBase[j + 1] * fade;
      sparkCol[j + 2] = sparkBase[j + 2] * fade;
    }
    // Only upload the buffers while sparks are flying (and once more to clear them)
    if (sparksActive) {
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
    }
    sparksActive = sparksAlive;

    // Shockwave
    if (shockT < 1) {
      shockT = Math.min(1, shockT + dt * 0.8);
      const s = 1.5 + shockT * 4.5;
      shock.scale.set(s, s, 1);
      shock.material.opacity = (1 - shockT) * 0.9;
    }

    renderer.render(scene, camera);
  };
}
