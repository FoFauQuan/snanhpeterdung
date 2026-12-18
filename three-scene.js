// 3D layer for the birthday page, built with three.js:
//  1. A spinning gold medallion carrying Peter Dũng's photo, with hearts orbiting it
//  2. A full-screen background of floating 3D hearts, gift boxes and gold dust
// main.js tells this module when the candles are blown out or relit via window events.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = window.innerWidth < 640;
const PHOTO_URL = "assets/peter-dung.jpg";
// Square crop around the face inside the 160×160 photo (UV space, origin bottom-left)
const PHOTO_CROP = { x: 67 / 160, y: 1 - 107 / 160, size: 90 / 160 };

const PALETTE = {
  pink: 0xff6fae,
  rose: 0xff3d7f,
  red: 0xe8264f,
  gold: 0xffd36e,
  lavender: 0xb9a2ff,
  mint: 0x7ef0d4,
  sky: 0x7cc8ff,
  coral: 0xff8a6b,
  cream: 0xfff3e4,
};

let celebrating = false;
const pointer = { x: 0, y: 0 };
const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// ---------- Shared geometry ----------

function createHeartGeometry(depth = 4) {
  const s = new THREE.Shape();
  s.moveTo(5, 5);
  s.bezierCurveTo(5, 5, 4, 0, 0, 0);
  s.bezierCurveTo(-6, 0, -6, 7, -6, 7);
  s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
  s.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
  s.bezierCurveTo(16, 7, 16, 0, 10, 0);
  s.bezierCurveTo(7, 0, 5, 5, 5, 5);

  const geometry = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 2,
    bevelSize: 1.6,
    bevelSegments: 6,
    curveSegments: 24,
  });
  geometry.center();
  geometry.rotateZ(Math.PI); // the classic shape is drawn point-up
  geometry.scale(1 / 20, 1 / 20, 1 / 20);
  return geometry;
}

const heartGeometry = createHeartGeometry();

function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  return renderer;
}

function createEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return env;
}

function heartMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.05,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.55,
  });
}

// ---------- 1. Avatar medallion ----------

function createAvatarScene(canvas, photo) {
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0, 8.6);

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new THREE.PointLight(PALETTE.pink, 18, 12);
  rim.position.set(-3, -1, 2);
  scene.add(rim);

  const medallion = new THREE.Group();
  scene.add(medallion);

  // Photo on both faces of a thin coin
  const RADIUS = 1.3;
  const photoMaterial = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false });
  const front = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 96), photoMaterial);
  front.position.z = 0.081;
  const back = front.clone();
  back.rotation.y = Math.PI;
  back.position.z = -0.081;

  const gold = new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.22 });
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 0.16, 96, 1, true), gold);
  edge.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.08, 0.12, 32, 128), gold);
  const ringBack = ring.clone();
  ring.position.z = 0.07;
  ringBack.position.z = -0.07;

  // Thin outer halo ring, tilted, slowly counter-rotating
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(RADIUS + 0.42, 0.018, 12, 160),
    new THREE.MeshStandardMaterial({ color: PALETTE.pink, emissive: PALETTE.pink, emissiveIntensity: 1.4, metalness: 0.4, roughness: 0.3 })
  );
  halo.rotation.x = 1.15;
  scene.add(halo);

  medallion.add(front, back, edge, ring, ringBack);

  // Hearts orbiting the medallion on a tilted ellipse: they pass in front and behind it
  const orbit = new THREE.Group();
  orbit.rotation.set(0, 0, -0.2);
  scene.add(orbit);
  const orbitHearts = [];
  const orbitColors = [PALETTE.rose, PALETTE.pink, PALETTE.red, PALETTE.gold, PALETTE.pink, PALETTE.rose];
  orbitColors.forEach((color, i) => {
    const heart = new THREE.Mesh(heartGeometry, heartMaterial(color));
    const scale = i % 2 ? 0.32 : 0.42;
    heart.scale.setScalar(scale);
    heart.userData = { angle: (i / orbitColors.length) * Math.PI * 2, spin: rand(0.6, 1.4), base: scale };
    orbit.add(heart);
    orbitHearts.push(heart);
  });

  // Sparkles around the medallion
  const sparkCount = 90;
  const sparkPositions = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    const r = rand(1.6, 2.4);
    const a = Math.random() * Math.PI * 2;
    sparkPositions.set([Math.cos(a) * r, Math.sin(a) * r * 0.95, rand(-0.8, 0.8)], i * 3);
  }
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
  const sparks = new THREE.Points(
    sparkGeometry,
    new THREE.PointsMaterial({ color: PALETTE.gold, size: 0.05, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scene.add(sparks);

  // Click: a full flip; celebration: a few fast spins
  let spinTarget = 0;
  let spin = 0;
  canvas.addEventListener("click", () => {
    spinTarget += Math.PI * 2;
    window.dispatchEvent(new CustomEvent("birthday:avatar-click"));
  });
  window.addEventListener("birthday:celebrate", () => (spinTarget += Math.PI * 6));

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  return (t, dt) => {
    spin += (spinTarget - spin) * Math.min(1, dt * 2.6);
    const sway = reducedMotion ? 0 : Math.sin(t * 0.8) * 0.28;
    medallion.rotation.y = spin + sway + pointer.x * 0.35;
    medallion.rotation.x = -pointer.y * 0.25 + (reducedMotion ? 0 : Math.sin(t * 0.6) * 0.06);
    medallion.position.y = reducedMotion ? 0 : Math.sin(t * 1.3) * 0.06;

    const speed = celebrating ? 1.6 : 0.7;
    orbitHearts.forEach((heart) => {
      const a = heart.userData.angle + (reducedMotion ? 0 : t * speed);
      // In front of the photo the hearts pass low (over the shirt), behind it they pass high
      heart.position.set(Math.cos(a) * 2.05, -Math.sin(a) * 0.8, Math.sin(a) * 1.4);
      heart.rotation.y = t * heart.userData.spin;
      const beat = 1 + Math.max(0, Math.sin(t * 6 + a)) * 0.12;
      heart.scale.setScalar(heart.userData.base * beat);
    });

    halo.rotation.z = -t * 0.4;
    sparks.rotation.z = t * 0.15;
    sparks.material.opacity = 0.55 + Math.sin(t * 3) * 0.35;
    renderer.render(scene, camera);
  };
}

// ---------- 2. Background: floating hearts, gifts, gold dust ----------

function createGift() {
  const group = new THREE.Group();
  const boxColor = pick([PALETTE.lavender, PALETTE.sky, PALETTE.mint, PALETTE.pink, PALETTE.coral]);
  const ribbonColor = boxColor === PALETTE.pink ? PALETTE.gold : pick([PALETTE.gold, PALETTE.cream, PALETTE.rose]);
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.8, 1),
    new THREE.MeshPhysicalMaterial({ color: boxColor, roughness: 0.35, clearcoat: 0.8 })
  );
  const ribbonMat = new THREE.MeshStandardMaterial({ color: ribbonColor, metalness: 0.6, roughness: 0.3 });
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 1.08), box.material);
  lid.position.y = 0.48;
  const bandA = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.06, 0.16), ribbonMat);
  bandA.position.y = 0.06;
  const bandB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.06, 1.1), ribbonMat);
  bandB.position.y = 0.06;
  const bowGeometry = new THREE.TorusGeometry(0.17, 0.06, 12, 32);
  const bowL = new THREE.Mesh(bowGeometry, ribbonMat);
  bowL.position.set(-0.16, 0.72, 0);
  bowL.rotation.set(0, Math.PI / 2, 0.6);
  const bowR = bowL.clone();
  bowR.position.x = 0.16;
  bowR.rotation.z = -0.6;
  group.add(box, lid, bandA, bandB, bowL, bowR);
  return group;
}

