export type SourceKind = 'local' | 'stem' | 'url' | 'capture' | 'mic' | 'stream';

export type CrossfadeBus = 'A' | 'THRU' | 'B';

export type ShaderTextureMode =
  | 'cathedral'
  | 'relic'
  | 'amprig'
  | 'ferrofluid'
  | 'monolith'
  | 'rings'
  | 'lattice';

export type NeonThemeId = 'mono' | 'cyan' | 'violet' | 'emerald' | 'crimson';

export type ServiceProviderId =
  | 'audius'
  | 'spotify'
  | 'apple'
  | 'jiosaavn'
  | 'soundcloud'
  | 'direct';

export type MixStyleId =
  | 'club'
  | 'lofi'
  | 'bassdrop'
  | 'vocal'
  | 'crossfade';

export interface DeckEQ {
  low: number; // -12 to +12 dB
  mid: number; // -12 to +12 dB
  high: number; // -12 to +12 dB
}

export interface DeckState {
  id: string;
  label: string;
  title: string;
  artist: string;
  sourceKind: SourceKind;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  isLooping: boolean;
  gain: number; // 0 to 1.8
  pan: number; // -1 to 1
  rate: number; // 0.5 to 1.5
  offsetSec: number; // 0 to 60s alignment offset for merge
  muted: boolean;
  solo: boolean;
  bus: CrossfadeBus;
  eq: DeckEQ;
  peaks: number[];
  hasAudio: boolean;
}

export interface MasterAmpSettings {
  power: boolean;
  preampGain: number; // 0.2 to 2.5
  tubeDrive: number; // 0 to 100
  bassBoostDb: number; // 0 to 12
  stereoWidth: number; // 0 to 2 (1 = normal)
  limiterEnabled: boolean;
  masterVolume: number; // 0 to 1.6
  crossfader: number; // -1 (A) to +1 (B)
  eqBands: number[]; // 7 bands in dB (-12 to +12): 60, 170, 350, 1000, 3500, 8000, 14000
}

export interface AudioMetrics {
  rms: number;
  peak: number;
  bassEnergy: number;
  midEnergy: number;
  highEnergy: number;
  spectrum: Uint8Array;
  waveform: Uint8Array;
}

export interface StreamSlot {
  id: string;
  provider: ServiceProviderId;
  title: string;
  subtitle: string;
  embedUrl: string;
  originalUrl: string;
  audioUrl?: string;
  artworkUrl?: string;
  durationSec?: number;
  isFullLength?: boolean;
  uri?: string;
}

export interface LocalTrackFile {
  id: string;
  name: string;
  folder: string;
  sizeMb: string;
  file: File;
}

export interface IslandNotice {
  id: string;
  title: string;
  detail: string;
  tone?: 'neutral' | 'active' | 'warn';
}
