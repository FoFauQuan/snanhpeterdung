const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(pointer: fine)");
const random = (min, max) => min + Math.random() * (max - min);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

onload = () => {
  const c = setTimeout(() => {
    document.body.classList.remove("not-loaded");
    clearTimeout(c);
  }, 400);
};

// Size a canvas to the viewport, keeping it sharp on high-DPI screens
function fitCanvas(canvas, ctx) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height };
}

// Twinkling stars in the background
function createStars(count) {
  const sky = document.querySelector(".sky");
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < count; i++) {
    const star = document.createElement("span");
    star.className = "star";
    star.style.left = `${Math.random() * 100}%`;
    star.style.top = `${Math.random() * 75}%`;
    star.style.setProperty("--size", `${random(1, 3).toFixed(1)}px`);
    star.style.setProperty("--delay", `${random(-5, 0).toFixed(2)}s`);
    star.style.setProperty("--dur", `${random(2.5, 5.5).toFixed(2)}s`);
    fragment.appendChild(star);
  }

  sky.appendChild(fragment);
}

// Confetti on a full-screen canvas: a gentle ambient drizzle plus bursts
const confetti = (() => {
  const canvas = document.querySelector(".confetti");
  const ctx = canvas.getContext("2d");
  const defaultColors = ["#ff6fae", "#ffd36e", "#7ef0d4", "#b9a2ff", "#ff8a6b", "#7cc8ff", "#ffffff"];
  let pieces = [];
  let size = { width: 0, height: 0 };
  let ambientLimit = 0;
  let running = false;

  function createPiece(x, y, vx, vy, colors = defaultColors) {
    return {
      x,
      y,
      vx,
      vy,
      size: random(6, 12),
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI * 2,
      spin: random(-0.125, 0.125),
      tilt: Math.random() * Math.PI * 2,
      round: Math.random() < 0.3,
    };
  }

  function tick() {
    const { width, height } = size;
    ctx.clearRect(0, 0, width, height);

    if (pieces.length < ambientLimit && Math.random() < 0.25) {
      pieces.push(createPiece(Math.random() * width, -16, random(-0.3, 0.3), random(0.8, 1.8)));
    }

    pieces = pieces.filter((p) => p.y < height + 24 && p.x > -40 && p.x < width + 40);

    for (const p of pieces) {
      p.vx *= 0.985;
      p.vy = Math.min(p.vy + 0.12, 2.8);
      p.tilt += 0.06;
      p.rotation += p.spin;
      p.x += p.vx + Math.sin(p.tilt) * 0.5;
      p.y += p.vy;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(1, Math.cos(p.tilt));
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      ctx.restore();
    }

    if (pieces.length || ambientLimit) {
      requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function start() {
    if (!running) {
      running = true;
      requestAnimationFrame(tick);
    }
  }

  size = fitCanvas(canvas, ctx);
  window.addEventListener("resize", () => (size = fitCanvas(canvas, ctx)));

  return {
    // Upward fan by default; spread = 2π gives a full circle (balloon pop)
    burst(x, y, count = 180, { spread = Math.PI * 0.95, speed = 10, colors } = {}) {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
        const velocity = random(speed * 0.4, speed * 1.5);
        pieces.push(createPiece(x, y, Math.cos(angle) * velocity, Math.sin(angle) * velocity, colors));
      }
      start();
    },
    setAmbient(limit) {
      ambientLimit = limit;
      if (limit) start();
    },
  };
})();

// Fireworks behind the content: rockets that rise, burst and fade
const fireworks = (() => {
  const canvas = document.querySelector(".fireworks");
  const ctx = canvas.getContext("2d");
  const palettes = [
    ["#ffd36e", "#fff3c4", "#ffb347"],
    ["#7cc8ff", "#d6efff", "#5d8cff"],
    ["#7ef0d4", "#d3fff5", "#45d3c3"],
    ["#ff8a6b", "#ffd1c2", "#ffd36e"],
    ["#b9a2ff", "#ece6ff", "#7cc8ff"],
    ["#ff6fae", "#ffd1e6", "#ffd36e"],
  ];
  const GRAVITY = 0.12;
  let rockets = [];
  let sparks = [];
  let size = { width: 0, height: 0 };
  let running = false;

  const pickPalette = () => palettes[Math.floor(Math.random() * palettes.length)];

  function explode(x, y, palette = pickPalette(), count = Math.round(random(70, 110))) {
    const ring = Math.random() < 0.35;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + random(-0.05, 0.05);
      const speed = ring ? random(3.6, 4) : random(0.8, 4.6);
      sparks.push({
        x,
        y,
        px: x,
        py: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: random(0.011, 0.02),
        width: random(1.5, 2.6),
        color: palette[i % palette.length],
      });
    }
    start();
  }

  function launch() {
    if (document.hidden) return;
    const { width, height } = size;
    const targetY = random(height * 0.1, height * 0.42);
    rockets.push({
      x: random(width * 0.12, width * 0.88),
      y: height + 10,
      vx: random(-0.8, 0.8),
      vy: -Math.sqrt(2 * GRAVITY * (height + 10 - targetY)),
      palette: pickPalette(),
    });
    start();
  }

  // Tiny short-lived sparks, used for the pointer trail
  function glitter(x, y) {
    for (let i = 0; i < 2; i++) {
      sparks.push({
        x,
        y,
        px: x,
        py: y,
        vx: random(-0.6, 0.6),
        vy: random(-0.6, 0.4),
        life: 1,
        decay: random(0.03, 0.05),
        width: random(1.2, 2),
        color: Math.random() < 0.5 ? "#ffd36e" : "#ffffff",
      });
    }
    start();
  }

  function tick() {
    const { width, height } = size;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    rockets = rockets.filter((r) => {
      r.vy += GRAVITY;
      r.x += r.vx;
      r.y += r.vy;

      ctx.globalAlpha = 1;
      ctx.strokeStyle = r.palette[1];
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(r.x - r.vx * 4, r.y - r.vy * 4);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();

      if (r.vy >= -0.5) {
        explode(r.x, r.y, r.palette);
        return false;
      }
      return true;
    });

    sparks = sparks.filter((s) => {
      s.px = s.x;
      s.py = s.y;
      s.vx *= 0.975;
      s.vy = s.vy * 0.975 + 0.045;
      s.x += s.vx;
      s.y += s.vy;
      s.life -= s.decay;
      if (s.life <= 0) return false;

      // Late sparks crackle a little
      ctx.globalAlpha = s.life < 0.35 ? s.life * random(0.4, 1.6) : s.life;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.px - s.vx * 2, s.py - s.vy * 2);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      return true;
    });

    ctx.globalAlpha = 1;
    if (rockets.length || sparks.length) {
      requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function start() {
    if (!running) {
      running = true;
      requestAnimationFrame(tick);
    }
  }

  size = fitCanvas(canvas, ctx);
  window.addEventListener("resize", () => (size = fitCanvas(canvas, ctx)));

  return {
    launch,
    explode,
    glitter,
    show(count) {
      for (let i = 0; i < count; i++) setTimeout(launch, i * random(220, 420));
    },
  };
})();

// Music-box "Happy Birthday" (public domain melody) and a balloon pop, synthesized with Web Audio
const sound = (() => {
  const NOTES = { G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
  const MELODY = [
    ["G4", 0.75], ["G4", 0.25], ["A4", 1], ["G4", 1], ["C5", 1], ["B4", 2],
    ["G4", 0.75], ["G4", 0.25], ["A4", 1], ["G4", 1], ["D5", 1], ["C5", 2],
    ["G4", 0.75], ["G4", 0.25], ["G5", 1], ["E5", 1], ["C5", 1], ["B4", 1], ["A4", 2],
    ["F5", 0.75], ["F5", 0.25], ["E5", 1], ["C5", 1], ["D5", 1], ["C5", 3],
  ];
  const BEAT = 0.36;
  let audio = null;
  let master = null;
  let enabled = true;
  let voices = [];
  let endTimer = 0;

  function ensureAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audio) {
      audio = new AudioCtx();
      master = audio.createGain();
      master.gain.value = 0.22;
      master.connect(audio.destination);
    }
    if (audio.state === "suspended") audio.resume();
    return audio;
  }

  function tone(freq, start, duration) {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.5, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 1.8 + 0.2);
    gain.connect(master);

    // Triangle body plus a quiet octave for the music-box shimmer
    [["triangle", freq, 1], ["sine", freq * 2, 0.35]].forEach(([type, f, level]) => {
      const osc = audio.createOscillator();
      const oscGain = audio.createGain();
      osc.type = type;
      osc.frequency.value = f;
      oscGain.gain.value = level;
      osc.connect(oscGain).connect(gain);
      osc.start(start);
      osc.stop(start + duration * 1.8 + 0.25);
      voices.push(osc);
    });
  }

  function stop() {
    voices.forEach((osc) => {
      try {
        osc.stop();
      } catch (error) {
        // Already stopped
      }
    });
    voices = [];
    clearTimeout(endTimer);
    document.body.classList.remove("is-playing");
  }

  return {
    playMelody() {
      if (!enabled || !ensureAudio()) return;
      stop();
      let time = audio.currentTime + 0.1;
      for (const [note, beats] of MELODY) {
        tone(NOTES[note], time, beats * BEAT);
        time += beats * BEAT;
      }
      document.body.classList.add("is-playing");
      endTimer = setTimeout(stop, (time - audio.currentTime + 0.5) * 1000);
    },
    pop() {
      if (!enabled || !ensureAudio()) return;
      const length = Math.floor(audio.sampleRate * 0.12);
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 4);
      const noise = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1400;
      noise.buffer = buffer;
      noise.connect(filter).connect(master);
      noise.start();
    },
    stop,
    setEnabled(value) {
      enabled = value;
      if (!value) stop();
    },
  };
})();

