import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Eye,
  EyeOff,
  Headphones,
  Layers,
  Music,
  Pause,
  Play,
  Radio,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { DEFAULT_MASTER_SETTINGS, ampEngine } from './audio/AmpEngine';
import { DEMO_STEMS } from './audio/demoStems';
import { AmpConsole } from './components/AmpConsole';
import { CursorFX } from './components/CursorFX';
import { DeckCard } from './components/DeckCard';
import { DynamicIsland } from './components/DynamicIsland';
import type { WorkspaceViewMode } from './components/DynamicIsland';
import { GlassPlayer } from './components/GlassPlayer';
import { ManualPanel } from './components/ManualPanel';
import { StreamingHub } from './components/StreamingHub';
import { ThreeAmpCanvas } from './components/ThreeAmpCanvas';
import { fetchSpotifyOEmbed } from './services/streaming';
import {
  loadSavedMasterSettings,
  loadSavedShaderMode,
  loadSavedStreams,
  saveMasterSettings,
  saveShaderMode,
  saveStreamsBackup,
} from './services/storage';
import { NEON_THEMES } from './themes/neon';
import type {
  DeckState,
  IslandNotice,
  MasterAmpSettings,
  MixStyleId,
  NeonThemeId,
  ShaderTextureMode,
  StreamSlot,
} from './types/amp';
import './App.css';

const DECK_LETTERS = ['A', 'B', 'C', 'D'];
const STORAGE_NEON = 'genx_neon_theme';

const MIX_STYLE_OPTIONS: Array<{ id: MixStyleId; label: string }> = [
  { id: 'club', label: 'Club Blend' },
  { id: 'lofi', label: 'Lo-Fi Warmth' },
  { id: 'bassdrop', label: 'Bass Drop' },
  { id: 'vocal', label: 'Vocal Focus' },
  { id: 'crossfade', label: 'Auto Crossfade' },
];

function initDefaultDecks(): DeckState[] {
  if (ampEngine.getAllDeckSnapshots().length === 0) {
    const ctx = ampEngine.ensureContext();
    const d1 = ampEngine.createDeck('deck-1', 'DECK A', 'A');
    const d2 = ampEngine.createDeck('deck-2', 'DECK B', 'B');

    const stemA = DEMO_STEMS[0];
    const stemB = DEMO_STEMS[2];
    ampEngine.loadBufferIntoDeck(d1.id, stemA.generate(ctx), {
      title: stemA.title,
      artist: stemA.artist,
      sourceKind: 'stem',
    });
    ampEngine.loadBufferIntoDeck(d2.id, stemB.generate(ctx), {
      title: stemB.title,
      artist: stemB.artist,
      sourceKind: 'stem',
    });
  }
  return ampEngine.getAllDeckSnapshots();
}

