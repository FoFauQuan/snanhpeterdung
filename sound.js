// All sound is synthesized with Web Audio: rockets, bursts, crackle, countdown drum, and a
// bell version of "Auld Lang Syne" (a traditional melody). Browsers only allow it after a tap.

const NOTES = { C4: 261.63, D4: 293.66, F4: 349.23, G4: 392, A4: 440, C5: 523.25, D5: 587.33 };
const MELODY = [
  ["C4", 1], ["F4", 1.5], ["F4", 0.5], ["F4", 1], ["A4", 1], ["G4", 1.5], ["F4", 0.5], ["G4", 1], ["A4", 1],
  ["F4", 1.5], ["F4", 0.5], ["A4", 1], ["C5", 1], ["D5", 3], ["D5", 1],
  ["C5", 1.5], ["A4", 0.5], ["A4", 1], ["F4", 1], ["G4", 1.5], ["F4", 0.5], ["G4", 1], ["A4", 1],
  ["F4", 1.5], ["D4", 0.5], ["D4", 1], ["C4", 1], ["F4", 3], ["D5", 1],
  ["C5", 1.5], ["A4", 0.5], ["A4", 1], ["F4", 1], ["G4", 1.5], ["F4", 0.5], ["G4", 1], ["D5", 1],
  ["C5", 1.5], ["A4", 0.5], ["A4", 1], ["C5", 1], ["D5", 3], ["D5", 1],
  ["C5", 1.5], ["A4", 0.5], ["A4", 1], ["F4", 1], ["G4", 1.5], ["F4", 0.5], ["G4", 1], ["A4", 1],
  ["F4", 1.5], ["D4", 0.5], ["D4", 1], ["C4", 1], ["F4", 4],
];
const BEAT = 0.52;

export function createSound() {
  let audio = null;
  let master, dry, echo, noise, crackles, music;
  let enabled = false;
  let busy = 0;

  function build() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    audio = new AudioCtx();
    const rate = audio.sampleRate;
    const fill = (seconds, fn) => {
      const buffer = audio.createBuffer(1, Math.floor(rate * seconds), rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = fn(i / data.length, i);
      return buffer;
    };
    noise = fill(1.5, () => Math.random() * 2 - 1);
    let pop = 0;
    crackles = fill(1.3, (f) => {
      if (Math.random() < 0.0016) pop = 1;
      pop *= 0.985;
      return (Math.random() * 2 - 1) * pop * (1 - f);
    });

    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 8;
    master = audio.createGain();
    master.gain.value = 0;
    dry = audio.createGain();
    // Booms rolling back off the buildings
    echo = audio.createConvolver();
    echo.buffer = fill(2, (f) => (Math.random() * 2 - 1) * Math.pow(1 - f, 3.2));
    const echoLevel = audio.createGain();
    echoLevel.gain.value = 0.35;
    dry.connect(master);
    dry.connect(echo).connect(echoLevel).connect(master);
    master.connect(limiter).connect(audio.destination);
    return true;
  }

  function voice(pan, level, attack, decay, at) {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    const panner = audio.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner).connect(dry);
    return gain;
  }

  function play(source, at, length) {
    busy++;
    source.onended = () => busy--;
    source.start(at);
    source.stop(at + length);
  }

  function noiseHit(buffer, pan, level, decay, from, to, at) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + decay);
    source.connect(filter).connect(voice(pan, level, 0.004, decay, at));
    play(source, at, decay + 0.05);
  }

  function sweep(pan, level, decay, from, to, at, type = "sine") {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + decay);
    osc.connect(voice(pan, level, 0.006, decay, at));
    play(osc, at, decay + 0.05);
  }

  const effects = {
    launch(at, pan) {
      if (Math.random() < 0.4) sweep(pan, 0.035, 0.9, 700, 1900 + Math.random() * 600, at);
      noiseHit(noise, pan, 0.12, 0.35, 700, 200, at);
    },
    mine(at, pan) {
      noiseHit(noise, pan, 0.2, 0.3, 1100, 160, at);
    },
    boom(at, pan, size) {
      // Light arrives before sound
      const heard = at + 0.12 + Math.random() * 0.12;
      noiseHit(noise, pan, 0.55 * size, 0.85, 1500, 90, heard);
      sweep(pan, 0.7 * size, 0.5, 105, 34, heard);
    },
    crackle(at, pan) {
      noiseHit(crackles, pan, 0.4, 1.2, 9000, 5000, at + 0.1);
    },
  };

  function stopMelody() {
    if (!music) return;
    music.gain.cancelScheduledValues(audio.currentTime);
    music.gain.setTargetAtTime(0, audio.currentTime, 0.15);
    music = null;
  }

  function playMelody(delay = 0) {
    if (!enabled) return;
    stopMelody();
    music = audio.createGain();
    music.gain.value = 0.5;
    music.connect(dry);
    let at = audio.currentTime + delay;
    for (const [note, beats] of MELODY) {
      // A bell: the note, its octave and one bright partial
      [[1, 0.5, 2.2], [2, 0.22, 1.5], [3.01, 0.1, 0.7]].forEach(([ratio, level, ring]) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = NOTES[note] * 2 * ratio;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + ring);
        osc.connect(gain).connect(music);
        osc.start(at);
        osc.stop(at + ring + 0.05);
      });
      at += beats * BEAT;
    }
  }

  window.addEventListener("city:sound", ({ detail: { kind, pan, size } }) => {
    if (!enabled || busy > 36 || document.hidden) return;
    effects[kind](audio.currentTime, pan, size);
  });

  return {
    playMelody,
    stopMelody,
    // One drum beat per second of the final countdown
    tick(n) {
      if (!enabled) return;
      const at = audio.currentTime;
      sweep(0, 0.8, 0.3, n <= 3 ? 220 : 160, 50, at);
      sweep(0, 0.12, 0.18, n <= 3 ? 1320 : 880, n <= 3 ? 1310 : 870, at, "triangle");
    },
    // Must be called from a click the first time
    setEnabled(value) {
      if (value && !audio && !build()) return false;
      enabled = value;
      if (audio) {
        if (value) audio.resume();
        master.gain.setTargetAtTime(value ? 0.8 : 0, audio.currentTime, 0.05);
      }
      return enabled;
    },
  };
}
