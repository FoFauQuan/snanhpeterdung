// What gets fired when: quiet shells while waiting, and the choreographed New Year show.
import * as THREE from "three";
import { COLORS, rand, pick } from "./fireworks.js";
import { BRIDGE, LANDMARK } from "./city.js";

const COLOR_LIST = Object.values(COLORS);
const SHOW_LENGTH = 66;

export function createShow(fireworks, { calm = false, halfWidth, skyTop }) {
  let cues = [];
  let clock = 0;
  let mode = "waiting";
  let year = "2027";
  let nextAmbient = 0.6;

  const sky = (low = 36, high = 62) => new THREE.Vector3(rand(-0.8, 0.8) * Math.min(halfWidth(), 78), Math.min(rand(low, high), skyTop() - rand(8, 16)), rand(-34, 4));
  const barge = (f) => new THREE.Vector3(f * Math.min(halfWidth() * 0.75, 58), 0.7, 11);
  const cue = (at, fn) => cues.push({ at, fn });
  const every = (from, to, step, fn) => {
    for (let t = from, i = 0; t < to; t += step, i++) cue(t + rand(-0.06, 0.06), () => fn(i));
  };
  const fire = (types, low, high, options) => fireworks.launch(pick(types), sky(low, high), options);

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
      fireworks.fan(barge(-1), { count: 5, lean: 0.35, spread: 0.5, color: COLOR_LIST[i % COLOR_LIST.length] });
      fireworks.fan(barge(1), { count: 5, lean: -0.35, spread: 0.5, color: COLOR_LIST[i % COLOR_LIST.length] });
    });

    // 2. Colour: round shells across the whole sky
    every(4.4, 16, 0.34, () => fire(["peony", "dahlia", "chrysanthemum", "peony"], 34, 62));

    // 3. Gold: willows, and a curtain of fire off Ba Son bridge
    cue(16.5, () => fireworks.waterfall(BRIDGE.a, BRIDGE.a.clone().lerp(BRIDGE.b, 0.62), 9));
    every(16.8, 26, 0.65, () => fire(["willow"], 46, 64));
    every(18, 26, 2, () => fire(["strobe"], 32, 44));

    // 4. Shapes: rings, palms and crossettes
    every(27, 39, 0.42, () => fire(["ring", "palm", "crossette", "palm", "ring"], 34, 60));
    cue(33, () => landmark(COLORS.cyan));

    // 5. Comets running back and forth along the river
    every(39, 48, 0.16, (i) => {
      const f = Math.abs(((i * 0.11) % 2) - 1) * 2 - 1;
      fireworks.fan(barge(f), { count: 1, lean: f * -0.45, speed: 46, color: COLOR_LIST[i % COLOR_LIST.length] });
    });
    every(40, 48, 0.7, () => fire(["strobe", "peony"], 44, 62));

    // 6. Finale
    every(48.5, 58, 0.2, () => fire(["peony", "dahlia", "chrysanthemum", "palm", "ring", "crossette"], 30, 66, { r: rand(18, 25) }));
    every(49, 58, 1.5, (i) => [-0.9, -0.3, 0.3, 0.9].forEach((f) => fireworks.fan(barge(f), { count: 7, color: COLOR_LIST[(i * 3) % COLOR_LIST.length] })));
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
          fire(["peony", "chrysanthemum", "willow", "palm", "ring", "crossette", "dahlia", "strobe"], 34, 60);
          if (Math.random() < 0.35) fireworks.after(0.35, () => fire(["peony", "chrysanthemum"], 34, 56, { r: 14 }));
          nextAmbient = rand(1.3, 2.6);
        }
      }
    },
  };
}
