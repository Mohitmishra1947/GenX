import { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Headphones,
  Heart,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  loadSpotifyIFrameApi,
  searchPublicCatalog,
} from '../services/streaming';
import { loadFavorites, saveFavorites } from '../services/storage';
import type { SpotifyEmbedController } from '../services/streaming';
import type { AudioMetrics, DeckState, StreamSlot } from '../types/amp';

interface GlassPlayerProps {
  decks: DeckState[];
  streams: StreamSlot[];
  selectedDeckIdx: number;
  activeStreamId: string | null;
  getMetrics: () => AudioMetrics;
  onSelectDeckIdx: (idx: number) => void;
  onAddStream: (slot: StreamSlot) => void;
  onSelectStream: (streamId: string | null) => void;
  onSendStreamToDeck: (slot: StreamSlot, deckId: string) => void;
  onCaptureStreamAudio: (label: string) => void;
  onPlayPause: (deckId: string) => void;
  onSeek: (deckId: string, timeSec: number) => void;
  onUpdateDeck: (
    deckId: string,
    patch: Partial<Pick<DeckState, 'isLooping' | 'muted' | 'gain'>>,
  ) => void;
  onPlayAll: () => void;
  onPauseAll: () => void;
  onNotify: (title: string, detail: string) => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function GlassPlayer({
  decks,
  streams,
  selectedDeckIdx,
  activeStreamId,
  getMetrics,
  onSelectDeckIdx,
  onAddStream,
  onSelectStream,
  onSendStreamToDeck,
  onCaptureStreamAudio,
  onPlayPause,
  onSeek,
  onUpdateDeck,
  onPlayAll,
  onPauseAll,
  onNotify,
}: GlassPlayerProps) {
  const [favorites, setFavorites] =
    useState<Record<string, boolean>>(loadFavorites);
  const [vizBars, setVizBars] = useState<number[]>(new Array(18).fill(0.14));

  // Hidden Spotify EmbedController state so Player UI never turns black
  const spotifyHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyCtrlRef = useRef<SpotifyEmbedController | null>(null);
  const currentSpotifyUriRef = useRef<string>('');
  const [spPlaying, setSpPlaying] = useState(false);
  const [spPosSec, setSpPosSec] = useState(0);
  const [spDurSec, setSpDurSec] = useState(30);
  const [spLoop, setSpLoop] = useState(false);
  const [spMuted, setSpMuted] = useState(false);

  // Direct HTMLAudio fallback for direct catalog streams inside Player
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const [directPlaying, setDirectPlaying] = useState(false);
  const [directPosSec, setDirectPosSec] = useState(0);
  const [directDurSec, setDirectDurSec] = useState(0);

  // Separate Stream Songs section + Search bar
  const [streamSearch, setStreamSearch] = useState('');
  const [foundSongs, setFoundSongs] = useState<StreamSlot[]>([]);
  const [isSearchingSongs, setIsSearchingSongs] = useState(false);

  const safeIdx = Math.min(selectedDeckIdx, Math.max(0, decks.length - 1));
  const activeDeck = decks[safeIdx];
  const activeStream = activeStreamId
    ? streams.find((s) => s.id === activeStreamId) ?? null
    : null;
  const anyDeckPlaying = decks.some((d) => d.isPlaying);

  const isSpotifyActive = Boolean(activeStream && activeStream.provider === 'spotify' && activeStream.uri);
  const isDirectActive = Boolean(activeStream && activeStream.audioUrl);

  useEffect(() => {
    if (!isSpotifyActive || !activeStream?.uri) {
      if (spotifyCtrlRef.current) {
        try {
          spotifyCtrlRef.current.pause();
        } catch {
          // ignore
        }
      }
      return;
    }
    const uri = activeStream.uri;
    let cancelled = false;

    if (spotifyCtrlRef.current) {
      if (currentSpotifyUriRef.current !== uri) {
        currentSpotifyUriRef.current = uri;
        spotifyCtrlRef.current.loadUri(uri);
      }
      return;
    }

    const host = spotifyHostRef.current;
    if (!host) return;
    currentSpotifyUriRef.current = uri;

    loadSpotifyIFrameApi().then((api) => {
      if (cancelled || !spotifyHostRef.current) return;
      api.createController(
        spotifyHostRef.current,
        { width: 300, height: 80, uri },
        (controller) => {
          if (cancelled) {
            controller.destroy();
            return;
          }
          spotifyCtrlRef.current = controller;
          controller.addListener('playback_update', (e) => {
            const d = e.data;
            if (!d) return;
            const pos = (d.position ?? 0) / 1000;
            const dur = Math.max(1, (d.duration ?? 30000) / 1000);
            const paused = Boolean(d.isPaused);
            setSpPosSec(pos);
            setSpDurSec(dur);
            setSpPlaying(!paused);

            // Reset cleanly when preview finishes so "Listen in Spotify app" never lingers
            if (dur > 1 && pos >= dur - 0.35 && currentSpotifyUriRef.current) {
              controller.loadUri(currentSpotifyUriRef.current);
              setSpPlaying(false);
              setSpPosSec(0);
            }
          });
        },
      );
    });

    return () => {
      cancelled = true;
    };
  }, [isSpotifyActive, activeStream?.uri]);

  // Cleanup hidden Spotify controller on unmount
  useEffect(() => {
    return () => {
      if (spotifyCtrlRef.current) {
        try {
          spotifyCtrlRef.current.destroy();
        } catch {
          // ignore
        }
        spotifyCtrlRef.current = null;
      }
    };
  }, []);

  // Sync direct audio element when playing a catalog/direct stream
  useEffect(() => {
    const audio = directAudioRef.current;
    if (!audio) return;
    if (!isDirectActive || !activeStream?.audioUrl) {
      audio.pause();
      return;
    }
    if (audio.src !== activeStream.audioUrl) {
      audio.src = activeStream.audioUrl;
      audio.currentTime = 0;
      void audio.play().catch(() => {});
    }
  }, [isDirectActive, activeStream?.audioUrl]);

  // Animated player spectrum visualizer
  const isAnythingPlaying = activeStream
    ? isSpotifyActive
      ? spPlaying
      : isDirectActive
        ? directPlaying
        : false
    : Boolean(activeDeck?.isPlaying);

  useEffect(() => {
    let raf = 0;
    let tickCount = 0;
    const renderBars = () => {
      raf = requestAnimationFrame(renderBars);
      tickCount++;
      if (tickCount % 3 !== 0) return;

      const m = getMetrics();
      const t = performance.now() * 0.004;
      const next: number[] = [];
      for (let i = 0; i < 18; i++) {
        const bin = Math.min(m.spectrum.length - 1, i * 5 + 1);
        const raw = m.spectrum[bin] / 255;
        const synth = isAnythingPlaying
          ? 0.28 + 0.55 * Math.abs(Math.sin(t + i * 0.55) * Math.cos(t * 0.7 - i * 0.3))
          : 0.1;
        next.push(Math.max(0.1, Math.max(raw, synth)));
      }
      setVizBars(next);
    };
    renderBars();
    return () => cancelAnimationFrame(raf);
  }, [getMetrics, isAnythingPlaying]);

  if (!activeDeck) return null;

  const currentKey = activeStream ? activeStream.id : activeDeck.id;
  const isFav = Boolean(favorites[currentKey]);

  const displayTime = activeStream
    ? isSpotifyActive
      ? spPosSec
      : isDirectActive
        ? directPosSec
        : 0
    : activeDeck.currentTime;

  const displayDuration = activeStream
    ? isSpotifyActive
      ? spDurSec
      : isDirectActive
        ? directDurSec
        : 30
    : activeDeck.duration;

  const progressPct =
    displayDuration > 0
      ? Math.min(100, (displayTime / displayDuration) * 100)
      : 0;

  const handleToggleMainPlay = () => {
    if (activeStream) {
      if (isSpotifyActive && spotifyCtrlRef.current) {
        if (spPlaying) {
          // Pause & reset URI so Spotify never shows "Listen in Spotify app" end-screen
          spotifyCtrlRef.current.pause();
          if (activeStream.uri) {
            spotifyCtrlRef.current.loadUri(activeStream.uri);
          }
          setSpPlaying(false);
          setSpPosSec(0);
        } else {
          spotifyCtrlRef.current.togglePlay();
          setSpPlaying(true);
        }
        return;
      }
      if (isDirectActive && directAudioRef.current) {
        if (directPlaying) {
          directAudioRef.current.pause();
          setDirectPlaying(false);
        } else {
          void directAudioRef.current
            .play()
            .then(() => setDirectPlaying(true))
            .catch(() => {});
        }
        return;
      }
      onCaptureStreamAudio(activeStream.title);
      return;
    }
    onPlayPause(activeDeck.id);
  };

  const handleScrub = (val: number) => {
    if (activeStream) {
      if (isSpotifyActive && spotifyCtrlRef.current) {
        spotifyCtrlRef.current.seek(val);
        setSpPosSec(val);
      } else if (isDirectActive && directAudioRef.current) {
        directAudioRef.current.currentTime = val;
        setDirectPosSec(val);
      }
      return;
    }
    onSeek(activeDeck.id, val);
  };

  const switchTrack = (dir: -1 | 1) => {
    if (activeStream && streams.length > 0) {
      const idx = streams.findIndex((s) => s.id === activeStream.id);
      const next = streams[(idx + dir + streams.length) % streams.length];
      if (next) {
        onSelectStream(next.id);
      }
      return;
    }
    onSelectStream(null);
    if (decks.length === 0) return;
    const nextIdx = (safeIdx + dir + decks.length) % decks.length;
    onSelectDeckIdx(nextIdx);
    const target = decks[nextIdx];
    if (target?.hasAudio && !target.isPlaying) {
      onPlayPause(target.id);
    }
  };

  const handleSearchInStream = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = streamSearch.trim();
    if (!q) {
      setFoundSongs([]);
      return;
    }
    setIsSearchingSongs(true);
    try {
      const results = await searchPublicCatalog(q);
      setFoundSongs(results);
      onNotify('Stream Search', `${results.length} songs found`);
    } catch {
      onNotify('Search Notice', 'Filtered queued stream songs');
    } finally {
      setIsSearchingSongs(false);
    }
  };