// Rotating wishes under the title
function setupTagline() {
  const text = document.querySelector(".tagline__text");
  const lines = [
    text.textContent,
    "Chúc anh tuổi mới thật nhiều sức khỏe và niềm vui",
    "Công việc thuận lợi, thành công rực rỡ",
    "Luôn bình an bên những người thân yêu",
    "Và năm nay nhất định phải sớm có bồ nha anh!",
  ];
  let index = 0;

  if (reducedMotion.matches) return;

  setInterval(async () => {
    if (document.hidden) return;
    text.classList.add("is-leaving");
    await wait(400);
    index = (index + 1) % lines.length;
    text.textContent = lines[index];
    text.classList.remove("is-leaving");
    text.classList.add("is-entering");
    // Force a reflow so the entering state applies before transitioning back
    void text.offsetWidth;
    text.classList.remove("is-entering");
  }, 4200);
}

// Tap a balloon to pop it; it floats back up a few seconds later
function setupBalloons() {
  document.querySelectorAll(".balloon").forEach((balloon) => {
    const body = balloon.querySelector("span");

    body.addEventListener("click", (event) => {
      event.stopPropagation();
      if (balloon.classList.contains("is-popped")) return;

      const rect = body.getBoundingClientRect();
      const color = getComputedStyle(body).backgroundColor;
      balloon.classList.add("is-popped");
      sound.pop();
      if (!reducedMotion.matches) {
        confetti.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 60, {
          spread: Math.PI * 2,
          speed: 6,
          colors: [color, "#ffffff", "#ffd36e"],
        });
      }

      setTimeout(() => {
        balloon.classList.remove("is-popped");
        balloon.style.animation = "none";
        void balloon.offsetWidth;
        balloon.style.animation = "";
      }, 4000);
    });
  });
}

