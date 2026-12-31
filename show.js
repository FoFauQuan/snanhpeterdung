// What gets fired when: quiet shells while waiting, and the choreographed New Year show.
import * as THREE from "three";
import { COLORS, WHEEL, rand, pick } from "./fireworks.js";
import { BRIDGE, LANDMARK } from "./city.js";

const COLOURFUL = ["rainbow", "layers", "bouquet", "chameleon", "peony", "dahlia", "chrysanthemum"];
const SHOW_LENGTH = 66;

export function createShow(fireworks, { calm = false, halfWidth, skyTop }) {
  let cues = [];
  let clock = 0;
  let mode = "waiting";
  let year = "2027";
  let nextAmbient = 0.6;

  const sky = (low = 36, high = 62) => new THREE.Vector3(rand(-0.8, 0.8) * Math.min(halfWidth(), 78), Math.min(rand(low, Math.max(high, skyTop() - 22)), skyTop() - rand(8, 16)), rand(-34, 4));
  const barge = (f) => new THREE.Vector3(f * Math.min(halfWidth() * 0.75, 58), 0.7, 11);
  const cue = (at, fn) => cues.push({ at, fn });
  const every = (from, to, step, fn) => {
    for (let t = from, i = 0; t < to; t += step, i++) cue(t + rand(-0.06, 0.06), () => fn(i));
  };
  // Narrow screens get smaller shells, spread up the taller sky instead of piled in the middle
  const scale = () => Math.min(1, Math.max(0.55, halfWidth() / 66));
  const fire = (types, low, high, { r = rand(20, 25), ...options } = {}) =>
    fireworks.launch(pick(types), sky(low, high), { r: r * scale(), ...options });

  // A row of shells across the sky, each the next colour of the rainbow
  function volley(type, height, { count = 6, step = 0.1, r = 16, shift = 0 } = {}) {
    count = Math.max(3, Math.round(count * scale()));
    height += Math.max(0, skyTop() - 80) * rand(0, 0.8);
    for (let i = 0; i < count; i++) {
      const f = (i / (count - 1)) * 2 - 1;
      const y = Math.min(height + (1 - f * f) * 7, skyTop() - 9);
      const to = new THREE.Vector3(f * Math.min(halfWidth() * 0.82, 82), y, rand(-20, -4));
      fireworks.after(i * step, () => fireworks.launch(type, to, { r: r * scale(), a: WHEEL[(shift + i * 2) % WHEEL.length] }));
    }
  }

  // Landmark 81 shoots comets from its stepped rooftops, like it does on the night itself
  function landmark(color) {
    [[0, 48, 0], [-2.9, 42, -0.5], [2.9, 38, 0.5], [-5.8, 23, -0.9], [5.8, 19.5, 0.9]].forEach(([dx, y, lean], i) =>
      fireworks.after(i * 0.12, () =>
        fireworks.fan(new THREE.Vector3(LANDMARK.x + dx, y, LANDMARK.z + 1), { count: 5, spread: 0.7, lean, speed: 25, color })
      )
    );
  }

  const writeYear = () => {
    const width = Math.min(72, halfWidth() * 1.5);
    fireworks.word(year, new THREE.Vector3(0, Math.min(66, skyTop() - 5 - width * 0.15), -8), width);
  };

  function compose() {
    cues = [];
    clock = 0;

    if (calm) {
      cue(0, writeYear);
      every(5, SHOW_LENGTH - 6, 3.4, () => fire(["willow", "chrysanthemum"], 40, 58));
      return;
    }

    // 1. Midnight: the year in the sky, comets from every barge
    cue(0, writeYear);
    cue(0, () => [-1, -0.5, 0, 0.5, 1].forEach((f) => fireworks.fan(barge(f), { count: 9, color: COLORS.gold, speed: 38 })));
    cue(0.5, () => landmark(COLORS.red));
    every(1.6, 5, 0.85, (i) => {
      fireworks.fan(barge(-1), { count: 5, lean: 0.35, spread: 0.5, color: WHEEL[i % WHEEL.length] });
      fireworks.fan(barge(1), { count: 5, lean: -0.35, spread: 0.5, color: WHEEL[i % WHEEL.length] });
    });

    // 2. Colour: round shells across the whole sky
    every(3.6, 16, 0.25, () => fire(COLOURFUL, 32, 62));
    every(4, 16, 3, (i) => volley(i % 2 ? "peony" : "chameleon", 40, { shift: i * 3 }));

    // 3. Gold: willows, and a curtain of fire off Ba Son bridge
    cue(16.5, () => fireworks.waterfall(BRIDGE.a, BRIDGE.a.clone().lerp(BRIDGE.b, 0.62), 9));
    every(16.8, 26, 0.38, (i) => fire(["willow"], 44, 64, { a: [COLORS.gold, COLORS.pink, COLORS.gold, COLORS.mint, COLORS.violet][i % 5] }));
    every(18, 26, 1, (i) => fire(["strobe"], 32, 46, { a: WHEEL[(i * 4) % WHEEL.length] }));

    // 4. Shapes: rings, palms and crossettes
    every(26.5, 39, 0.28, () => fire(["ring", "palm", "crossette", "layers", "bouquet"], 32, 62));
    every(28, 39, 3.5, (i) => volley("ring", 42, { shift: i * 4, r: 17 }));
    cue(33, () => landmark(COLORS.cyan));

    // 5. Comets running back and forth along the river
    every(39, 48, 0.16, (i) => {
      const f = Math.abs(((i * 0.11) % 2) - 1) * 2 - 1;
      fireworks.fan(barge(f), { count: 1, lean: f * -0.45, speed: 46, color: WHEEL[i % WHEEL.length] });
    });
    every(40, 48, 0.35, () => fire(["bouquet", "rainbow", "layers", "strobe"], 42, 62));

    // 6. Finale
    every(48.5, 58, 0.14, () => fire([...COLOURFUL, "palm", "ring", "crossette"], 30, 66, { r: rand(18, 26) }));
    every(49.5, 58, 2.4, (i) => volley("peony", 36, { shift: i * 3, count: 7, step: 0.04 }));
    every(49, 58, 1.5, (i) => [-0.9, -0.3, 0.3, 0.9].forEach((f) => fireworks.fan(barge(f), { count: 7, color: WHEEL[(i * 3) % WHEEL.length] })));
    every(58, 59.4, 0.14, () => fire(["willow"], 44, 66, { r: 27 }));
    cue(58.6, () => landmark(COLORS.gold));
  }

  return {
    start(forYear) {
      year = String(forYear);
      mode = "show";
      compose();
    },
    wait() {
      mode = "waiting";
      cues = [];
      nextAmbient = 1.5;
    },
    // Hold fire during the last ten seconds, so midnight lands on a dark sky
    hold() {
      mode = "hold";
      cues = [];
    },
    update(dt) {
      if (mode === "show") {
        clock += dt;
        const due = cues.filter((c) => c.at <= clock);
        if (due.length) cues = cues.filter((c) => c.at > clock);
        due.forEach((c) => c.fn());
        if (clock > SHOW_LENGTH) compose(); // runs again until the page says stop
      } else if (mode === "waiting" && !calm) {
        nextAmbient -= dt;
        if (nextAmbient <= 0) {
          fire([...COLOURFUL, "willow", "palm", "ring", "crossette", "strobe"], 32, 60);
          if (Math.random() < 0.55) fireworks.after(0.3, () => fire(COLOURFUL, 32, 58, { r: 17 }));
          nextAmbient = rand(0.7, 1.4);
        }
      }
    },
  };
}