export function App() {
  const [master, setMaster] = useState<MasterAmpSettings>(() => {
    const initial = loadSavedMasterSettings({
      ...DEFAULT_MASTER_SETTINGS,
      eqBands: [...DEFAULT_MASTER_SETTINGS.eqBands],
    });
    ampEngine.applyMasterSettings(initial);
    return initial;
  });
  const [decks, setDecks] = useState<DeckState[]>(initDefaultDecks);
  const [streams, setStreams] = useState<StreamSlot[]>(loadSavedStreams);
  const [activePlayerStreamId, setActivePlayerStreamId] = useState<
    string | null
  >(null);
  const [playerDeckIdx, setPlayerDeckIdx] = useState(0);
  const [attachedDeckStreams, setAttachedDeckStreams] = useState<
    Record<string, StreamSlot | null>
  >({});
  const [activeMixStyle, setActiveMixStyle] = useState<MixStyleId | null>(null);

  const [shaderMode, setShaderMode] =
    useState<ShaderTextureMode>(loadSavedShaderMode);
  const [neonTheme, setNeonTheme] = useState<NeonThemeId>(() => {
    const saved = localStorage.getItem(STORAGE_NEON) as NeonThemeId | null;
    return saved && saved in NEON_THEMES ? saved : 'mono';
  });
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('decks');
  const [notice, setNotice] = useState<IslandNotice | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const noticeTimerRef = useRef<number | null>(null);
  const crossfadeAnimRef = useRef<number | null>(null);

  useEffect(() => {
    const t = NEON_THEMES[neonTheme];
    const root = document.documentElement.style;
    root.setProperty('--accent', t.hex);
    root.setProperty('--accent-rgb', t.rgb);
    root.setProperty('--accent-soft', t.soft);
    localStorage.setItem(STORAGE_NEON, neonTheme);
  }, [neonTheme]);

  // Automatic backup persistence for added streams, 3D mode, and amp settings
  useEffect(() => {
    saveStreamsBackup(streams);
  }, [streams]);

  useEffect(() => {
    saveShaderMode(shaderMode);
  }, [shaderMode]);

  useEffect(() => {
    saveMasterSettings(master);
  }, [master]);

  // Live audio-reactive CSS variables powering dynamic backgrounds, buttons, and text glow
  useEffect(() => {
    let raf = 0;
    let frame = 0;
    let smoothEnergy = 0;
    let smoothBass = 0;
    let smoothHigh = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      frame++;
      if (frame % 2 !== 0) return;

      const m = ampEngine.getMetrics();
      const targetEnergy = master.power ? Math.min(1, m.rms * 2.8) : 0;
      const targetBass = master.power ? Math.min(1, m.bassEnergy * 1.4) : 0;
      const targetHigh = master.power ? Math.min(1, m.highEnergy * 1.5) : 0;

      smoothEnergy += (targetEnergy - smoothEnergy) * 0.28;
      smoothBass += (targetBass - smoothBass) * 0.28;
      smoothHigh += (targetHigh - smoothHigh) * 0.28;

      const root = document.documentElement.style;
      root.setProperty('--audio-energy', smoothEnergy.toFixed(3));
      root.setProperty('--audio-bass', smoothBass.toFixed(3));
      root.setProperty('--audio-high', smoothHigh.toFixed(3));
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [master.power]);

  useEffect(() => {
    return () => {
      if (crossfadeAnimRef.current) {
        cancelAnimationFrame(crossfadeAnimRef.current);
      }
    };
  }, []);

  const pushNotice = useCallback(
    (title: string, detail: string, tone: IslandNotice['tone'] = 'active') => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
      setNotice({
        id: String(Date.now()),
        title,
        detail,
        tone,
      });
      noticeTimerRef.current = window.setTimeout(() => {
        setNotice(null);
      }, 4200);
    },
    [],
  );

  const syncDecks = useCallback(() => {
    setDecks(ampEngine.getAllDeckSnapshots());
  }, []);

  const anyPlaying = decks.some((d) => d.isPlaying);
  useEffect(() => {
    if (!anyPlaying) return;
    const id = window.setInterval(() => {
      setDecks(ampEngine.getAllDeckSnapshots());
    }, 70);
    return () => window.clearInterval(id);
  }, [anyPlaying]);

  const handleMasterChange = useCallback((patch: Partial<MasterAmpSettings>) => {
    setMaster((prev) => {
      const next: MasterAmpSettings = {
        ...prev,
        ...patch,
        eqBands: patch.eqBands ? [...patch.eqBands] : [...prev.eqBands],
      };
      ampEngine.applyMasterSettings(next);
      return next;
    });
  }, []);

  const handleResetMaster = useCallback(() => {
    const fresh: MasterAmpSettings = {
      ...DEFAULT_MASTER_SETTINGS,
      eqBands: [...DEFAULT_MASTER_SETTINGS.eqBands],
    };
    setMaster(fresh);
    setActiveMixStyle(null);
    ampEngine.applyMasterSettings(fresh);
    pushNotice('DSP Reset', 'Flat baseline restored');
  }, [pushNotice]);

  const handleApplyMixStyle = (style: MixStyleId) => {
    if (crossfadeAnimRef.current) {
      cancelAnimationFrame(crossfadeAnimRef.current);
      crossfadeAnimRef.current = null;
    }
    setActiveMixStyle(style);

    if (style === 'club') {
      handleMasterChange({
        preampGain: 1.15,
        tubeDrive: 24,
        bassBoostDb: 4.5,
        stereoWidth: 1.3,
        crossfader: 0,
        eqBands: [4, 2, -1, 0, 2, 3.5, 3],
      });
      decks.forEach((d, idx) =>
        ampEngine.updateDeckParams(d.id, {
          rate: 1.0,
          gain: 0.95,
          pan: idx % 2 === 0 ? -0.1 : 0.1,
          eq: { low: idx === 0 ? 3 : -2, mid: 0, high: 2 },
        }),
      );
      syncDecks();
      pushNotice('Mix Style: Club Blend', 'Tight bass & wide highs');
    } else if (style === 'lofi') {
      handleMasterChange({
        preampGain: 1.1,
        tubeDrive: 62,
        bassBoostDb: 3.0,
        stereoWidth: 0.85,
        crossfader: 0,
        eqBands: [2, 3, 2, 1, -2.5, -5, -7],
      });
      decks.forEach((d) =>
        ampEngine.updateDeckParams(d.id, {
          rate: 0.94,
          eq: { low: 2, mid: 2.5, high: -4 },
        }),
      );
      syncDecks();
      pushNotice('Mix Style: Lo-Fi Warmth', 'Heavy tube saturation & warm highs');
    } else if (style === 'bassdrop') {
      handleMasterChange({
        preampGain: 1.25,
        tubeDrive: 34,
        bassBoostDb: 7.5,
        stereoWidth: 1.15,
        limiterEnabled: true,
        crossfader: 0,
        eqBands: [6.5, 4, 0, -1, 1.5, 3, 2],
      });
      decks.forEach((d, idx) =>
        ampEngine.updateDeckParams(d.id, {
          rate: 1.0,
          eq: { low: idx === 0 ? 5 : 1, mid: 0, high: 1.5 },
        }),
      );
      syncDecks();
      pushNotice('Mix Style: Bass Drop', 'Sub boost +7.5 dB active');
    } else if (style === 'vocal') {
      handleMasterChange({
        preampGain: 1.08,
        tubeDrive: 14,
        bassBoostDb: 1.0,
        stereoWidth: 1.45,
        crossfader: 0,
        eqBands: [-2, -1, -2.5, 4.5, 4.5, 2.5, 1.5],
      });
      decks.forEach((d) =>
        ampEngine.updateDeckParams(d.id, {
          rate: 1.0,
          eq: { low: -2, mid: 4, high: 2.5 },
        }),
      );
      syncDecks();
      pushNotice('Mix Style: Vocal Focus', '1kHz–3.5kHz clarity boosted');
    } else if (style === 'crossfade') {
      const startVal = master.crossfader < 0 ? -1 : master.crossfader > 0 ? 1 : -1;
      const targetVal = startVal < 0 ? 1 : -1;
      const startTime = performance.now();
      const durationMs = 2800;

      const step = (now: number) => {
        const p = Math.min(1, (now - startTime) / durationMs);
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const val = startVal + (targetVal - startVal) * eased;
        handleMasterChange({ crossfader: Number(val.toFixed(2)) });
        if (p < 1) {
          crossfadeAnimRef.current = requestAnimationFrame(step);
        } else {
          crossfadeAnimRef.current = null;
        }
      };
      crossfadeAnimRef.current = requestAnimationFrame(step);
      pushNotice(
        'Mix Style: Auto Crossfade',
        startVal < 0 ? 'Gliding Deck A → Deck B' : 'Gliding Deck B → Deck A',
      );
    }
  };

  const handleSetDeckCount = (targetCount: 2 | 4) => {
    let current = ampEngine.getAllDeckSnapshots();
    if (targetCount === 4) {
      const ctx = ampEngine.ensureContext();
      while (current.length < 4) {
        const idx = current.length;
        const letter = DECK_LETTERS[idx] ?? String(idx + 1);
        const created = ampEngine.createDeck(
          `deck-${idx + 1}-${Date.now()}`,
          `DECK ${letter}`,
          idx % 2 === 0 ? 'A' : 'B',
        );
        const stem = DEMO_STEMS[idx % DEMO_STEMS.length];
        ampEngine.loadBufferIntoDeck(created.id, stem.generate(ctx), {
          title: stem.title,
          artist: stem.artist,
          sourceKind: 'stem',
        });
        current = ampEngine.getAllDeckSnapshots();
      }
      syncDecks();
      pushNotice('4 Decks Active', 'Decks A–D ready to merge');
    } else {
      while (current.length > 2) {
        const last = current[current.length - 1];
        ampEngine.removeDeck(last.id);
        setAttachedDeckStreams((prev) => {
          const next = { ...prev };
          delete next[last.id];
          return next;
        });
        current = ampEngine.getAllDeckSnapshots();
      }
      setPlayerDeckIdx((idx) => Math.min(idx, 1));
      syncDecks();
      pushNotice('2 Decks Active', 'Dual-deck mode');
    }
  };

  const handleRemoveDeck = (deckId: string) => {
    ampEngine.removeDeck(deckId);
    syncDecks();
    pushNotice('Deck Removed', 'Channel disconnected');
  };

  const handleLoadFile = async (deckId: string, file: File) => {
    try {
      const snap = await ampEngine.loadFileIntoDeck(deckId, file);
      setAttachedDeckStreams((prev) => ({ ...prev, [deckId]: null }));
      syncDecks();
      pushNotice(`Loaded ${snap.label}`, snap.title);
    } catch (err: unknown) {
      pushNotice(
        'Audio Decode Error',
        err instanceof Error ? err.message : 'Unsupported file',
        'warn',
      );
    }
  };

  const handleLoadLocalFiles = async (files: File[], targetDeckId?: string) => {
    if (targetDeckId && files[0]) {
      await handleLoadFile(targetDeckId, files[0]);
      return;
    }
    let currentDecks = ampEngine.getAllDeckSnapshots();
    while (currentDecks.length < Math.min(4, files.length)) {
      const idx = currentDecks.length;
      const letter = DECK_LETTERS[idx] ?? String(idx + 1);
      ampEngine.createDeck(
        `deck-local-${idx + 1}-${Date.now()}`,
        `DECK ${letter}`,
        idx % 2 === 0 ? 'A' : 'B',
      );
      currentDecks = ampEngine.getAllDeckSnapshots();
    }
    for (let i = 0; i < Math.min(4, files.length); i++) {
      await ampEngine.loadFileIntoDeck(currentDecks[i].id, files[i]);
    }
    syncDecks();
    pushNotice(
      'Local Songs Loaded',
      `${Math.min(4, files.length)} tracks assigned`,
    );
  };

  const handleLoadStem = (deckId: string, stemId: string) => {
    const preset = DEMO_STEMS.find((s) => s.id === stemId);
    if (!preset) return;
    const ctx = ampEngine.ensureContext();
    const buf = preset.generate(ctx);
    const snap = ampEngine.loadBufferIntoDeck(deckId, buf, {
      title: preset.title,
      artist: preset.artist,
      sourceKind: 'stem',
    });
    setAttachedDeckStreams((prev) => ({ ...prev, [deckId]: null }));
    syncDecks();
    pushNotice(`Stem → ${snap.label}`, preset.title);
  };

  const handleLoadUrl = async (deckId: string, url: string) => {
    try {
      const snap = await ampEngine.loadUrlIntoDeck(deckId, url);
      setAttachedDeckStreams((prev) => ({ ...prev, [deckId]: null }));
      syncDecks();
      pushNotice(`URL → ${snap.label}`, snap.title);
    } catch (err: unknown) {
      pushNotice(
        'URL Stream Error',
        err instanceof Error ? err.message : 'Network error',
        'warn',
      );
    }
  };

  const handleSendStreamToDeck = async (slot: StreamSlot, deckId: string) => {
    if (slot.audioUrl) {
      try {
        const snap = ampEngine.loadStreamAudioIntoDeck(deckId, slot.audioUrl, {
          title: slot.title,
          artist: slot.subtitle,
          durationSec: slot.durationSec,
        });
        setAttachedDeckStreams((prev) => ({ ...prev, [deckId]: null }));
        ampEngine.playDeck(deckId);
        syncDecks();
        pushNotice(
          slot.isFullLength
            ? `Full Track Live (${snap.label})`
            : `Stream Live (${snap.label})`,
          slot.title,
        );
        return;
      } catch {
        // Fallback to mounting stream card inside deck
      }
    }
    setAttachedDeckStreams((prev) => ({ ...prev, [deckId]: slot }));
    setViewMode('decks');
    const deckLabel = decks.find((d) => d.id === deckId)?.label ?? 'Deck';
    pushNotice(`Stream Attached → ${deckLabel}`, slot.title);
  };

  const handleAddStream = (slot: StreamSlot) => {
    setStreams((prev) => {
      if (prev.some((item) => item.id === slot.id)) return prev;
      return [slot, ...prev];
    });
    if (slot.provider === 'spotify' && slot.originalUrl) {
      void fetchSpotifyOEmbed(slot.originalUrl).then((meta) => {
        if (!meta) return;
        setStreams((prev) =>
          prev.map((item) =>
            item.id === slot.id
              ? {
                  ...item,
                  title: meta.title || item.title,
                  artworkUrl: meta.thumbnailUrl || item.artworkUrl,
                }
              : item,
          ),
        );
      });
    }
  };

  const handleRemoveStream = (streamId: string) => {
    setStreams((prev) => prev.filter((item) => item.id !== streamId));
    if (activePlayerStreamId === streamId) {
      setActivePlayerStreamId(null);
    }
  };

  const handlePlayStreamInPlayer = async (slot: StreamSlot) => {
    setViewMode('player');
    if (slot.audioUrl && decks[0]) {
      try {
        ampEngine.loadStreamAudioIntoDeck(decks[0].id, slot.audioUrl, {
          title: slot.title,
          artist: slot.subtitle,
          durationSec: slot.durationSec,
        });
        setActivePlayerStreamId(null);
        setPlayerDeckIdx(0);
        ampEngine.playDeck(decks[0].id);
        syncDecks();
        pushNotice(
          slot.isFullLength ? 'Playing Full Track' : 'Playing in Player',
          slot.title,
        );
        return;
      } catch {
        // fallback to embed inside Player
      }
    }
    setActivePlayerStreamId(slot.id);
    pushNotice('Stream Ready in Player', slot.title);
  };

  const handleCaptureAudio = async (
    deckId: string,
    labelOverride?: string,
  ) => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      stream.getVideoTracks().forEach((vt) => vt.stop());

      const snap = ampEngine.attachMediaStreamToDeck(
        deckId,
        stream,
        labelOverride || 'Captured Tab Audio',
        'Live 3D Amp Input',
        'capture',
      );
      syncDecks();
      pushNotice(`Live Input → ${snap.label}`, 'Streaming into 3D Amp');
    } catch (err: unknown) {
      pushNotice(
        'Capture Cancelled',
        err instanceof Error ? err.message : 'Share tab audio to capture',
        'warn',
      );
    }
  };

  const handleConnectMic = async (targetDeckId?: string) => {
    const deckId = targetDeckId || decks[0]?.id || 'deck-1';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const snap = ampEngine.attachMediaStreamToDeck(
        deckId,
        stream,
        'Mic / Line-In',
        'Hardware Input',
        'mic',
      );
      syncDecks();
      pushNotice(`Mic / Line-In → ${snap.label}`, 'Live audio active');
    } catch (err: unknown) {
      pushNotice(
        'Mic Blocked',
        err instanceof Error ? err.message : 'Allow microphone access',
        'warn',
      );
    }
  };

  const handlePlayPause = (deckId: string) => {
    const target = decks.find((d) => d.id === deckId);
    if (!target) return;
    if (target.isPlaying) {
      ampEngine.pauseDeck(deckId);
    } else {
      ampEngine.playDeck(deckId);
    }
    syncDecks();
  };

  const handleCycleTrackFromIsland = (dir: -1 | 1) => {
    const playable = decks.filter((d) => d.hasAudio);
    if (playable.length === 0) return;
    const currentIdx = playable.findIndex((d) => d.isPlaying);
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + dir + playable.length) % playable.length;
    ampEngine.pauseAll();
    ampEngine.playDeck(playable[nextIdx].id);
    syncDecks();
    pushNotice(`Playing ${playable[nextIdx].label}`, playable[nextIdx].title);
  };

  const handleSeek = (deckId: string, timeSec: number) => {
    ampEngine.seekDeck(deckId, timeSec);
    syncDecks();
  };

  const handleUpdateDeck = (
    deckId: string,
    patch: Parameters<typeof ampEngine.updateDeckParams>[1],
  ) => {
    ampEngine.updateDeckParams(deckId, patch);
    syncDecks();
  };

  const handlePlayAll = () => {
    ampEngine.playAllLoaded();
    syncDecks();
    pushNotice('Merged Mix Playing', 'All decks synced');
  };

  const handlePauseAll = () => {
    ampEngine.pauseAll();
    syncDecks();
    pushNotice('Paused', 'All decks halted');
  };

  const handleExportMix = async () => {
    setIsExporting(true);
    pushNotice('Rendering Mix', 'Processing WAV mixdown…');
    try {
      const { blob, durationSec, trackCount } =
        await ampEngine.exportMergedMix();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `genx-merged-mix-${Date.now()}.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      pushNotice(
        'WAV Exported',
        `${trackCount} tracks (${durationSec.toFixed(1)}s)`,
      );
    } catch (err: unknown) {
      pushNotice(
        'Merge Failed',
        err instanceof Error ? err.message : 'Load buffered tracks first',
        'warn',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoad4TrackCombo = () => {
    const ctx = ampEngine.ensureContext();
    let current = ampEngine.getAllDeckSnapshots();
    while (current.length < 4) {
      const idx = current.length;
      const letter = DECK_LETTERS[idx] ?? String(idx + 1);
      ampEngine.createDeck(
        `deck-combo-${idx + 1}`,
        `DECK ${letter}`,
        idx % 2 === 0 ? 'A' : 'B',
      );
      current = ampEngine.getAllDeckSnapshots();
    }

    current.slice(0, 4).forEach((deck, idx) => {
      const stem = DEMO_STEMS[idx % DEMO_STEMS.length];
      ampEngine.loadBufferIntoDeck(deck.id, stem.generate(ctx), {
        title: stem.title,
        artist: stem.artist,
        sourceKind: 'stem',
      });
    });
    ampEngine.playAllLoaded();
    syncDecks();
    pushNotice('4-Track Combo', 'All 4 decks playing');
  };

  const getMetrics = useCallback(() => ampEngine.getMetrics(), []);
  const hasMergeableAudio = decks.some(
    (d) => d.hasAudio && d.sourceKind !== 'capture' && d.sourceKind !== 'mic',
  );

  const showPlayer = viewMode === 'player' || viewMode === 'all';
  const showDecks = viewMode === 'decks' || viewMode === 'all';
  const showAmp = viewMode === 'amp' || viewMode === 'all';
  const showSources = viewMode === 'sources' || viewMode === 'all';
  const showManual = viewMode === 'manual';

  return (
    <>
      <ThreeAmpCanvas
        mode={shaderMode}
        neonTheme={neonTheme}
        power={master.power}
        tubeDrive={master.tubeDrive}
        getMetrics={getMetrics}
      />

      <CursorFX neonTheme={neonTheme} />

      <DynamicIsland
        power={master.power}
        decks={decks}
        master={master}
        shaderMode={shaderMode}
        neonTheme={neonTheme}
        notice={notice}
        getMetrics={getMetrics}
        onTogglePower={() => handleMasterChange({ power: !master.power })}
        onPlayAll={handlePlayAll}
        onPauseAll={handlePauseAll}
        onCycleTrack={handleCycleTrackFromIsland}
        onPlayDeck={handlePlayPause}
        onMasterVolume={(v) => handleMasterChange({ masterVolume: v })}
        onTubeDrive={(v) => handleMasterChange({ tubeDrive: v })}
        onPreampGain={(v) => handleMasterChange({ preampGain: v })}
        onShaderChange={(mode) => {
          setShaderMode(mode);
          pushNotice('3D Model', mode.toUpperCase());
        }}
        onNeonThemeChange={(theme) => {
          setNeonTheme(theme);
          pushNotice('Theme', NEON_THEMES[theme].label);
        }}
      />

      {/* Fixed Small Book-Icon Manual Button on the Right Side */}
      <button
        type="button"
        aria-label="Open User Manual"
        title="User Manual"
        className={`btn-ghost ${showManual ? 'active' : ''}`}
        onClick={() =>
          setViewMode(viewMode === 'manual' ? 'decks' : 'manual')
        }
        style={{
          position: 'fixed',
          top: 16,
          right: 18,
          zIndex: 65,
          width: 40,
          height: 40,
          padding: 0,
          borderRadius: '50%',
          backdropFilter: 'blur(16px)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.65)',
        }}
      >
        <BookOpen size={16} />
      </button>

      <main className="app-shell">
        <section
          className="stage-showcase"
          style={{
            minHeight: viewMode === 'zen' ? '72vh' : '310px',
            justifyContent: 'flex-end',
            transition: 'min-height 0.35s ease',
          }}
        >
          <div className="stage-showcase-bar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h1
                  className="font-display dynamic-title"
                  style={{
                    margin: 0,
                    fontSize: 'clamp(26px, 3.6vw, 40px)',
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    lineHeight: 1.05,
                  }}
                >
                  GENX 3D AMP
                </h1>
                <span
                  className="font-mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 10.5,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(12,13,16,0.58)',
                    border: '1px solid rgba(var(--accent-rgb), 0.28)',
                    color: '#e5e7eb',
                  }}
                >
                  <span className="dynamic-badge-pulse" />
                  {anyPlaying
                    ? `LIVE · ${decks.filter((d) => d.isPlaying).length} ACTIVE`
                    : `BACKUP · ${streams.length} STREAMS SAVED`}
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn-white"
                  onClick={anyPlaying ? handlePauseAll : handlePlayAll}
                >
                  {anyPlaying ? <Pause size={14} /> : <Play size={14} />}
                  {anyPlaying ? 'Pause Mix' : 'Play Mix'}
                </button>
                <button
                  type="button"
                  className="btn-chrome"
                  onClick={handleLoad4TrackCombo}
                >
                  <Sparkles size={14} /> 4-Track Combo
                </button>
                <button
                  type="button"
                  className="btn-chrome"
                  disabled={!hasMergeableAudio || isExporting}
                  onClick={handleExportMix}
                >
                  <Download size={14} />
                  {isExporting ? 'Merging…' : 'Export WAV'}
                </button>
                <button
                  type="button"
                  className="btn-chrome"
                  onClick={() =>
                    void handleCaptureAudio(
                      decks[0]?.id ?? 'deck-1',
                      'Live Tab Audio',
                    )
                  }
                >
                  <Headphones size={14} /> Capture Tab Audio
                </button>
              </div>
            </div>

            <nav aria-label="Workspace View" className="dock-nav">
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'player' ? 'active' : ''}`}
                onClick={() => setViewMode('player')}
              >
                <Music size={13} /> Player
              </button>
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'decks' ? 'active' : ''}`}
                onClick={() => setViewMode('decks')}
              >
                <Layers size={13} /> Decks ({decks.length})
              </button>
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'amp' ? 'active' : ''}`}
                onClick={() => setViewMode('amp')}
              >
                <Sliders size={13} /> Amp &amp; EQ
              </button>
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'sources' ? 'active' : ''}`}
                onClick={() => setViewMode('sources')}
              >
                <Radio size={13} /> Add Stream
              </button>
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'all' ? 'active' : ''}`}
                onClick={() => setViewMode('all')}
              >
                All
              </button>
              <button
                type="button"
                className={`btn-ghost ${viewMode === 'zen' ? 'active' : ''}`}
                onClick={() =>
                  setViewMode(viewMode === 'zen' ? 'decks' : 'zen')
                }
                title="Toggle 3D Stage View"
              >
                {viewMode === 'zen' ? (
                  <>
                    <Eye size={13} /> Show UI
                  </>
                ) : (
                  <>
                    <EyeOff size={13} /> 3D View
                  </>
                )}
              </button>
            </nav>
          </div>
        </section>

        {showManual && <ManualPanel />}

        {showPlayer && (
          <GlassPlayer
            decks={decks}
            streams={streams}
            selectedDeckIdx={playerDeckIdx}
            activeStreamId={activePlayerStreamId}
            getMetrics={getMetrics}
            onSelectDeckIdx={setPlayerDeckIdx}
            onAddStream={handleAddStream}
            onSelectStream={setActivePlayerStreamId}
            onSendStreamToDeck={(slot, deckId) =>
              void handleSendStreamToDeck(slot, deckId)
            }
            onCaptureStreamAudio={(label) =>
              void handleCaptureAudio(decks[0]?.id ?? 'deck-1', label)
            }
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onUpdateDeck={handleUpdateDeck}
            onPlayAll={handlePlayAll}
            onPauseAll={handlePauseAll}
            onNotify={(title, detail) => pushNotice(title, detail)}
          />
        )}

        {showDecks && (
          <section
            id="mixer"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {/* Decks Header + Mixing Styles Strip + 2/4 Decks Toggle */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '0 4px',
              }}
            >
              <span
                className="font-mono"
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: '#dfe3ec',
                }}
              >
                DECKS ({decks.length} / 4)
              </span>

              {/* Mixing Styles Presets */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    fontSize: 10.5,
                    color: '#9ca3b0',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    marginRight: 2,
                  }}
                >
                  <Wand2 size={11} /> MIX STYLE:
                </span>
                {MIX_STYLE_OPTIONS.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    className={`btn-ghost ${activeMixStyle === style.id ? 'active' : ''}`}
                    style={{ padding: '5px 10px', fontSize: 11 }}
                    onClick={() => handleApplyMixStyle(style.id)}
                  >
                    {style.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`btn-ghost ${decks.length <= 2 ? 'active' : ''}`}
                  onClick={() => handleSetDeckCount(2)}
                >
                  2 Decks
                </button>
                <button
                  type="button"
                  className={`btn-ghost ${decks.length === 4 ? 'active' : ''}`}
                  onClick={() => handleSetDeckCount(4)}
                >
                  4 Decks
                </button>
              </div>
            </div>

            <div className="decks-grid">
              {decks.map((deck) => (
                <DeckCard
                  key={deck.id}
                  deck={deck}
                  streams={streams}
                  attachedStream={attachedDeckStreams[deck.id] ?? null}
                  canRemove={decks.length > 2}
                  onLoadFile={handleLoadFile}
                  onLoadStem={handleLoadStem}
                  onLoadStream={(deckId, slot) =>
                    void handleSendStreamToDeck(slot, deckId)
                  }
                  onClearAttachedStream={(deckId) =>
                    setAttachedDeckStreams((prev) => ({
                      ...prev,
                      [deckId]: null,
                    }))
                  }
                  onLoadUrl={handleLoadUrl}
                  onCaptureAudio={(id) => void handleCaptureAudio(id)}
                  onPlayPause={handlePlayPause}
                  onSeek={handleSeek}
                  onUpdate={handleUpdateDeck}
                  onRemove={handleRemoveDeck}
                />
              ))}
            </div>
          </section>
        )}

        {showAmp && (
          <AmpConsole
            master={master}
            getMetrics={getMetrics}
            onChangeMaster={handleMasterChange}
            onResetMaster={handleResetMaster}
          />
        )}

        {showSources && (
          <StreamingHub
            decks={decks}
            streams={streams}
            onAddStream={handleAddStream}
            onRemoveStream={handleRemoveStream}
            onPlayStreamInPlayer={(slot) => void handlePlayStreamInPlayer(slot)}
            onSendStreamToDeck={(slot, deckId) =>
              void handleSendStreamToDeck(slot, deckId)
            }
            onLoadLocalFiles={(files, deckId) =>
              void handleLoadLocalFiles(files, deckId)
            }
            onCaptureIntoDeck={(label, deckId) => {
              const targetId = deckId ?? decks[0]?.id ?? 'deck-1';
              void handleCaptureAudio(targetId, label);
            }}
            onConnectMic={(deckId) => void handleConnectMic(deckId)}
            onNotify={(title, detail) => pushNotice(title, detail)}
          />
        )}
      </main>
    </>
  );
}

export default App;