// Tap the sky for a firework; on desktop the pointer leaves a glitter trail
function setupSkyEffects() {
  if (reducedMotion.matches) return;

  document.addEventListener("click", (event) => {
    if (event.target.closest("button, .cake, .balloon, .wish, .avatar")) return;
    fireworks.explode(event.clientX, event.clientY);
  });

  if (finePointer.matches) {
    let last = 0;
    document.addEventListener("pointermove", (event) => {
      const now = performance.now();
      if (now - last < 40) return;
      last = now;
      fireworks.glitter(event.clientX, event.clientY);
    });
  }
}

// Type text into an element; resolves false if cancelled
let typingRun = 0;
async function typeText(element, text) {
  const run = ++typingRun;
  element.textContent = "";
  element.classList.add("is-typing");

  for (let i = 1; i <= text.length; i++) {
    if (run !== typingRun) return false;
    element.textContent = text.slice(0, i);
    await wait(/[,.!]/.test(text[i - 1]) ? 220 : 26);
  }

  element.classList.remove("is-typing");
  return true;
}

// Countdown, blow out, celebrate; or relight
function setupCandles() {
  const cake = document.querySelector(".cake");
  const button = document.querySelector("#blow-button");
  const label = button.querySelector(".btn__label");
  const wish = document.querySelector(".wish");
  const hint = document.querySelector(".hint");
  const countdown = document.querySelector(".countdown");
  const countdownNum = countdown.querySelector(".countdown__num");
  const wishText = wish.querySelector(".wish__full").textContent.trim();
  const typed = wish.querySelector(".wish__typed");
  let busy = false;

  wish.querySelector(".wish__ghost").textContent = wishText;

  async function runCountdown() {
    countdown.hidden = false;
    window.dispatchEvent(new CustomEvent("birthday:countdown"));
    for (const n of [3, 2, 1]) {
      countdownNum.textContent = n;
      countdownNum.classList.remove("is-ticking");
      void countdownNum.offsetWidth;
      countdownNum.classList.add("is-ticking");
      await wait(800);
    }
    countdown.hidden = true;
  }

  async function celebrate() {
    cake.classList.add("is-out");
    document.body.classList.add("is-celebrating");
    button.classList.add("btn--ghost");
    label.textContent = "Thắp lại nến";
    hint.hidden = true;
    wish.hidden = false;
    wish.classList.remove("is-typed");

    sound.playMelody();
    window.dispatchEvent(new CustomEvent("birthday:celebrate"));

    if (!reducedMotion.matches) {
      const rect = cake.getBoundingClientRect();
      confetti.burst(rect.left + rect.width / 2, rect.top + rect.height * 0.25);
      fireworks.show(7);
    }

    // On short screens the wish card pushes the button below the fold
    button.scrollIntoView({ block: "nearest", behavior: reducedMotion.matches ? "auto" : "smooth" });

    if (reducedMotion.matches) {
      typed.textContent = wishText;
    } else if (!(await typeText(typed, wishText))) {
      return;
    }
    wish.classList.add("is-typed");
  }

  function relight() {
    typingRun++;
    sound.stop();
    window.dispatchEvent(new CustomEvent("birthday:relight"));
    cake.classList.remove("is-out");
    document.body.classList.remove("is-celebrating");
    button.classList.remove("btn--ghost");
    label.textContent = "Thổi nến";
    typed.textContent = "";
    typed.classList.remove("is-typing");
    wish.classList.remove("is-typed");
    wish.hidden = true;
    hint.hidden = false;
  }

  async function toggleCandles() {
    if (busy) return;

    if (cake.classList.contains("is-out")) {
      relight();
      return;
    }

    busy = true;
    button.setAttribute("aria-disabled", "true");
    await runCountdown();
    busy = false;
    button.removeAttribute("aria-disabled");
    celebrate();
  }

  button.addEventListener("click", toggleCandles);
  cake.addEventListener("click", toggleCandles);
}

function setupSoundToggle() {
  const toggle = document.querySelector(".sound-toggle");

  toggle.addEventListener("click", () => {
    const enabled = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(enabled));
    sound.setEnabled(enabled);
    if (enabled && document.body.classList.contains("is-celebrating")) sound.playMelody();
  });
}

// Fireworks pace: occasional before the wish, frequent while celebrating
function scheduleFireworks() {
  if (reducedMotion.matches) return;

  const next = () => {
    const celebrating = document.body.classList.contains("is-celebrating");
    fireworks.launch();
    setTimeout(next, celebrating ? random(900, 2000) : random(4500, 8000));
  };

  setTimeout(() => fireworks.show(3), 2600);
  setTimeout(next, 6000);
}

createStars(window.innerWidth < 640 ? 50 : 110);
setupTagline();
setupBalloons();
setupSkyEffects();
setupCandles();
setupSoundToggle();
scheduleFireworks();

if (!reducedMotion.matches) {
  setTimeout(() => confetti.setAmbient(window.innerWidth < 640 ? 24 : 48), 2200);
}
