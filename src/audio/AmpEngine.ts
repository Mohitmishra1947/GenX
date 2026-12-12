import type {
  AudioMetrics,
  DeckState,
  MasterAmpSettings,
  SourceKind,
} from '../types/amp';
import {
  EQ_FREQUENCIES,
  computeCrossfadeGain,
  makeTubeDriveCurve,
  renderMergedMixToWav,
} from './wavExport';
import type { MergeableDeckInput } from './wavExport';

interface InternalDeck {
  state: DeckState;
  buffer: AudioBuffer | null;
  sourceNode: AudioBufferSourceNode | null;
  streamNode: MediaStreamAudioSourceNode | null;
  mediaStream: MediaStream | null;
  mediaEl: HTMLAudioElement | null;
  mediaElNode: MediaElementAudioSourceNode | null;
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  panner: StereoPannerNode;
  gainNode: GainNode;
  startCtxTime: number;
  startOffset: number;
}

export const DEFAULT_MASTER_SETTINGS: MasterAmpSettings = {
  power: true,
  preampGain: 1.05,
  tubeDrive: 18,
  bassBoostDb: 2.5,
  stereoWidth: 1.15,
  limiterEnabled: true,
  masterVolume: 0.92,
  crossfader: 0,
  eqBands: [2, 1, 0, 0.5, 1.5, 2, 1.5],
};

function extractPeaks(buffer: AudioBuffer, bars = 88): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const blockSize = Math.max(1, Math.floor(ch0.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    let maxVal = 0;
    const step = Math.max(1, Math.floor(blockSize / 32));
    for (let j = 0; j < blockSize && start + j < ch0.length; j += step) {
      const v = Math.max(Math.abs(ch0[start + j]), Math.abs(ch1[start + j]));
      if (v > maxVal) maxVal = v;
    }
    peaks.push(Math.min(1, maxVal));
  }
  return peaks;
}

