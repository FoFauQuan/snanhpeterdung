// Draws the city and the fireworks. main.js owns the clock and tells this module, through
// window events, when the last ten seconds start, when it is midnight and when to calm down.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { createCity } from "./city.js";
import { createFireworks, pick, rand } from "./fireworks.js";
import { createShow } from "./show.js";

const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = Math.min(window.innerWidth, window.innerHeight) < 640;
const canvas = document.querySelector(".scene");
const panel = document.querySelector(".panel");

// Best looking first; the page steps down by itself when frames run slow
const QUALITY = [
  { ratio: 1.5, reflection: 768 },
  { ratio: 1.2, reflection: 640 },
  { ratio: 1, reflection: 512 },
  { ratio: 0.8, reflection: 384 },
  { ratio: 0.6, reflection: 256 },
];

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 1600);
  const fireworks = createFireworks(scene, { small, calm });
  const city = createCity(scene, fireworks.flashUniforms, { small });

  const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const halfWidth = () => halfTan * camera.aspect * (home.z + 12);
  const home = new THREE.Vector3(0, 9, 125);
  const aim = new THREE.Vector3();
  // Height of the top edge of the picture, above the river bank
  const skyTop = () => home.y + Math.tan(tilt + Math.atan(halfTan)) * home.z;
  const show = createShow(fireworks, { calm, halfWidth, skyTop });

  // Edges are smoothed with FXAA at the end: multisampling this buffer doubled the frame time
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.65, 0.5));
  composer.addPass(new OutputPass());
  const smooth = new ShaderPass(FXAAShader);
  composer.addPass(smooth);

  let level = small ? 1 : 0;

  // Tilt the camera so the river bank sits just above the clock, whatever the window's shape
  let aimY = 0;
  let tilt = 0;
  function frame() {
    const text = panel.offsetHeight - parseFloat(getComputedStyle(panel).paddingTop);
    const bank = THREE.MathUtils.clamp((text + 14) / window.innerHeight, 0.26, 0.46);
    tilt = Math.atan((1 - 2 * bank) * halfTan) - Math.atan(home.y / home.z);
    aimY = home.y + Math.tan(tilt) * home.z;
  }
  new ResizeObserver(frame).observe(panel);

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const q = QUALITY[level];
    const ratio = Math.min(window.devicePixelRatio || 1, q.ratio);

    camera.aspect = width / height;
    // Step back on narrow screens so both famous towers stay in frame
    home.z = THREE.MathUtils.clamp(39 / (halfTan * camera.aspect) - 18, 132, 215);
    camera.position.copy(home);
    camera.updateProjectionMatrix();
    frame();
    aim.y = aimY;

    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    smooth.uniforms.resolution.value.set(1 / (width * ratio), 1 / (height * ratio));
    city.setReflection(small ? Math.min(384, q.reflection) : q.reflection);
    city.setPointScale((height * ratio) / (2 * halfTan));
    fireworks.setView(camera.aspect, height * ratio);
  }
  window.addEventListener("resize", resize);
  resize();

  // ---------- Page events ----------

  const root = document.documentElement;
  const enter = {
    waiting() {
      city.sign(root.dataset.year);
      city.setParty(0);
      show.wait();
    },
    final() {
      city.setParty(0.6);
      show.hold();
    },
    show() {
      city.sign(root.dataset.year, "#ff5a4a");
      city.setParty(1);
      show.start(root.dataset.year);
    },
  };
  window.addEventListener("city:mode", (e) => enter[e.detail]());
  window.addEventListener("city:tick", (e) => city.sign(String(e.detail), "#ffffff"));
  // The clock may already be running by the time three.js has loaded
  document.fonts.ready.then(() => enter[root.dataset.mode || "waiting"]());

  fireworks.onEvent((kind, position, size) => {
    const pan = THREE.MathUtils.clamp(position.x / 70, -0.8, 0.8);
    window.dispatchEvent(new CustomEvent("city:sound", { detail: { kind, pan, size } }));
  });

  // Tap the sky: a rocket goes up and bursts right there
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 6);
  canvas.addEventListener("pointerdown", (e) => {
    ray.setFromCamera(new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2), camera);
    const target = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!target) return;
    target.y = Math.max(target.y, 20);
    fireworks.launch(pick(["peony", "chrysanthemum", "palm", "ring", "crossette", "dahlia"]), target, { duration: 0.75, r: rand(16, 21) });
  });

  const pointer = new THREE.Vector2();
  window.addEventListener("pointermove", (e) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  });

  // ---------- Loop ----------

  let last = 0;
  let t = 0;
  let samples = [];
  let settle = 3; // ignore the first moments, while shaders compile

  function watchSpeed(raw) {
    if (settle > 0) {
      settle -= raw;
      return;
    }
    if (raw > 0.4) return; // the tab was in the background
    samples.push(raw);
    if (samples.length < 60) return;
    // The mean, not the median: an overloaded GPU shows up as a few very long frames
    const mean = samples.reduce((a, b) => a + b) / samples.length;
    samples = [];
    if (mean > 0.021 && level < QUALITY.length - 1) {
      level++;
      settle = 0.8;
      resize();
    }
  }

  renderer.setAnimationLoop((now) => {
    const raw = last ? (now - last) / 1000 : 0.016;
    last = now;
    const dt = Math.min(raw, 0.05);
    t += dt;
    watchSpeed(raw);

    if (!calm) {
      const sway = Math.sin(t * 0.09) * 2.5;
      camera.position.x += (pointer.x * 5 + sway - camera.position.x) * Math.min(1, dt * 1.5);
      camera.position.y += (home.y - pointer.y * 1.6 - camera.position.y) * Math.min(1, dt * 1.5);
    }
    aim.y += (aimY - aim.y) * Math.min(1, dt * 2);
    camera.lookAt(aim);

    show.update(dt);
    fireworks.update(dt);
    city.update(t, dt);
    composer.render(dt);
  });

  canvas.classList.add("is-ready");
}

try {
  start();
} catch (error) {
  // No WebGL: the clock still runs over the painted CSS sky
  console.warn("3D scene disabled:", error);
}
