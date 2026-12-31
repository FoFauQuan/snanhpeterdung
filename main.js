// The clock and the page's state. Three modes, mirrored on <html data-mode>:
//   waiting → counting down   final → last ten seconds   show → it is the new year
import { createSound } from "./sound.js";

const SECOND = 1000;
const DAY = 86400 * SECOND;
const VIETNAM = 7 * 3600 * SECOND;
const SHOW_TIME = 15 * 60 * SECOND; // the city fires from 0:00 to 0:15
const PREVIEW_TIME = 66 * SECOND;
const PREVIEW_LEAD = 10 * SECOND;

const root = document.documentElement;
const $ = (selector) => document.querySelector(selector);
const finalNumber = $(".final");
const previewButton = $("#preview");
const soundButton = $("#sound");
const fullscreenButton = $("#fullscreen");
const units = Object.fromEntries([...document.querySelectorAll("[data-unit]")].map((el) => [el.dataset.unit, el]));

const sound = createSound();
let mode = null;
let preview = null; // moment a previewed midnight happens, or null
let soundOn = false;
let soundChosen = false; // the visitor used the sound button, so stop deciding for them
let lastTick = null;

// 0:00 on 1 January in Vietnam
const newYear = (year) => Date.UTC(year, 0, 1) - VIETNAM;
const yearInVietnam = (now) => new Date(now + VIETNAM).getUTCFullYear();

// Which midnight matters right now, and how far away it is (negative = already passed)
function read(now) {
  const year = yearInVietnam(now);
  const sinceReal = now - newYear(year);
  const untilReal = newYear(year + 1) - now;
  const realIsClose = sinceReal < SHOW_TIME || untilReal <= PREVIEW_LEAD;

  if (preview !== null && (realIsClose || now - preview > PREVIEW_TIME)) stopPreview();
  if (preview !== null) return { year: year + 1, left: preview - now };
  if (sinceReal < SHOW_TIME) return { year, left: -sinceReal };
  return { year: year + 1, left: untilReal };
}

function setMode(next) {
  if (next === mode) return;
  const previous = mode;
  mode = next;
  root.dataset.mode = next;
  $(".greeting").hidden = next !== "show";
  $(".count").hidden = next === "show";
  if (next !== "final") finalNumber.textContent = "";
  if (next === "show") sound.playMelody(previous === "final" ? 1.6 : 0);
  if (next === "waiting") sound.stopMelody();
  lastTick = null;
  window.dispatchEvent(new CustomEvent("city:mode", { detail: next }));
}

function setYear(year) {
  if (root.dataset.year === String(year)) return;
  root.dataset.year = year;
  document.querySelectorAll("[data-year-text]").forEach((el) => (el.textContent = year));
}

// Each digit gets its own fixed-width cell so the clock never jitters
function writeUnit(name, value) {
  const el = units[name].querySelector(".clock__num");
  const text = String(value).padStart(2, "0");
  if (el.dataset.value === text) return;
  el.dataset.value = text;
  el.replaceChildren(...[...text].map((digit) => Object.assign(document.createElement("span"), { textContent: digit })));
}

function tick() {
  const now = Date.now();
  const { year, left } = read(now);
  setYear(year);

  if (left <= 0) {
    setMode("show");
  } else {
    const seconds = Math.ceil(left / SECOND);
    setMode(seconds <= 10 ? "final" : "waiting");

    const days = Math.floor(seconds / 86400);
    units.days.hidden = days === 0;
    writeUnit("days", days);
    writeUnit("hours", Math.floor(seconds / 3600) % 24);
    writeUnit("minutes", Math.floor(seconds / 60) % 60);
    writeUnit("seconds", seconds % 60);

    if (mode === "final" && seconds !== lastTick) {
      lastTick = seconds;
      const number = document.createElement("span");
      number.textContent = seconds;
      finalNumber.replaceChildren(number);
      sound.tick(seconds);
      window.dispatchEvent(new CustomEvent("city:tick", { detail: seconds }));
    }
  }

  previewButton.textContent = preview === null ? "Xem trước giao thừa" : "Quay lại đếm ngược";
  previewButton.hidden = preview === null && mode !== "waiting";
  // Wake just after the next change of second
  const wait = left > 0 ? left % SECOND || SECOND : SECOND - ((now - newYear(year)) % SECOND);
  setTimeout(tick, Math.min(wait + 4, 250));
}

function setSound(on) {
  soundOn = sound.setEnabled(on);
  soundButton.textContent = soundOn ? "Tắt tiếng" : "Bật tiếng";
}

function stopPreview() {
  preview = null;
}

previewButton.addEventListener("click", () => {
  if (preview !== null) {
    stopPreview();
    return;
  }
  if (!soundChosen) setSound(true);
  preview = Date.now() + PREVIEW_LEAD;
});

soundButton.addEventListener("click", () => {
  soundChosen = true;
  setSound(!soundOn);
  if (soundOn && mode === "show") sound.playMelody();
});

if (document.fullscreenEnabled) {
  fullscreenButton.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.requestFullscreen().catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => {
    fullscreenButton.textContent = document.fullscreenElement ? "Thoát toàn màn hình" : "Toàn màn hình";
  });
} else {
  fullscreenButton.hidden = true;
}

tick();
