export interface DemoStemPreset {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  durationSec: number;
  generate: (ctx: BaseAudioContext) => AudioBuffer;
}

function createStereoBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  return ctx.createBuffer(2, length, sampleRate);
}

/**
 * Generates warm analog sub-bass & kick pulse at 120 BPM.
 */
function generateSubBassPulse(ctx: BaseAudioContext): AudioBuffer {
  const durationSec = 8;
  const buf = createStereoBuffer(ctx, durationSec);
  const sr = buf.sampleRate;
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const beatDur = 0.5; // 120 BPM
  const notes = [55, 55, 65.41, 49, 55, 55, 73.42, 61.74]; // A1, C2, G1, D2, B1

  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const beatIndex = Math.floor(t / beatDur);
    const beatPhase = (t % beatDur) / beatDur;
    const freq = notes[beatIndex % notes.length];

    // Punchy kick envelope on every beat
    const kickEnv = Math.exp(-beatPhase * 12);
    const kickFreq = 45 + 115 * Math.exp(-beatPhase * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * (t % beatDur)) * kickEnv * 0.6;

    // Warm sub bassline
    const bassEnv = Math.min(1, beatPhase * 16) * Math.exp(-beatPhase * 2.4);
    const sub =
      (Math.sin(2 * Math.PI * freq * t) * 0.65 +
        Math.sin(2 * Math.PI * freq * 2 * t) * 0.22) *
      bassEnv;

    const sample = Math.tanh((kick + sub) * 1.1) * 0.72;
    L[i] = sample;
    R[i] = sample;
  }

  return buf;
}

/**
 * Generates crisp metallic hi-hat & snare groove at 120 BPM.
 */
function generateStudioDrums(ctx: BaseAudioContext): AudioBuffer {
  const durationSec = 8;
  const buf = createStereoBuffer(ctx, durationSec);
  const sr = buf.sampleRate;
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const stepDur = 0.125; // 16th note at 120 BPM
  let seedL = 1337;
  let seedR = 7331;
  const randL = () => {
    seedL = (seedL * 16807) % 2147483647;
    return (seedL / 2147483647) * 2 - 1;
  };
  const randR = () => {
    seedR = (seedR * 48271) % 2147483647;
    return (seedR / 2147483647) * 2 - 1;
  };

  let prevL = 0;
  let prevR = 0;
  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const step = Math.floor(t / stepDur);
    const phase = (t % stepDur) / stepDur;

    const nL = randL();
    const nR = randR();
    // Simple high-pass for crisp hats
    const hpL = nL - prevL * 0.88;
    const hpR = nR - prevR * 0.88;
    prevL = nL;
    prevR = nR;

    const isOpenHat = step % 4 === 2;
    const hatEnv = Math.exp(-phase * (isOpenHat ? 5 : 18)) * (step % 2 === 0 ? 0.32 : 0.18);

    // Snare on beats 2 & 4 (steps 4, 12 mod 16)
    const mod16 = step % 16;
    const isSnare = mod16 === 4 || mod16 === 12;
    const snareEnv = isSnare ? Math.exp(-phase * 7) : 0;
    const snareBody = Math.sin(2 * Math.PI * 185 * (t % stepDur)) * snareEnv * 0.45;
    const snareSnap = nL * snareEnv * 0.45;

    L[i] = Math.tanh(hpL * hatEnv + snareBody + snareSnap) * 0.78;
    R[i] = Math.tanh(hpR * hatEnv + snareBody + nR * snareEnv * 0.45) * 0.78;
  }

  return buf;
}

/**
 * Generates wide atmospheric synth chord pad (Am9 -> Fmaj7 -> Dm9 -> Em7).
 */
function generateMonochromePad(ctx: BaseAudioContext): AudioBuffer {
  const durationSec = 8;
  const buf = createStereoBuffer(ctx, durationSec);
  const sr = buf.sampleRate;
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const chords = [
    [220, 261.63, 329.63, 392.0, 493.88], // Am9
    [174.61, 220, 261.63, 329.63, 392.0], // Fmaj9
    [146.83, 220, 261.63, 349.23, 440], // Dm7
    [164.81, 246.94, 293.66, 392.0, 493.88], // Em7
  ];
  const chordDur = 2.0;

  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const idx = Math.floor(t / chordDur) % chords.length;
    const localT = t % chordDur;
    const chord = chords[idx];

    const fade =
      Math.min(1, localT / 0.18) * Math.min(1, (chordDur - localT) / 0.18);
    const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.4 * t);

    let sumL = 0;
    let sumR = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      const detune = (c - 2) * 0.35;
      sumL += Math.sin(2 * Math.PI * (f + detune) * t) * 0.16;
      sumR += Math.sin(2 * Math.PI * (f - detune) * t) * 0.16;
      sumL += Math.sin(2 * Math.PI * (f * 2) * t) * (0.04 * lfo);
      sumR += Math.sin(2 * Math.PI * (f * 2) * t) * (0.04 * (1 - lfo));
    }

    L[i] = sumL * fade * 0.85;
    R[i] = sumR * fade * 0.85;
  }

  return buf;
}

/**
 * Generates rhythmic arpeggiated lead pluck at 120 BPM.
 */
function generateChromeArp(ctx: BaseAudioContext): AudioBuffer {
  const durationSec = 8;
  const buf = createStereoBuffer(ctx, durationSec);
  const sr = buf.sampleRate;
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const arpNotes = [440, 523.25, 659.25, 783.99, 659.25, 523.25, 587.33, 493.88];
  const stepDur = 0.25;

  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const step = Math.floor(t / stepDur);
    const phase = (t % stepDur) / stepDur;
    const freq = arpNotes[step % arpNotes.length];

    const env = Math.min(1, phase * 30) * Math.exp(-phase * 5.2);
    const pan = 0.5 + 0.4 * Math.sin(step * 0.9);

    const tone =
      Math.sin(2 * Math.PI * freq * t) * 0.65 +
      Math.sin(2 * Math.PI * freq * 2 * t) * 0.25 +
      Math.sin(2 * Math.PI * freq * 3 * t) * 0.1;

    L[i] = tone * env * (1 - pan * 0.5) * 0.55;
    R[i] = tone * env * (0.5 + pan * 0.5) * 0.55;
  }

  return buf;
}

export const DEMO_STEMS: DemoStemPreset[] = [
  {
    id: 'stem-sub-bass',
    title: 'Obsidian Sub & Kick',
    artist: 'GENX Studio Stem · 120 BPM',
    bpm: 120,
    durationSec: 8,
    generate: generateSubBassPulse,
  },
  {
    id: 'stem-drums',
    title: 'Titanium Perc & Hats',
    artist: 'GENX Studio Stem · 120 BPM',
    bpm: 120,
    durationSec: 8,
    generate: generateStudioDrums,
  },
  {
    id: 'stem-pad',
    title: 'Monochrome Analog Pad',
    artist: 'GENX Studio Stem · 120 BPM',
    bpm: 120,
    durationSec: 8,
    generate: generateMonochromePad,
  },
  {
    id: 'stem-arp',
    title: 'Chrome Pluck Arp',
    artist: 'GENX Studio Stem · 120 BPM',
    bpm: 120,
    durationSec: 8,
    generate: generateChromeArp,
  },
];