export class AmpEngine {
  private ctx: AudioContext | null = null;
  private sumBus: GainNode | null = null;
  private preampNode: GainNode | null = null;
  private tubeShaper: WaveShaperNode | null = null;
  private bassBoostNode: BiquadFilterNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private splitter: ChannelSplitterNode | null = null;
  private merger: ChannelMergerNode | null = null;
  private widthMidL: GainNode | null = null;
  private widthMidR: GainNode | null = null;
  private widthSideL: GainNode | null = null;
  private widthSideR: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private masterGainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private spectrumData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));
  private waveformData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));

  private decks = new Map<string, InternalDeck>();
  private masterSettings: MasterAmpSettings = {
    ...DEFAULT_MASTER_SETTINGS,
    eqBands: [...DEFAULT_MASTER_SETTINGS.eqBands],
  };

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.buildMasterChain(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildMasterChain(ctx: AudioContext): void {
    this.sumBus = ctx.createGain();
    this.preampNode = ctx.createGain();
    this.tubeShaper = ctx.createWaveShaper();
    this.tubeShaper.oversample = '4x';

    this.bassBoostNode = ctx.createBiquadFilter();
    this.bassBoostNode.type = 'lowshelf';
    this.bassBoostNode.frequency.value = 85;

    this.sumBus.connect(this.preampNode);
    this.preampNode.connect(this.tubeShaper);
    this.tubeShaper.connect(this.bassBoostNode);

    let prev: AudioNode = this.bassBoostNode;
    this.eqNodes = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.type =
        idx === 0
          ? 'lowshelf'
          : idx === EQ_FREQUENCIES.length - 1
            ? 'highshelf'
            : 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.1;
      prev.connect(f);
      prev = f;
      return f;
    });

    // Mid/Side Stereo Widener matrix
    this.splitter = ctx.createChannelSplitter(2);
    this.merger = ctx.createChannelMerger(2);
    this.widthMidL = ctx.createGain();
    this.widthMidR = ctx.createGain();
    this.widthSideL = ctx.createGain();
    this.widthSideR = ctx.createGain();

    prev.connect(this.splitter);
    // L_out = a*L + b*R, R_out = b*L + a*R
    this.splitter.connect(this.widthMidL, 0);
    this.splitter.connect(this.widthSideL, 1);
    this.widthMidL.connect(this.merger, 0, 0);
    this.widthSideL.connect(this.merger, 0, 0);

    this.splitter.connect(this.widthSideR, 0);
    this.splitter.connect(this.widthMidR, 1);
    this.widthSideR.connect(this.merger, 0, 1);
    this.widthMidR.connect(this.merger, 0, 1);

    this.limiterNode = ctx.createDynamicsCompressor();
    this.limiterNode.knee.value = 4;
    this.limiterNode.attack.value = 0.003;
    this.limiterNode.release.value = 0.14;

    this.masterGainNode = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.78;

    this.spectrumData = new Uint8Array(
      new ArrayBuffer(this.analyser.frequencyBinCount),
    );
    this.waveformData = new Uint8Array(
      new ArrayBuffer(this.analyser.frequencyBinCount),
    );

    this.merger.connect(this.limiterNode);
    this.limiterNode.connect(this.masterGainNode);
    this.masterGainNode.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.applyMasterSettings(this.masterSettings);
  }

  public applyMasterSettings(next: MasterAmpSettings): void {
    this.masterSettings = { ...next, eqBands: [...next.eqBands] };
    if (!this.ctx || !this.preampNode || !this.tubeShaper || !this.bassBoostNode) {
      return;
    }
    const now = this.ctx.currentTime;

    this.preampNode.gain.setTargetAtTime(next.preampGain, now, 0.015);
    this.tubeShaper.curve = makeTubeDriveCurve(next.tubeDrive);
    this.bassBoostNode.gain.setTargetAtTime(next.bassBoostDb, now, 0.02);

    this.eqNodes.forEach((node, idx) => {
      node.gain.setTargetAtTime(next.eqBands[idx] ?? 0, now, 0.02);
    });

    // Stereo width: w=1 => a=1, b=0; w=2 => a=1.5, b=-0.5; w=0 => a=0.5, b=0.5 (mono)
    const w = Math.max(0, Math.min(2, next.stereoWidth));
    const a = 0.5 + 0.5 * w;
    const b = 0.5 - 0.5 * w;
    this.widthMidL?.gain.setTargetAtTime(a, now, 0.02);
    this.widthMidR?.gain.setTargetAtTime(a, now, 0.02);
    this.widthSideL?.gain.setTargetAtTime(b, now, 0.02);
    this.widthSideR?.gain.setTargetAtTime(b, now, 0.02);

    if (this.limiterNode) {
      this.limiterNode.threshold.setTargetAtTime(
        next.limiterEnabled ? -2.0 : 0,
        now,
        0.02,
      );
      this.limiterNode.ratio.setTargetAtTime(
        next.limiterEnabled ? 14 : 1,
        now,
        0.02,
      );
    }

    if (this.masterGainNode) {
      const targetVol = next.power ? next.masterVolume : 0;
      this.masterGainNode.gain.setTargetAtTime(targetVol, now, 0.02);
    }

    this.refreshAllDeckGains();
  }

  public createDeck(
    id: string,
    label: string,
    bus: DeckState['bus'] = 'THRU',
  ): DeckState {
    const ctx = this.ensureContext();
    if (this.decks.has(id)) {
      return this.getDeckSnapshot(id)!;
    }

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.value = 220;

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 0.9;

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = 'highshelf';
    highFilter.frequency.value = 4200;

    const panner = ctx.createStereoPanner();
    const gainNode = ctx.createGain();

    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    highFilter.connect(panner);
    panner.connect(gainNode);
    gainNode.connect(this.sumBus!);

    const state: DeckState = {
      id,
      label,
      title: 'Empty Deck — Drop Audio or Load Stem',
      artist: 'Local · Spotify Tab Capture · Studio Stem',
      sourceKind: 'local',
      duration: 0,
      currentTime: 0,
      isPlaying: false,
      isLooping: true,
      gain: 0.9,
      pan: 0,
      rate: 1.0,
      offsetSec: 0,
      muted: false,
      solo: false,
      bus,
      eq: { low: 0, mid: 0, high: 0 },
      peaks: new Array(88).fill(0.08),
      hasAudio: false,
    };

    const internal: InternalDeck = {
      state,
      buffer: null,
      sourceNode: null,
      streamNode: null,
      mediaStream: null,
      mediaEl: null,
      mediaElNode: null,
      lowFilter,
      midFilter,
      highFilter,
      panner,
      gainNode,
      startCtxTime: 0,
      startOffset: 0,
    };

    this.decks.set(id, internal);
    this.refreshAllDeckGains();
    return { ...state, eq: { ...state.eq }, peaks: [...state.peaks] };
  }

  public removeDeck(id: string): void {
    const deck = this.decks.get(id);
    if (!deck) return;
    this.stopDeckPlayback(deck, false);
    this.releaseStream(deck);
    deck.gainNode.disconnect();
    this.decks.delete(id);
    this.refreshAllDeckGains();
  }

  private releaseStream(deck: InternalDeck): void {
    if (deck.streamNode) {
      try {
        deck.streamNode.disconnect();
      } catch {
        // ignore disconnect errors
      }
      deck.streamNode = null;
    }
    if (deck.mediaStream) {
      deck.mediaStream.getTracks().forEach((t) => t.stop());
      deck.mediaStream = null;
    }
    if (deck.mediaEl) {
      deck.mediaEl.pause();
      deck.mediaEl.src = '';
      deck.mediaEl = null;
    }
    if (deck.mediaElNode) {
      try {
        deck.mediaElNode.disconnect();
      } catch {
        // ignore
      }
      deck.mediaElNode = null;
    }
  }

  public async loadFileIntoDeck(id: string, file: File): Promise<DeckState> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    return this.loadBufferIntoDeck(id, decoded, {
      title: cleanName,
      artist: `Local File · ${(file.size / (1024 * 1024)).toFixed(1)} MB`,
      sourceKind: 'local',
    });
  }

  public async loadUrlIntoDeck(
    id: string,
    url: string,
    title?: string,
  ): Promise<DeckState> {
    const ctx = this.ensureContext();
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading audio URL`);
    }
    const arrayBuffer = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    return this.loadBufferIntoDeck(id, decoded, {
      title: title || url.split('/').pop() || 'Remote Audio Stream',
      artist: 'Direct Audio URL',
      sourceKind: 'url',
    });
  }

  public loadStreamAudioIntoDeck(
    id: string,
    audioUrl: string,
    meta: { title: string; artist: string; durationSec?: number },
  ): DeckState {
    const ctx = this.ensureContext();
    const deck = this.decks.get(id);
    if (!deck) {
      throw new Error(`Deck ${id} not found`);
    }
    this.stopDeckPlayback(deck, false);
    this.releaseStream(deck);
    deck.buffer = null;

    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.src = audioUrl;
    audio.loop = deck.state.isLooping;
    audio.playbackRate = deck.state.rate;

    const node = ctx.createMediaElementSource(audio);
    node.connect(deck.lowFilter);

    const syntheticPeaks = Array.from({ length: 88 }, (_, i) =>
      Math.max(0.18, Math.min(0.95, 0.45 + Math.sin(i * 0.45) * 0.25 + Math.cos(i * 0.9) * 0.16)),
    );

    deck.mediaEl = audio;
    deck.mediaElNode = node;
    deck.state = {
      ...deck.state,
      title: meta.title,
      artist: meta.artist,
      sourceKind: 'stream',
      duration: meta.durationSec ?? 180,
      currentTime: 0,
      isPlaying: false,
      peaks: syntheticPeaks,
      hasAudio: true,
    };

    audio.addEventListener('loadedmetadata', () => {
      if (deck.mediaEl === audio && Number.isFinite(audio.duration) && audio.duration > 0) {
        deck.state.duration = audio.duration;
      }
    });
    audio.addEventListener('ended', () => {
      if (deck.mediaEl === audio && !deck.state.isLooping) {
        deck.state.isPlaying = false;
        deck.state.currentTime = 0;
      }
    });

    this.refreshAllDeckGains();
    return this.getDeckSnapshot(id)!;
  }

  public loadBufferIntoDeck(
    id: string,
    buffer: AudioBuffer,
    meta: { title: string; artist: string; sourceKind: SourceKind },
  ): DeckState {
    const deck = this.decks.get(id);
    if (!deck) {
      throw new Error(`Deck ${id} not found`);
    }
    this.stopDeckPlayback(deck, false);
    this.releaseStream(deck);

    deck.buffer = buffer;
    deck.startOffset = 0;
    deck.state = {
      ...deck.state,
      title: meta.title,
      artist: meta.artist,
      sourceKind: meta.sourceKind,
      duration: buffer.duration,
      currentTime: 0,
      isPlaying: false,
      peaks: extractPeaks(buffer, 88),
      hasAudio: true,
    };

    return this.getDeckSnapshot(id)!;
  }

  public attachMediaStreamToDeck(
    id: string,
    stream: MediaStream,
    title: string,
    artist: string,
    kind: SourceKind = 'capture',
  ): DeckState {
    const ctx = this.ensureContext();
    const deck = this.decks.get(id);
    if (!deck) {
      throw new Error(`Deck ${id} not found`);
    }
    this.stopDeckPlayback(deck, false);
    this.releaseStream(deck);
    deck.buffer = null;

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(
        'No audio track was shared. When selecting a Chrome/Edge tab, check "Also share tab audio".',
      );
    }

    const src = ctx.createMediaStreamSource(stream);
    src.connect(deck.lowFilter);

    deck.mediaStream = stream;
    deck.streamNode = src;
    deck.state = {
      ...deck.state,
      title,
      artist,
      sourceKind: kind,
      duration: 0,
      currentTime: 0,
      isPlaying: true,
      peaks: new Array(88).fill(0.45),
      hasAudio: true,
    };

    audioTracks[0].addEventListener('ended', () => {
      const current = this.decks.get(id);
      if (
        current &&
        (current.state.sourceKind === 'capture' ||
          current.state.sourceKind === 'mic')
      ) {
        current.state.isPlaying = false;
        current.state.hasAudio = false;
        current.state.title = 'Live Input Ended';
      }
    });

    this.refreshAllDeckGains();
    return this.getDeckSnapshot(id)!;
  }

  public playDeck(id: string, fromOffset?: number): void {
    const ctx = this.ensureContext();
    const deck = this.decks.get(id);
    if (!deck) return;

    const isLiveInput =
      deck.state.sourceKind === 'capture' || deck.state.sourceKind === 'mic';
    if (isLiveInput) {
      deck.state.isPlaying = true;
      this.refreshAllDeckGains();
      return;
    }

    if (deck.state.sourceKind === 'stream' && deck.mediaEl) {
      if (fromOffset !== undefined) {
        deck.mediaEl.currentTime = fromOffset;
      }
      deck.mediaEl.loop = deck.state.isLooping;
      deck.mediaEl.playbackRate = deck.state.rate;
      void deck.mediaEl.play();
      deck.state.isPlaying = true;
      this.refreshAllDeckGains();
      return;
    }

    if (!deck.buffer) return;
    this.stopDeckPlayback(deck, false);

    const offset =
      fromOffset !== undefined
        ? Math.max(0, Math.min(deck.buffer.duration - 0.01, fromOffset))
        : deck.startOffset % Math.max(0.01, deck.buffer.duration);

    const src = ctx.createBufferSource();
    src.buffer = deck.buffer;
    src.loop = deck.state.isLooping;
    src.playbackRate.value = deck.state.rate;
    src.connect(deck.lowFilter);

    src.onended = () => {
      // Only handle natural end if this node is still the active sourceNode
      if (deck.sourceNode === src && !deck.state.isLooping) {
        deck.sourceNode = null;
        deck.state.isPlaying = false;
        deck.state.currentTime = 0;
        deck.startOffset = 0;
      }
    };

    src.start(0, offset);
    deck.sourceNode = src;
    deck.startCtxTime = ctx.currentTime;
    deck.startOffset = offset;
    deck.state.isPlaying = true;
    deck.state.currentTime = offset;
    this.refreshAllDeckGains();
  }

  public pauseDeck(id: string): void {
    const deck = this.decks.get(id);
    if (!deck) return;
    const isLiveInput =
      deck.state.sourceKind === 'capture' || deck.state.sourceKind === 'mic';
    if (isLiveInput) {
      deck.state.isPlaying = false;
      this.refreshAllDeckGains();
      return;
    }
    if (deck.state.sourceKind === 'stream' && deck.mediaEl) {
      deck.mediaEl.pause();
      deck.state.isPlaying = false;
      deck.state.currentTime = deck.mediaEl.currentTime;
      this.refreshAllDeckGains();
      return;
    }
    this.stopDeckPlayback(deck, true);
  }

  private stopDeckPlayback(deck: InternalDeck, preserveOffset: boolean): void {
    if (preserveOffset && deck.state.isPlaying && this.ctx && deck.buffer) {
      const elapsed =
        (this.ctx.currentTime - deck.startCtxTime) * deck.state.rate;
      const next = deck.startOffset + elapsed;
      deck.startOffset = deck.state.isLooping
        ? next % deck.buffer.duration
        : Math.min(deck.buffer.duration, next);
      deck.state.currentTime = deck.startOffset;
    } else if (!preserveOffset) {
      deck.startOffset = 0;
      deck.state.currentTime = 0;
    }

    if (deck.sourceNode) {
      const old = deck.sourceNode;
      deck.sourceNode = null;
      try {
        old.onended = null;
        old.stop();
        old.disconnect();
      } catch {
        // ignore stop errors
      }
    }
    deck.state.isPlaying = false;
  }

  public seekDeck(id: string, timeSec: number): void {
    const deck = this.decks.get(id);
    if (!deck) return;
    if (deck.state.sourceKind === 'stream' && deck.mediaEl) {
      const dur = deck.state.duration || deck.mediaEl.duration || 180;
      const clamped = Math.max(0, Math.min(dur - 0.1, timeSec));
      if (deck.mediaEl.readyState >= 1) {
        deck.mediaEl.currentTime = clamped;
      }
      deck.state.currentTime = clamped;
      return;
    }
    if (!deck.buffer) return;
    const clamped = Math.max(0, Math.min(deck.buffer.duration - 0.01, timeSec));
    const wasPlaying = deck.state.isPlaying;
    this.stopDeckPlayback(deck, false);
    deck.startOffset = clamped;
    deck.state.currentTime = clamped;
    if (wasPlaying) {
      this.playDeck(id, clamped);
    }
  }

  public playAllLoaded(): void {
    const ctx = this.ensureContext();
    const syncTime = ctx.currentTime + 0.04;
    for (const deck of this.decks.values()) {
      if (!deck.state.hasAudio) continue;
      if (
        deck.state.sourceKind === 'capture' ||
        deck.state.sourceKind === 'mic'
      ) {
        deck.state.isPlaying = true;
        continue;
      }
      if (deck.state.sourceKind === 'stream' && deck.mediaEl) {
        deck.mediaEl.loop = deck.state.isLooping;
        deck.mediaEl.playbackRate = deck.state.rate;
        void deck.mediaEl.play();
        deck.state.isPlaying = true;
        continue;
      }
      if (!deck.buffer) continue;
      this.stopDeckPlayback(deck, false);
      const src = ctx.createBufferSource();
      src.buffer = deck.buffer;
      src.loop = deck.state.isLooping;
      src.playbackRate.value = deck.state.rate;
      src.connect(deck.lowFilter);
      src.onended = () => {
        if (deck.sourceNode === src && !deck.state.isLooping) {
          deck.sourceNode = null;
          deck.state.isPlaying = false;
          deck.state.currentTime = 0;
          deck.startOffset = 0;
        }
      };
      const delay = Math.max(0, deck.state.offsetSec);
      src.start(syncTime + delay, 0);
      deck.sourceNode = src;
      deck.startCtxTime = syncTime + delay;
      deck.startOffset = 0;
      deck.state.isPlaying = true;
      deck.state.currentTime = 0;
    }
    this.refreshAllDeckGains();
  }

  public pauseAll(): void {
    for (const id of this.decks.keys()) {
      this.pauseDeck(id);
    }
  }

  public updateDeckParams(
    id: string,
    patch: Partial<
      Pick<
        DeckState,
        | 'gain'
        | 'pan'
        | 'rate'
        | 'offsetSec'
        | 'muted'
        | 'solo'
        | 'bus'
        | 'isLooping'
        | 'eq'
      >
    >,
  ): void {
    const deck = this.decks.get(id);
    if (!deck) return;
    const now = this.ctx?.currentTime ?? 0;

    if (patch.eq) {
      deck.state.eq = { ...deck.state.eq, ...patch.eq };
      deck.lowFilter.gain.setTargetAtTime(deck.state.eq.low, now, 0.02);
      deck.midFilter.gain.setTargetAtTime(deck.state.eq.mid, now, 0.02);
      deck.highFilter.gain.setTargetAtTime(deck.state.eq.high, now, 0.02);
    }
    if (patch.pan !== undefined) {
      deck.state.pan = patch.pan;
      deck.panner.pan.setTargetAtTime(patch.pan, now, 0.02);
    }
    if (patch.rate !== undefined) {
      // Preserve current playhead before changing rate
      if (deck.state.isPlaying && this.ctx && deck.buffer) {
        const elapsed =
          (this.ctx.currentTime - deck.startCtxTime) * deck.state.rate;
        deck.startOffset =
          (deck.startOffset + elapsed) % Math.max(0.01, deck.buffer.duration);
        deck.startCtxTime = this.ctx.currentTime;
      }
      deck.state.rate = patch.rate;
      if (deck.sourceNode) {
        deck.sourceNode.playbackRate.setTargetAtTime(patch.rate, now, 0.02);
      }
      if (deck.mediaEl) {
        deck.mediaEl.playbackRate = patch.rate;
      }
    }
    if (patch.isLooping !== undefined) {
      deck.state.isLooping = patch.isLooping;
      if (deck.sourceNode) {
        deck.sourceNode.loop = patch.isLooping;
      }
      if (deck.mediaEl) {
        deck.mediaEl.loop = patch.isLooping;
      }
    }
    if (patch.gain !== undefined) deck.state.gain = patch.gain;
    if (patch.offsetSec !== undefined) deck.state.offsetSec = patch.offsetSec;
    if (patch.muted !== undefined) deck.state.muted = patch.muted;
    if (patch.solo !== undefined) deck.state.solo = patch.solo;
    if (patch.bus !== undefined) deck.state.bus = patch.bus;

    this.refreshAllDeckGains();
  }

  private refreshAllDeckGains(): void {
    const now = this.ctx?.currentTime ?? 0;
    const anySolo = Array.from(this.decks.values()).some((d) => d.state.solo);

    for (const deck of this.decks.values()) {
      const isCapturePaused =
        (deck.state.sourceKind === 'capture' ||
          deck.state.sourceKind === 'mic') &&
        !deck.state.isPlaying;
      const audible =
        !deck.state.muted &&
        (!anySolo || deck.state.solo) &&
        !isCapturePaused;
      const cf = computeCrossfadeGain(
        deck.state.bus,
        this.masterSettings.crossfader,
      );
      const target = audible ? deck.state.gain * cf : 0;
      deck.gainNode.gain.setTargetAtTime(target, now, 0.015);
    }
  }

  public getDeckSnapshot(id: string): DeckState | null {
    const deck = this.decks.get(id);
    if (!deck) return null;
    this.syncDeckPlayhead(deck);
    return {
      ...deck.state,
      eq: { ...deck.state.eq },
      peaks: [...deck.state.peaks],
    };
  }

  public getAllDeckSnapshots(): DeckState[] {
    const list: DeckState[] = [];
    for (const deck of this.decks.values()) {
      this.syncDeckPlayhead(deck);
      list.push({
        ...deck.state,
        eq: { ...deck.state.eq },
        peaks: [...deck.state.peaks],
      });
    }
    return list;
  }

  private syncDeckPlayhead(deck: InternalDeck): void {
    if (!deck.state.isPlaying || !this.ctx) return;
    if (
      deck.state.sourceKind === 'capture' ||
      deck.state.sourceKind === 'mic'
    ) {
      deck.state.currentTime += 0.03;
      return;
    }
    if (deck.state.sourceKind === 'stream' && deck.mediaEl) {
      deck.state.currentTime = deck.mediaEl.currentTime;
      if (Number.isFinite(deck.mediaEl.duration) && deck.mediaEl.duration > 0) {
        deck.state.duration = deck.mediaEl.duration;
      }
      return;
    }
    if (!deck.buffer) return;
    const elapsed = (this.ctx.currentTime - deck.startCtxTime) * deck.state.rate;
    if (elapsed < 0) {
      deck.state.currentTime = 0;
      return;
    }
    const pos = deck.startOffset + elapsed;
    deck.state.currentTime = deck.state.isLooping
      ? pos % deck.buffer.duration
      : Math.min(deck.buffer.duration, pos);
  }

  public getMetrics(): AudioMetrics {
    if (!this.analyser) {
      return {
        rms: 0,
        peak: 0,
        bassEnergy: 0,
        midEnergy: 0,
        highEnergy: 0,
        spectrum: this.spectrumData,
        waveform: this.waveformData,
      };
    }

    this.analyser.getByteFrequencyData(this.spectrumData);
    this.analyser.getByteTimeDomainData(this.waveformData);

    let sumSq = 0;
    let maxPeak = 0;
    for (let i = 0; i < this.waveformData.length; i++) {
      const centered = (this.waveformData[i] - 128) / 128;
      const abs = Math.abs(centered);
      if (abs > maxPeak) maxPeak = abs;
      sumSq += centered * centered;
    }
    const rms = Math.sqrt(sumSq / this.waveformData.length);

    const avgRange = (start: number, end: number) => {
      let total = 0;
      const clampedEnd = Math.min(this.spectrumData.length, end);
      for (let i = start; i < clampedEnd; i++) {
        total += this.spectrumData[i];
      }
      return total / Math.max(1, (clampedEnd - start) * 255);
    };

    return {
      rms,
      peak: maxPeak,
      bassEnergy: avgRange(0, 14),
      midEnergy: avgRange(14, 96),
      highEnergy: avgRange(96, 280),
      spectrum: this.spectrumData,
      waveform: this.waveformData,
    };
  }

  public async exportMergedMix(): Promise<{
    blob: Blob;
    durationSec: number;
    trackCount: number;
  }> {
    const ctx = this.ensureContext();
    const mergeInputs: MergeableDeckInput[] = [];
    for (const deck of this.decks.values()) {
      if (deck.buffer) {
        mergeInputs.push({
          state: { ...deck.state, eq: { ...deck.state.eq } },
          buffer: deck.buffer,
        });
      } else if (deck.state.sourceKind === 'stream' && deck.mediaEl?.src) {
        try {
          const res = await fetch(deck.mediaEl.src);
          if (res.ok) {
            const arr = await res.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr);
            mergeInputs.push({
              state: { ...deck.state, eq: { ...deck.state.eq } },
              buffer: decoded,
            });
          }
        } catch {
          // skip streams whose remote server disallows full-file CORS fetch
        }
      }
    }

    const result = await renderMergedMixToWav(mergeInputs, this.masterSettings);
    return {
      ...result,
      trackCount: mergeInputs.length,
    };
  }
}

export const ampEngine = new AmpEngine();