function createBackgroundScene(canvas) {
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);
  scene.fog = new THREE.Fog(0x1a0f3a, 14, 34);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 14);

  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  const key = new THREE.DirectionalLight(0xffe9d0, 1.8);
  key.position.set(4, 6, 8);
  scene.add(key);
  const pinkLight = new THREE.PointLight(PALETTE.pink, 40, 30);
  pinkLight.position.set(-8, -4, 4);
  scene.add(pinkLight);
  const blueLight = new THREE.PointLight(PALETTE.sky, 30, 30);
  blueLight.position.set(8, 5, 2);
  scene.add(blueLight);

  let view = { w: 1, h: 1 };
  const halfSize = (z) => {
    const h = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z);
    return { x: h * camera.aspect, y: h };
  };

  // Keep floaters away from the centre column where the text and cake sit
  function sidePosition(z) {
    const half = halfSize(z);
    const side = Math.random() < 0.5 ? -1 : 1;
    const inner = half.x * (isSmall ? 0.62 : 0.5);
    return new THREE.Vector3(side * rand(inner, half.x * 1.05), rand(-half.y, half.y), z);
  }

  const floaters = [];
  const heartColors = [PALETTE.rose, PALETTE.pink, PALETTE.red, PALETTE.pink, PALETTE.gold];
  const heartCount = isSmall ? 9 : 16;
  const giftCount = isSmall ? 3 : 6;

  function addFloater(mesh, scale) {
    const z = rand(-12, 2);
    mesh.position.copy(sidePosition(z));
    mesh.scale.setScalar(scale);
    mesh.rotation.set(rand(0, Math.PI), rand(0, Math.PI), rand(-0.4, 0.4));
    mesh.userData = {
      rise: rand(0.35, 0.8),
      spinY: rand(-0.9, 0.9),
      spinX: rand(-0.3, 0.3),
      wobble: rand(0, Math.PI * 2),
      baseX: mesh.position.x,
    };
    scene.add(mesh);
    floaters.push(mesh);
  }

  for (let i = 0; i < heartCount; i++) addFloater(new THREE.Mesh(heartGeometry, heartMaterial(pick(heartColors))), rand(0.7, 1.4));
  for (let i = 0; i < giftCount; i++) addFloater(createGift(), rand(0.6, 1.0));

  // Gold dust
  const dustCount = isSmall ? 250 : 600;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) dustPositions.set([rand(-22, 22), rand(-14, 14), rand(-18, 6)], i * 3);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({ color: 0xffe2a0, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scene.add(dust);

  // Celebration burst: a shower of hearts flying out from the cake
  const burstHearts = [];
  const burstMaterials = [PALETTE.rose, PALETTE.pink, PALETTE.red, PALETTE.gold].map(heartMaterial);

  function burst(count = isSmall ? 26 : 46) {
    for (let i = 0; i < count; i++) {
      const heart = new THREE.Mesh(heartGeometry, pick(burstMaterials));
      heart.position.set(rand(-0.5, 0.5), -1.5, rand(0, 2));
      const angle = rand(0.15, Math.PI - 0.15);
      const speed = rand(6, 12);
      heart.userData = {
        v: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed, rand(-2, 4)),
        spin: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-2, 2)),
        life: 1,
        size: rand(0.35, 0.8),
      };
      heart.scale.setScalar(0.01);
      scene.add(heart);
      burstHearts.push(heart);
    }
  }

  window.addEventListener("birthday:celebrate", () => {
    if (!reducedMotion) burst();
  });
  window.addEventListener("birthday:avatar-click", () => {
    if (!reducedMotion) burst(14);
  });

  function resize() {
    view = { w: window.innerWidth, h: window.innerHeight };
    renderer.setSize(view.w, view.h, false);
    camera.aspect = view.w / view.h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  const camTarget = new THREE.Vector3();
  return (t, dt) => {
    const speed = celebrating ? 2.2 : 1;
    const motion = reducedMotion ? 0 : 1;

    for (const m of floaters) {
      const d = m.userData;
      m.position.y += d.rise * speed * dt * motion;
      m.position.x = d.baseX + Math.sin(t * 0.6 + d.wobble) * 0.4 * motion;
      m.rotation.y += d.spinY * speed * dt * motion;
      m.rotation.x += d.spinX * dt * motion;
      const half = halfSize(m.position.z);
      if (m.position.y > half.y + 2) {
        const p = sidePosition(m.position.z);
        m.position.set(p.x, -half.y - 2, p.z);
        d.baseX = p.x;
      }
    }

    for (let i = burstHearts.length - 1; i >= 0; i--) {
      const h = burstHearts[i];
      const d = h.userData;
      d.v.y -= 7 * dt;
      d.v.multiplyScalar(1 - 0.6 * dt);
      h.position.addScaledVector(d.v, dt);
      h.rotation.x += d.spin.x * dt;
      h.rotation.y += d.spin.y * dt;
      h.rotation.z += d.spin.z * dt;
      d.life -= dt * 0.32;
      const grow = Math.min(1, (1 - d.life) * 8);
      h.scale.setScalar(Math.max(0.001, d.size * grow * Math.min(1, d.life * 3)));
      if (d.life <= 0) {
        scene.remove(h);
        burstHearts.splice(i, 1);
      }
    }

    dust.rotation.y = t * 0.02 * motion;
    dust.material.opacity = 0.6 + Math.sin(t * 1.7) * 0.2;

    // Gentle parallax following the pointer
    camTarget.set(pointer.x * 1.4, -pointer.y * 0.9, 14);
    camera.position.lerp(camTarget, Math.min(1, dt * 2));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
}

// ---------- Boot ----------

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

async function boot() {
  if (!webglAvailable()) return;

  const photo = await new THREE.TextureLoader().loadAsync(PHOTO_URL);
  photo.colorSpace = THREE.SRGBColorSpace;
  photo.anisotropy = 4;
  photo.repeat.set(PHOTO_CROP.size, PHOTO_CROP.size);
  photo.offset.set(PHOTO_CROP.x, PHOTO_CROP.y);

  const frames = [];
  const avatarCanvas = document.querySelector(".avatar__3d");
  if (avatarCanvas) {
    frames.push(createAvatarScene(avatarCanvas, photo));
    document.querySelector(".avatar")?.classList.add("has-3d");
  }
  const bgCanvas = document.querySelector(".scene3d");
  if (bgCanvas) {
    frames.push(createBackgroundScene(bgCanvas));
    bgCanvas.classList.add("is-ready");
  }

  window.addEventListener("pointermove", (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  });
  window.addEventListener("birthday:celebrate", () => (celebrating = true));
  window.addEventListener("birthday:relight", () => (celebrating = false));

  const clock = new THREE.Clock();
  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    frames.forEach((frame) => frame(t, dt));
  };
  // requestAnimationFrame pauses on its own while the tab is hidden
  requestAnimationFrame(function tick() {
    loop();
    requestAnimationFrame(tick);
  });
}

boot().catch((error) => console.warn("3D scene disabled:", error));
