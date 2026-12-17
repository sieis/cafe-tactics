// All sound is generated locally. The first user gesture unlocks the audio device.
let context, sfxBus, musicBus, timer;
let soundOn = true;
let musicOn = false;
let lastBrew = -Infinity;
let brewIndex = 0;
let bar = 0;

export function unlockAudio() {
  if (!globalThis.AudioContext || (!soundOn && !musicOn)) return;
  if (!context) {
    try {
      context = new AudioContext();
    } catch {
      return; // The game still works without an audio device.
    }
    document.addEventListener('visibilitychange', updateBuses);
    updateBuses();
  }
  if (context.state === 'suspended') context.resume().catch(() => {});
}

export function setSound(enabled) {
  soundOn = enabled;
  updateBuses();
}

export function setMusic(enabled) {
  musicOn = enabled;
  updateBuses();
}

// Fade out queued notes on the old bus, even if the player unmutes immediately.
function bus(current, enabled) {
  if (!enabled) {
    current?.gain.setTargetAtTime(0, context.currentTime, 0.008);
    return null;
  }
  if (current) return current;
  const output = context.createGain();
  output.connect(context.destination);
  return output;
}

function updateBuses() {
  if (!context) return;
  sfxBus = bus(sfxBus, soundOn && !document.hidden);
  const start = !musicBus;
  musicBus = bus(musicBus, musicOn && !document.hidden);
  if (!musicBus) clearTimeout(timer);
  else if (start) playBar(context.currentTime);
}

const hz = midi => 440 * 2 ** ((midi - 69) / 12);

function tone(output, time, frequency, volume, duration, attack = 0.005, wave = 'sine') {
  const note = context.createOscillator();
  const envelope = context.createGain();
  note.type = wave;
  note.frequency.value = frequency;
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(volume, time + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  note.connect(envelope).connect(output);
  note.start(time);
  note.stop(time + duration);
}

export function playSound(name) {
  if (!soundOn) return;
  unlockAudio();
  if (!sfxBus) return;
  const now = context.currentTime;
  if (name === 'brew') {
    // A ceramic tap with an inharmonic overtone. Soften the sound on a long hold.
    const gap = now - lastBrew;
    if (gap < 0.075) return;
    lastBrew = now;
    const pitch = hz([74, 77, 81, 79, 77, 72][brewIndex++ % 6]);
    const gain = gap < 0.4 ? 0.035 : 0.07;
    tone(sfxBus, now, pitch, gain, 0.25);
    tone(sfxBus, now, pitch * 2.67, gain * 0.28, 0.09, 0.002);
    tone(sfxBus, now + 0.025, pitch / 2, gain, 0.15);
  } else if (name === 'click') {
    tone(sfxBus, now, 350, 0.06, 0.085, 0.003, 'triangle');
  } else if (name === 'buy' || name === 'goal') {
    const notes = name === 'buy' ? [77, 84] : [65, 69, 72, 76, 79, 84];
    notes.forEach((key, i) => {
      const at = now + i * 0.09;
      tone(sfxBus, at, hz(key), 0.08, 0.55);
      tone(sfxBus, at, hz(key + 12), 0.018, 0.22);
    });
  }
}

// Bass, four-note voicing and alternating melody phrases. One bar per row.
const score = [
  [41, [57, 60, 64, 67], [72, 76], [79, 81]],
  [38, [53, 57, 60, 64], [69],     [76, 72]],
  [43, [58, 62, 65, 69], [74, 72], []],
  [36, [52, 58, 62, 69], [],       [70, 69]],
  [45, [55, 60, 64, 71], [76],     [72, 79]],
  [38, [54, 60, 64, 69], [78, 81], [76]],
  [43, [53, 58, 62, 69], [79, 74], [74, 70]],
  [36, [52, 58, 62, 67], [],       [67]],
];

function playBar(time) {
  const beat = 60 / 76;
  const at = Math.max(time, context.currentTime);
  const [bass, chord, phraseA, phraseB] = score[bar % score.length];
  const melody = bar < score.length ? phraseA : phraseB;
  const keys = (midi, offset, gain) => {
    const start = at + offset * beat;
    tone(musicBus, start, hz(midi), gain, 2.7, 0.035);
    tone(musicBus, start, hz(midi + 12), gain * 0.23, 0.7, 0.018, 'triangle');
  };
  tone(musicBus, at, hz(bass), 0.09, 3.2, 0.03, 'triangle');
  chord.forEach((key, i) => keys(key, (bar % 2 ? 0.66 : 0.02) + i * 0.035, 0.028));
  melody.forEach((key, i) => keys(key, (bar % 2 ? 2 : 1.66) + i, 0.045));
  bar = (bar + 1) % (score.length * 2);
  const next = at + 4 * beat;
  timer = setTimeout(() => playBar(next), (next - context.currentTime) * 1000 - 120);
}