  const qLower = streamSearch.trim().toLowerCase();
  const filteredQueuedStreams = qLower
    ? streams.filter(
        (s) =>
          s.title.toLowerCase().includes(qLower) ||
          s.subtitle.toLowerCase().includes(qLower) ||
          s.provider.toLowerCase().includes(qLower),
      )
    : streams;

  return (
    <section
      id="player"
      style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
    >
      {/* Hidden offscreen audio & Spotify controller engines (keeps Frosted Player uniform & never black) */}
      <div
        ref={spotifyHostRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: -9999,
          top: 0,
          width: 300,
          height: 80,
          opacity: 0.01,
          pointerEvents: 'none',
        }}
      />
      <audio
        ref={directAudioRef}
        loop={spLoop}
        muted={spMuted}
        onPlay={() => setDirectPlaying(true)}
        onPause={() => setDirectPlaying(false)}
        onTimeUpdate={(e) => setDirectPosSec(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) =>
          setDirectDurSec(e.currentTarget.duration || 30)
        }
        onEnded={() => setDirectPlaying(false)}
        style={{ display: 'none' }}
      />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: 18,
          alignItems: 'stretch',
        }}
      >
        {/* Main Frosted Glass Vinyl Player Card — ALWAYS UNCHANGED FOR EVERY SONG */}
        <div
          className="amp-chassis"
          style={{
            padding: 22,
            borderRadius: 28,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 14,
            minHeight: 430,
          }}
        >
          {/* Top Deck Switcher */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {decks.map((d, idx) => (
                <button
                  key={d.id}
                  type="button"
                  className={`btn-ghost ${!activeStream && idx === safeIdx ? 'active' : ''}`}
                  style={{
                    padding: '4px 10px',
                    fontSize: 11,
                    borderRadius: 999,
                  }}
                  onClick={() => {
                    onSelectStream(null);
                    onSelectDeckIdx(idx);
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {activeStream && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{
                    padding: '4px 10px',
                    fontSize: 11,
                    borderRadius: 999,
                  }}
                  onClick={() => onCaptureStreamAudio(activeStream.title)}
                  title="Route browser tab audio into 3D Amp"
                >
                  <Headphones size={11} /> Route Audio
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '5px 10px', fontSize: 11, borderRadius: 999 }}
                onClick={anyDeckPlaying ? onPauseAll : onPlayAll}
              >
                {anyDeckPlaying ? 'Pause All' : 'Sync All'}
              </button>
            </div>
          </div>

          {/* Animated Frosted Glass Vinyl Disc + Concentric Pulse Rings */}
          <div
            style={{
              position: 'relative',
              display: 'grid',
              placeItems: 'center',
              padding: '10px 0 4px',
            }}
          >
            {/* Pulsing Rings when playing */}
            {isAnythingPlaying && (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    width: 196,
                    height: 196,
                    borderRadius: '50%',
                    border: '1px solid rgba(var(--accent-rgb), 0.55)',
                    animation: 'playerRingPulse 2.2s ease-out infinite',
                    pointerEvents: 'none',
                  }}
                />
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    width: 196,
                    height: 196,
                    borderRadius: '50%',
                    border: '1px solid rgba(var(--accent-rgb), 0.35)',
                    animation: 'playerRingPulse 2.2s ease-out 1.1s infinite',
                    pointerEvents: 'none',
                  }}
                />
              </>
            )}

            <div
              style={{
                animation: isAnythingPlaying
                  ? 'playerFloat 3.6s ease-in-out infinite'
                  : 'none',
              }}
            >
              <div
                style={{
                  width: 176,
                  height: 176,
                  borderRadius: '50%',
                  background:
                    'radial-gradient(circle at 68% 68%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.06) 45%, rgba(16,18,22,0.5) 100%)',
                  border: `1px solid rgba(var(--accent-rgb), ${isAnythingPlaying ? 0.55 : 0.28})`,
                  boxShadow: isAnythingPlaying
                    ? '0 0 36px rgba(var(--accent-rgb), 0.28), 0 18px 42px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.28)'
                    : '0 18px 42px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.28)',
                  display: 'grid',
                  placeItems: 'center',
                  animation: isAnythingPlaying
                    ? 'spin 6s linear infinite'
                    : 'none',
                  transition: 'box-shadow 0.3s ease, border-color 0.3s ease',
                }}
              >
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    background:
                      'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.28), rgba(20,22,28,0.68))',
                    border: '1px solid rgba(var(--accent-rgb), 0.45)',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--accent)',
                  }}
                >
                  {activeStream?.artworkUrl ? (
                    <img
                      src={activeStream.artworkUrl}
                      alt={activeStream.title}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        filter: 'grayscale(30%) contrast(1.08)',
                      }}
                    />
                  ) : (
                    <Music size={25} />
                  )}
                </div>
              </div>
            </div>

            {/* Animated 18-Bar Frosted Spectrum Wave */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                gap: 4,
                height: 26,
                marginTop: 12,
              }}
            >
              {vizBars.map((val, idx) => (
                <span
                  key={idx}
                  style={{
                    width: 3,
                    height: `${Math.round(val * 100)}%`,
                    minHeight: 3,
                    borderRadius: 999,
                    background: isAnythingPlaying
                      ? 'var(--accent)'
                      : 'rgba(255,255,255,0.28)',
                    boxShadow: isAnythingPlaying
                      ? '0 0 8px rgba(var(--accent-rgb), 0.5)'
                      : 'none',
                    transition: 'height 75ms ease',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Lower Frosted Control Tray */}
          <div
            className="amp-subpanel"
            style={{
              padding: '15px 17px',
              borderRadius: 22,
              display: 'flex',
              flexDirection: 'column',
              gap: 11,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <Disc3
                size={16}
                style={{
                  color: 'var(--accent)',
                  flexShrink: 0,
                  animation: isAnythingPlaying
                    ? 'spin 3s linear infinite'
                    : 'none',
                }}
              />
              <div style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 14.5,
                    color: '#ffffff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeStream ? activeStream.title : activeDeck.title}
                </div>
                <div style={{ fontSize: 11, color: '#9ca3b0' }}>
                  {activeStream
                    ? `${activeStream.provider.toUpperCase()} · ${activeStream.subtitle}`
                    : `${activeDeck.label} · ${activeDeck.sourceKind.toUpperCase()}`}
                </div>
              </div>
              <button
                type="button"
                aria-label="Favorite Track"
                className={`btn-ghost ${isFav ? 'active' : ''}`}
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: '50%',
                  flexShrink: 0,
                }}
                onClick={() =>
                  setFavorites((prev) => {
                    const next = { ...prev, [currentKey]: !prev[currentKey] };
                    saveFavorites(next);
                    return next;
                  })
                }
              >
                <Heart size={14} fill={isFav ? 'currentColor' : 'none'} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <input
                type="range"
                aria-label="Player Progress"
                className="amp-slider"
                min={0}
                max={Math.max(1, displayDuration)}
                step={0.1}
                value={displayTime}
                disabled={!displayDuration}
                onChange={(e) => handleScrub(Number(e.target.value))}
                style={{
                  background: `linear-gradient(90deg, var(--accent) ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%)`,
                }}
              />
              <div
                className="font-mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10.5,
                  color: '#aeb4c0',
                }}
              >
                <span>{formatClock(displayTime)}</span>
                <span>{formatClock(displayDuration)}</span>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <button
                type="button"
                aria-label="Toggle Loop"
                className={`btn-ghost ${
                  (activeStream ? spLoop : activeDeck.isLooping) ? 'active' : ''
                }`}
                style={{ width: 34, height: 34, padding: 0, borderRadius: '50%' }}
                onClick={() => {
                  if (activeStream) {
                    setSpLoop((v) => !v);
                  } else {
                    onUpdateDeck(activeDeck.id, {
                      isLooping: !activeDeck.isLooping,
                    });
                  }
                }}
              >
                <Repeat size={14} />
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  aria-label="Previous Track"
                  className="btn-ghost"
                  style={{
                    width: 36,
                    height: 36,
                    padding: 0,
                    borderRadius: '50%',
                  }}
                  onClick={() => switchTrack(-1)}
                >
                  <SkipBack size={16} />
                </button>

                <button
                  type="button"
                  aria-label={isAnythingPlaying ? 'Pause' : 'Play'}
                  className="btn-white"
                  disabled={!activeStream && !activeDeck.hasAudio}
                  style={{
                    width: 46,
                    height: 46,
                    padding: 0,
                    borderRadius: '50%',
                  }}
                  onClick={handleToggleMainPlay}
                >
                  {isAnythingPlaying ? <Pause size={18} /> : <Play size={18} />}
                </button>

                <button
                  type="button"
                  aria-label="Next Track"
                  className="btn-ghost"
                  style={{
                    width: 36,
                    height: 36,
                    padding: 0,
                    borderRadius: '50%',
                  }}
                  onClick={() => switchTrack(1)}
                >
                  <SkipForward size={16} />
                </button>
              </div>

              <button
                type="button"
                aria-label="Toggle Mute"
                className={`btn-ghost ${
                  (activeStream ? spMuted : activeDeck.muted) ? 'active' : ''
                }`}
                style={{ width: 34, height: 34, padding: 0, borderRadius: '50%' }}
                onClick={() => {
                  if (activeStream) {
                    setSpMuted((v) => !v);
                  } else {
                    onUpdateDeck(activeDeck.id, { muted: !activeDeck.muted });
                  }
                }}
              >
                {(activeStream ? spMuted : activeDeck.muted) ? (
                  <VolumeX size={14} />
                ) : (
                  <Volume2 size={14} />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Card: Decks & Added Streams Queue */}
        <div
          className="amp-chassis"
          style={{
            padding: 18,
            borderRadius: 26,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              className="amp-subpanel"
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                display: 'grid',
                placeItems: 'center',
                color: 'var(--accent)',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              {activeStream?.artworkUrl ? (
                <img
                  src={activeStream.artworkUrl}
                  alt={activeStream.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Music size={26} />
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                className="font-mono"
                style={{ fontSize: 10.5, color: 'var(--accent)' }}
              >
                DECKS &amp; ADDED STREAMS
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 15,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  marginTop: 2,
                }}
              >
                {activeStream ? activeStream.title : activeDeck.title}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {decks.map((d, idx) => (
              <div
                key={d.id}
                className="amp-subpanel"
                onClick={() => {
                  onSelectStream(null);
                  onSelectDeckIdx(idx);
                }}
                style={{
                  padding: '9px 12px',
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  cursor: 'pointer',
                  borderColor:
                    !activeStream && idx === safeIdx
                      ? 'rgba(var(--accent-rgb), 0.55)'
                      : undefined,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {d.label} · {d.title}
                  </div>
                  <div className="font-mono" style={{ fontSize: 10.5, color: '#8f96a3' }}>
                    {d.isPlaying ? 'PLAYING' : d.hasAudio ? 'READY' : 'EMPTY'} ·{' '}
                    {Math.round(d.gain * 100)}%
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-ghost"
                  disabled={!d.hasAudio}
                  style={{
                    width: 32,
                    height: 32,
                    padding: 0,
                    borderRadius: '50%',
                    flexShrink: 0,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectStream(null);
                    onPlayPause(d.id);
                  }}
                >
                  {d.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                </button>
              </div>
            ))}
          </div>

          {streams.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div
                className="font-mono"
                style={{
                  fontSize: 10.5,
                  color: '#aeb4c0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 2,
                }}
              >
                <Radio size={11} /> ADDED STREAMS ({streams.length})
              </div>

              {streams.map((slot) => {
                const isSelected = activeStream?.id === slot.id;
                return (
                  <div
                    key={slot.id}
                    className="amp-subpanel"
                    onClick={() => {
                  if (slot.audioUrl) {
                    onSelectStream(null);
                    onSendStreamToDeck(slot, activeDeck.id);
                  } else {
                    onSelectStream(slot.id);
                  }
                }}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      cursor: 'pointer',
                      borderColor: isSelected
                        ? 'rgba(var(--accent-rgb), 0.65)'
                        : undefined,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {slot.title}
                      </div>
                      <div className="font-mono" style={{ fontSize: 10.5, color: '#8f96a3' }}>
                        {slot.provider.toUpperCase()} · {slot.subtitle}
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`btn-ghost ${isSelected ? 'active' : ''}`}
                      style={{
                        width: 32,
                        height: 32,
                        padding: 0,
                        borderRadius: '50%',
                        flexShrink: 0,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (slot.audioUrl) {
                          onSelectStream(null);
                          onSendStreamToDeck(slot, activeDeck.id);
                        } else {
                          onSelectStream(slot.id);
                        }
                      }}
                      title="Play in Player"
                    >
                      <Play size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Small Stream Songs & Search Section */}
      <div
        className="amp-chassis"
        style={{ padding: 18, borderRadius: 24 }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={15} style={{ color: 'var(--accent)' }} />
            <span
              className="font-display"
              style={{ fontSize: 14.5, fontWeight: 700, letterSpacing: '0.03em' }}
            >
              STREAM SONGS
            </span>
          </div>

          <form
            onSubmit={handleSearchInStream}
            style={{
              display: 'flex',
              gap: 7,
              flex: '1 1 280px',
              maxWidth: 440,
            }}
          >
            <input
              type="text"
              className="mono-input"
              placeholder="Search songs in stream or find track…"
              value={streamSearch}
              onChange={(e) => setStreamSearch(e.target.value)}
            />
            <button
              type="submit"
              className="btn-white"
              disabled={isSearchingSongs}
              style={{ whiteSpace: 'nowrap', padding: '7px 13px' }}
            >
              <Search size={13} /> {isSearchingSongs ? 'Searching…' : 'Search'}
            </button>
          </form>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
            gap: 8,
            maxHeight: 220,
            overflowY: 'auto',
          }}
        >
          {filteredQueuedStreams.map((slot) => (
            <div
              key={slot.id}
              className="amp-subpanel"
              style={{
                padding: '8px 10px',
                borderRadius: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                borderColor:
                  activeStream?.id === slot.id
                    ? 'rgba(var(--accent-rgb), 0.65)'
                    : undefined,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {slot.title}
                </div>
                <div className="font-mono" style={{ fontSize: 10, color: '#8f96a3' }}>
                  {slot.provider.toUpperCase()} ·{' '}
                  {slot.isFullLength && slot.durationSec
                    ? `FULL ${formatClock(slot.durationSec)}`
                    : slot.subtitle}
                </div>
              </div>
              <button
                type="button"
                className={`btn-ghost ${activeStream?.id === slot.id ? 'active' : ''}`}
                style={{ padding: '4px 8px', fontSize: 10.5, flexShrink: 0 }}
                onClick={() => {
                  if (slot.audioUrl) {
                    onSelectStream(null);
                    onSendStreamToDeck(slot, activeDeck.id);
                  } else {
                    onSelectStream(slot.id);
                  }
                }}
              >
                <Play size={10} /> Play
              </button>
            </div>
          ))}

          {foundSongs.map((item) => (
            <div
              key={item.id}
              className="amp-subpanel"
              style={{
                padding: '8px 10px',
                borderRadius: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                }}
              >
                {item.artworkUrl && (
                  <img
                    src={item.artworkUrl}
                    alt={item.title}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 7,
                      objectFit: 'cover',
                    }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.title}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: item.isFullLength ? 'var(--accent)' : '#8f96a3',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.isFullLength && item.durationSec
                      ? `FULL ${formatClock(item.durationSec)} · ${item.subtitle}`
                      : item.subtitle}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn-white"
                  style={{ padding: '4px 8px', fontSize: 10.5 }}
                  onClick={() => {
                    onAddStream(item);
                    if (item.audioUrl) {
                      onSendStreamToDeck(item, activeDeck.id);
                    } else {
                      onSelectStream(item.id);
                    }
                  }}
                >
                  <Play size={10} />
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '4px 7px', fontSize: 10 }}
                  onClick={() => {
                    onAddStream(item);
                    onSendStreamToDeck(item, activeDeck.id);
                  }}
                  title={`Load into ${activeDeck.label}`}
                >
                  {activeDeck.label.replace('DECK ', 'D')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
