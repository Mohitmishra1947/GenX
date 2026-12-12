import type { DeckState, MasterAmpSettings } from '../types/amp';

export const EQ_FREQUENCIES = [60, 170, 350, 1000, 3500, 8000, 14000] as const;

export function makeTubeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 1.6;
  const nSamples = 44100;
  const buffer = new ArrayBuffer(nSamples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  if (k === 0) {
    for (let i = 0; i < nSamples; i++) {
      curve[i] = (i * 2) / nSamples - 1;
    }
    return curve;
  }
  for (let i = 0; i < nSamples; i++) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export function computeCrossfadeGain(bus: DeckState['bus'], crossfader: number): number {
  if (bus === 'THRU') return 1;
  // Equal-power crossfade curve
  const norm = (crossfader + 1) / 2; // 0 (full A) -> 1 (full B)
  if (bus === 'A') {
    return Math.cos(norm * 0.5 * Math.PI);
  }
  return Math.cos((1 - norm) * 0.5 * Math.PI);
}

export function encodeWavFromBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const headerSize = 44;

  const arrayBuffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = headerSize;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export interface MergeableDeckInput {
  state: DeckState;
  buffer: AudioBuffer;
}

/**
 * Renders all active buffered decks through the exact Amplifier DSP chain
 * using OfflineAudioContext and returns a stereo WAV Blob.
 */
export async function renderMergedMixToWav(
  inputs: MergeableDeckInput[],
  master: MasterAmpSettings,
): Promise<{ blob: Blob; durationSec: number }> {
  const anySolo = inputs.some((item) => item.state.solo);
  const active = inputs.filter((item) => {
    if (item.state.muted) return false;
    if (anySolo && !item.state.solo) return false;
    return item.state.gain > 0.001;
  });

  if (active.length === 0) {
    throw new Error('No unmuted audio decks with buffers are active to merge.');
  }

  const sampleRate = 44100;
  // Cap total render duration to max 180s to keep browser memory snappy
  const rawMaxDuration = Math.max(
    ...active.map(
      ({ state, buffer }) =>
        state.offsetSec + buffer.duration / Math.max(0.5, state.rate),
    ),
  );
  const totalDuration = Math.min(180, Math.max(1, rawMaxDuration));
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(totalDuration * sampleRate),
    sampleRate,
  );

  // Master DSP chain
  const sumBus = offline.createGain();
  const preamp = offline.createGain();
  preamp.gain.value = master.preampGain;

  const shaper = offline.createWaveShaper();
  shaper.curve = makeTubeDriveCurve(master.tubeDrive);
  shaper.oversample = '4x';

  const bassBoost = offline.createBiquadFilter();
  bassBoost.type = 'lowshelf';
  bassBoost.frequency.value = 85;
  bassBoost.gain.value = master.bassBoostDb;

  let prevNode: AudioNode = bassBoost;
  sumBus.connect(preamp);
  preamp.connect(shaper);
  shaper.connect(bassBoost);

  EQ_FREQUENCIES.forEach((freq, idx) => {
    const filter = offline.createBiquadFilter();
    filter.type =
      idx === 0
        ? 'lowshelf'
        : idx === EQ_FREQUENCIES.length - 1
          ? 'highshelf'
          : 'peaking';
    filter.frequency.value = freq;
    filter.Q.value = 1.1;
    filter.gain.value = master.eqBands[idx] ?? 0;
    prevNode.connect(filter);
    prevNode = filter;
  });

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = master.limiterEnabled ? -2.0 : 0;
  limiter.knee.value = 4;
  limiter.ratio.value = master.limiterEnabled ? 14 : 1;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;

  const masterVol = offline.createGain();
  masterVol.gain.value = master.masterVolume;

  prevNode.connect(limiter);
  limiter.connect(masterVol);
  masterVol.connect(offline.destination);

  // Wire each deck into the sum bus
  for (const { state, buffer } of active) {
    const src = offline.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = state.rate;

    if (state.isLooping && buffer.duration < totalDuration) {
      src.loop = true;
    }

    const low = offline.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 220;
    low.gain.value = state.eq.low;

    const mid = offline.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 0.9;
    mid.gain.value = state.eq.mid;

    const high = offline.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4200;
    high.gain.value = state.eq.high;

    const panner = offline.createStereoPanner();
    panner.pan.value = state.pan;

    const deckGain = offline.createGain();
    deckGain.gain.value =
      state.gain * computeCrossfadeGain(state.bus, master.crossfader);

    src.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(panner);
    panner.connect(deckGain);
    deckGain.connect(sumBus);

    src.start(Math.max(0, state.offsetSec));
  }

  const rendered = await offline.startRendering();
  const blob = encodeWavFromBuffer(rendered);
  return { blob, durationSec: totalDuration };
}
