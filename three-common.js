// Shared three.js helpers for the birthday page's 3D scenes
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isSmall = window.innerWidth < 640;

export const PALETTE = {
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

export const rand = (min, max) => min + Math.random() * (max - min);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

// ---------- Shared geometry ----------

export function createHeartGeometry(depth = 4) {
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

export const heartGeometry = createHeartGeometry();

// Every renderer, so the page can lower the resolution of all of them when frames run slow
export const renderers = [];
const MAX_PIXEL_RATIO = 1.5;

export function setLowQuality() {
  renderers.forEach((r) => r.setPixelRatio(1));
}

export function createRenderer(canvas, { antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderers.push(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  return renderer;
}

export function createEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return env;
}

export function heartMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.05,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.55,
  });
}
