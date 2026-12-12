import type { MasterAmpSettings, ShaderTextureMode, StreamSlot } from '../types/amp';
import { CURATED_STREAM_SLOTS } from './streaming';

const STREAMS_STORAGE_KEY = 'genx_saved_streams_v1';
const SHADER_STORAGE_KEY = 'genx_shader_mode_v1';
const MASTER_STORAGE_KEY = 'genx_master_settings_v1';
const FAVORITES_STORAGE_KEY = 'genx_favorites_v1';

export function loadSavedStreams(): StreamSlot[] {
  try {
    const raw = localStorage.getItem(STREAMS_STORAGE_KEY);
    if (raw === null) {
      localStorage.setItem(
        STREAMS_STORAGE_KEY,
        JSON.stringify(CURATED_STREAM_SLOTS),
      );
      return CURATED_STREAM_SLOTS;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return CURATED_STREAM_SLOTS;
    return parsed as StreamSlot[];
  } catch {
    return CURATED_STREAM_SLOTS;
  }
}

export function saveStreamsBackup(streams: StreamSlot[]): void {
  try {
    localStorage.setItem(STREAMS_STORAGE_KEY, JSON.stringify(streams));
  } catch {
    // ignore quota errors
  }
}

export function loadSavedShaderMode(): ShaderTextureMode {
  const raw = localStorage.getItem(SHADER_STORAGE_KEY) as ShaderTextureMode | null;
  const valid: ShaderTextureMode[] = [
    'cathedral',
    'relic',
    'amprig',
    'ferrofluid',
    'monolith',
    'rings',
    'lattice',
  ];
  return raw && valid.includes(raw) ? raw : 'cathedral';
}

export function saveShaderMode(mode: ShaderTextureMode): void {
  localStorage.setItem(SHADER_STORAGE_KEY, mode);
}

export function loadSavedMasterSettings(
  fallback: MasterAmpSettings,
): MasterAmpSettings {
  try {
    const raw = localStorage.getItem(MASTER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MasterAmpSettings>;
    return {
      ...fallback,
      ...parsed,
      eqBands:
        Array.isArray(parsed.eqBands) && parsed.eqBands.length === 7
          ? parsed.eqBands
          : [...fallback.eqBands],
    };
  } catch {
    return fallback;
  }
}

export function saveMasterSettings(settings: MasterAmpSettings): void {
  try {
    localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadFavorites(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function saveFavorites(favs: Record<string, boolean>): void {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favs));
  } catch {
    // ignore
  }
}
