#!/usr/bin/env node
/**
 * 100% Original, License-Free Procedural Multi-Track Soundtrack Generator
 * Outputs a 48 kHz 16-bit Stereo PCM WAV file tailored to scene transitions.
 * Zero external audio samples, zero copyright/licensing obligations.
 */
import fs from 'node:fs';
import path from 'node:path';

const SAMPLE_RATE = 48000;

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Deterministic PRNG (Mulberry32) so renders are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeWav(filePath, left, right, sampleRate = SAMPLE_RATE) {
  const numSamples = left.length;
  const dataSize = numSamples * 4; // 2 channels * 16-bit
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // Linear PCM
  buf.writeUInt16LE(2, 22); // Stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    buf.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buf);
}

export function renderTrack({
  outFile,
  duration = 40,
  bpm = 112,
  seed = 101,
  chords = [
    [53, 57, 60, 64], // Fmaj7
    [55, 59, 62, 67], // G6
    [57, 60, 64, 67], // Am7
    [52, 55, 59, 64], // Em7
  ],
  bassRoots = [41, 43, 45, 40],
  arpPattern = [0, 1, 2, 3, 2, 1, 3, 2],
  sceneCuts = [5, 13, 23, 33],
  kickGain = 0.42,
  padGain = 0.16,
  arpGain = 0.15,
  bassGain = 0.28,
  hatGain = 0.08,
}) {
  const totalSamples = Math.ceil(duration * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rand = mulberry32(seed);

  const secPerBeat = 60 / bpm;
  const secPerBar = secPerBeat * 4;
  const secPerEighth = secPerBeat / 2;

  // 1. Warm stereo pad with subtle detune and gentle sidechain pulse
  const numBars = Math.ceil(duration / secPerBar);
  for (let bar = 0; bar < numBars; bar++) {
    const chord = chords[bar % chords.length];
    const barStart = bar * secPerBar;
    const barEnd = Math.min(duration, (bar + 1) * secPerBar);
    const s0 = Math.floor(barStart * SAMPLE_RATE);
    const s1 = Math.min(totalSamples, Math.floor(barEnd * SAMPLE_RATE));

    for (let i = s0; i < s1; i++) {
      const t = i / SAMPLE_RATE;
      const localT = t - barStart;
      const barLen = barEnd - barStart;
      const env =
        Math.min(1, localT / 0.22) * Math.min(1, Math.max(0, (barLen - localT) / 0.25));
      // Subtle beat sidechain ducking for modern groove
      const beatPhase = (t % secPerBeat) / secPerBeat;
      const duck = 0.72 + 0.28 * Math.min(1, beatPhase / 0.35);

      let sl = 0;
      let sr = 0;
      for (let n = 0; n < chord.length; n++) {
        const f = midiToFreq(chord[n]);
        const fL = f * 0.9982;
        const fR = f * 1.0018;
        // Soft Rhodes-like harmonic timbre (1st + 2nd + quiet 3rd)
        const wL =
          Math.sin(2 * Math.PI * fL * t) * 0.68 +
          Math.sin(4 * Math.PI * fL * t) * 0.24 +
          Math.sin(6 * Math.PI * fL * t) * 0.08;
        const wR =
          Math.sin(2 * Math.PI * fR * t) * 0.68 +
          Math.sin(4 * Math.PI * fR * t) * 0.24 +
          Math.sin(6 * Math.PI * fR * t) * 0.08;
        sl += wL;
        sr += wR;
      }
      const scale = (padGain / chord.length) * env * duck;
      left[i] += sl * scale;
      right[i] += sr * scale;
    }
  }

  // 2. Clean melodic bass (syncopated 2 hits per bar)
  for (let bar = 0; bar < numBars; bar++) {
    const rootFreq = midiToFreq(bassRoots[bar % bassRoots.length]);
    const hits = [0, secPerBeat * 2.5];
    for (const hOffset of hits) {
      const startT = bar * secPerBar + hOffset;
      if (startT >= duration) continue;
      const noteLen = Math.min(secPerBeat * 1.4, duration - startT);
      const s0 = Math.floor(startT * SAMPLE_RATE);
      const s1 = Math.min(totalSamples, Math.floor((startT + noteLen) * SAMPLE_RATE));
      for (let i = s0; i < s1; i++) {
        const lt = i / SAMPLE_RATE - startT;
        const env = Math.min(1, lt / 0.015) * Math.exp(-lt * 2.4);
        const w =
          Math.sin(2 * Math.PI * rootFreq * lt) * 0.8 +
          Math.sin(4 * Math.PI * rootFreq * lt) * 0.2;
        const val = w * env * bassGain;
        left[i] += val;
        right[i] += val;
      }
    }
  }

  // 3. Crisp rhythmic pluck arpeggio with stereo ping-pong pan
  const numEighths = Math.floor(duration / secPerEighth);
  for (let step = 0; step < numEighths; step++) {
    const startT = step * secPerEighth;
    if (startT >= duration - 1.2) break;
    const bar = Math.floor(startT / secPerBar);
    // Give breathing space during first 2 beats of bar 0
    if (step < 2) continue;
    const chord = chords[bar % chords.length];
    const noteMidi = chord[arpPattern[step % arpPattern.length] % chord.length] + 12;
    const f = midiToFreq(noteMidi);
    const vel = step % 2 === 0 ? 1.0 : 0.68;
    const noteLen = Math.min(0.42, duration - startT);
    const s0 = Math.floor(startT * SAMPLE_RATE);
    const s1 = Math.min(totalSamples, Math.floor((startT + noteLen) * SAMPLE_RATE));
    const pan = step % 2 === 0 ? 0.35 : 0.65;
    const gL = Math.cos(pan * Math.PI * 0.5);
    const gR = Math.sin(pan * Math.PI * 0.5);

    for (let i = s0; i < s1; i++) {
      const lt = i / SAMPLE_RATE - startT;
      const env = Math.min(1, lt / 0.005) * Math.exp(-lt * 7.5);
      const mod = Math.sin(2 * Math.PI * f * 2 * lt) * Math.exp(-lt * 16) * 0.45;
      const w = Math.sin(2 * Math.PI * f * lt + mod);
      const val = w * env * vel * arpGain;
      left[i] += val * gL;
      right[i] += val * gR;
    }
  }

  // 4. Modern clean percussion: four-on-the-floor soft kick, rimshot on 2 & 4, crisp hi-hat
  const numBeats = Math.floor(duration / secPerBeat);
  for (let beat = 0; beat < numBeats; beat++) {
    const startT = beat * secPerBeat;
    if (startT >= duration - 1.5) break;
    // Soft punchy kick
    const kLen = 0.14;
    const ks0 = Math.floor(startT * SAMPLE_RATE);
    const ks1 = Math.min(totalSamples, Math.floor((startT + kLen) * SAMPLE_RATE));
    let phase = 0;
    for (let i = ks0; i < ks1; i++) {
      const lt = i / SAMPLE_RATE - startT;
      const freq = 46 + 98 * Math.exp(-lt * 34);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.min(1, lt / 0.003) * Math.exp(-lt * 18);
      const val = Math.sin(phase) * env * kickGain;
      left[i] += val;
      right[i] += val;
    }

    // Soft snare/clap on beats 2 & 4
    if (beat % 2 === 1 && beat >= 2) {
      const snLen = 0.11;
      const ss0 = Math.floor(startT * SAMPLE_RATE);
      const ss1 = Math.min(totalSamples, Math.floor((startT + snLen) * SAMPLE_RATE));
      let lp = 0;
      for (let i = ss0; i < ss1; i++) {
        const lt = i / SAMPLE_RATE - startT;
        const n = rand() * 2 - 1;
        lp = lp * 0.55 + n * 0.45;
        const env = Math.exp(-lt * 28);
        const body = Math.sin(2 * Math.PI * 210 * lt) * Math.exp(-lt * 40) * 0.45;
        const val = (lp * 0.55 + body) * env * (kickGain * 0.42);
        left[i] += val;
        right[i] += val;
      }
    }

    // Crisp off-beat hi-hats
    for (const sub of [0, 0.5]) {
      const ht = startT + sub * secPerBeat;
      if (ht >= duration - 1.5) continue;
      const hLen = 0.045;
      const hs0 = Math.floor(ht * SAMPLE_RATE);
      const hs1 = Math.min(totalSamples, Math.floor((ht + hLen) * SAMPLE_RATE));
      let prev = 0;
      const accent = sub === 0.5 ? 1.0 : 0.48;
      for (let i = hs0; i < hs1; i++) {
        const lt = i / SAMPLE_RATE - ht;
        const n = rand() * 2 - 1;
        const hp = n - prev * 0.85;
        prev = n;
        const val = hp * Math.exp(-lt * 65) * hatGain * accent;
        left[i] += val * 0.92;
        right[i] += val * 1.08;
      }
    }
  }

  // 5. Subtle scene-transition air swells (synced right to sceneCuts)
  for (const cut of sceneCuts) {
    const startT = Math.max(0, cut - 0.35);
    const endT = Math.min(duration, cut + 0.25);
    const s0 = Math.floor(startT * SAMPLE_RATE);
    const s1 = Math.min(totalSamples, Math.floor(endT * SAMPLE_RATE));
    let lp = 0;
    for (let i = s0; i < s1; i++) {
      const t = i / SAMPLE_RATE;
      const dist = Math.abs(t - cut);
      const env = Math.exp(-dist * 9.5);
      const n = rand() * 2 - 1;
      lp = lp * 0.82 + n * 0.18;
      const val = lp * env * 0.14;
      left[i] += val * 0.85;
      right[i] += val * 1.15;
    }
  }

  // 6. Subtle stereo delay (3/16th note bounce) for studio depth
  const delaySamplesL = Math.floor(secPerBeat * 0.75 * SAMPLE_RATE);
  const delaySamplesR = Math.floor(secPerBeat * 0.5 * SAMPLE_RATE);
  for (let i = Math.max(delaySamplesL, delaySamplesR); i < totalSamples; i++) {
    left[i] += right[i - delaySamplesL] * 0.16;
    right[i] += left[i - delaySamplesR] * 0.16;
  }

  // 7. Gentle fade-in (0.3s), clean fade-out (1.8s), and soft tanh master limiter
  const fadeInSamples = Math.floor(0.3 * SAMPLE_RATE);
  const fadeOutSamples = Math.floor(1.8 * SAMPLE_RATE);
  for (let i = 0; i < totalSamples; i++) {
    let gain = 1.0;
    if (i < fadeInSamples) gain = i / fadeInSamples;
    else if (i > totalSamples - fadeOutSamples) {
      gain = Math.max(0, (totalSamples - i) / fadeOutSamples);
    }
    left[i] = Math.tanh(left[i] * gain * 1.15) * 0.88;
    right[i] = Math.tanh(right[i] * gain * 1.15) * 0.88;
  }

  writeWav(outFile, left, right);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] || 'assets/soundtrack.wav';
  renderTrack({ outFile: out, duration: 40, bpm: 112, seed: 20261 });
  console.log(`Generated original soundtrack: ${out}`);
}
