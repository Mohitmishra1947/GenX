import { useEffect, useState } from 'react';
import {
  Disc3,
  Palette,
  Pause,
  Play,
  Power,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { NEON_THEMES } from '../themes/neon';
import type {
  AudioMetrics,
  DeckState,
  IslandNotice,
  MasterAmpSettings,
  NeonThemeId,
  ShaderTextureMode,
} from '../types/amp';

export type WorkspaceViewMode =
  | 'player'
  | 'decks'
  | 'amp'
  | 'sources'
  | 'all'
  | 'zen'
  | 'manual';

interface DynamicIslandProps {
  power: boolean;
  decks: DeckState[];
  master: MasterAmpSettings;
  shaderMode: ShaderTextureMode;
  neonTheme: NeonThemeId;
  notice: IslandNotice | null;
  getMetrics: () => AudioMetrics;
  onTogglePower: () => void;
  onPlayAll: () => void;
  onPauseAll: () => void;
  onCycleTrack: (dir: -1 | 1) => void;
  onPlayDeck: (deckId: string) => void;
  onMasterVolume: (val: number) => void;
  onTubeDrive: (val: number) => void;
  onPreampGain: (val: number) => void;
  onShaderChange: (mode: ShaderTextureMode) => void;
  onNeonThemeChange: (theme: NeonThemeId) => void;
}

const SHADER_OPTIONS: Array<{ id: ShaderTextureMode; label: string }> = [
  { id: 'cathedral', label: 'Stone Vault' },
  { id: 'relic', label: 'Cavern Relic' },
  { id: 'amprig', label: '3D Amp Rig' },
  { id: 'ferrofluid', label: 'Ferrofluid' },
  { id: 'monolith', label: 'Terrain' },
  { id: 'rings', label: 'Chrome Rings' },
  { id: 'lattice', label: 'Lattice' },
];

export function DynamicIsland({
  power,
  decks,
  master,
  shaderMode,
  neonTheme,
  notice,
  getMetrics,
  onTogglePower,
  onPlayAll,
  onPauseAll,
  onCycleTrack,
  onPlayDeck,
  onMasterVolume,
  onTubeDrive,
  onPreampGain,
  onShaderChange,
  onNeonThemeChange,
}: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [bars, setBars] = useState<number[]>(new Array(14).fill(0.12));
  const [dbText, setDbText] = useState('-∞ dB');

  const activeDecks = decks.filter((d) => d.hasAudio);
  const playingDecks = decks.filter((d) => d.isPlaying);
  const playingCount = playingDecks.length;
  const activeNeon = NEON_THEMES[neonTheme];

  const playingSummary =
    playingCount === 1
      ? playingDecks[0].title
      : playingCount > 1
        ? `${playingDecks[0].title} + ${playingCount - 1} more`
        : activeDecks[0]?.title || '';

  useEffect(() => {
    let raf = 0;
    let frame = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      frame++;
      if (frame % 2 !== 0) return;

      const m = getMetrics();
      const nextBars: number[] = [];
      for (let i = 0; i < 14; i++) {
        const bin = Math.min(m.spectrum.length - 1, i * 6 + 1);
        const val = power ? m.spectrum[bin] / 255 : 0;
        nextBars.push(Math.max(0.08, val));
      }
      setBars(nextBars);

      if (!power || m.rms < 0.0005) {
        setDbText('-∞ dB');
      } else {
        const db = Math.max(-60, 20 * Math.log10(m.rms));
        setDbText(`${db.toFixed(1)} dB`);
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [getMetrics, power]);

  const islandWidth = expanded
    ? 'min(660px, calc(100vw - 24px))'
    : 'min(500px, calc(100vw - 24px))';

  return (
    <div
      style={{
        position: 'fixed',
        top: 14,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 60,
        width: islandWidth,
        transition: 'width 0.36s var(--island-ease)',
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label="Toggle Dynamic Island"
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        style={{
          background:
            'linear-gradient(180deg, rgba(16,17,21,0.92) 0%, rgba(5,6,8,0.95) 100%)',
          border: `1px solid rgba(${activeNeon.rgb}, 0.32)`,
          borderRadius: expanded ? 24 : 999,
          boxShadow: `0 22px 55px rgba(0,0,0,0.82), 0 0 22px rgba(${activeNeon.rgb}, 0.14), inset 0 1px 0 rgba(255,255,255,0.24)`,
          backdropFilter: 'blur(24px)',
          padding: expanded ? '13px 18px 16px' : '8px 14px',
          transition:
            'border-radius 0.36s var(--island-ease), padding 0.28s var(--island-ease), border-color 0.2s ease, box-shadow 0.2s ease',
          overflow: 'hidden',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {/* Top Compact Row with Built-In Song Transport */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              minWidth: 0,
              flex: 1,
            }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePower();
              }}
              title={power ? 'Standby Amp' : 'Power On Amp'}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: `1px solid rgba(${activeNeon.rgb}, 0.45)`,
                background: power
                  ? `radial-gradient(circle at 30% 30%, #ffffff, ${activeNeon.hex})`
                  : '#1a1c21',
                color: power ? '#08090b' : '#717784',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                flexShrink: 0,
                boxShadow: power
                  ? `0 0 16px rgba(${activeNeon.rgb}, 0.6)`
                  : 'none',
              }}
            >
              <Power size={13} strokeWidth={2.6} />
            </button>

            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: '#fafafa',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <span className="font-display">GENX</span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: `rgba(${activeNeon.rgb}, 0.16)`,
                    color: activeNeon.hex,
                  }}
                >
                  {playingCount > 0
                    ? `${playingCount} LIVE`
                    : `${activeDecks.length} READY`}
                </span>
              </div>

              {(playingSummary || (notice && !expanded)) && (
                <div
                  style={{
                    fontSize: 10.5,
                    color: playingCount > 0 ? activeNeon.hex : '#b4bac6',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 165,
                    fontWeight: playingCount > 0 ? 600 : 400,
                  }}
                >
                  {playingCount > 0
                    ? `▶ ${playingSummary}`
                    : notice?.title || playingSummary}
                </div>
              )}
            </div>
          </div>

          {/* Spectrum Bars */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 2.5,
              height: 20,
              padding: '0 2px',
              flexShrink: 0,
            }}
          >
            {bars.map((val, idx) => (
              <span
                key={idx}
                style={{
                  width: 2.5,
                  height: `${Math.round(val * 100)}%`,
                  minHeight: 3,
                  borderRadius: 999,
                  background:
                    val > 0.68
                      ? activeNeon.hex
                      : val > 0.34
                        ? `rgba(${activeNeon.rgb}, 0.62)`
                        : '#525866',
                  transition: 'height 65ms linear',
                }}
              />
            ))}
          </div>

          {/* Song Playing Controls inside Dynamic Island */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              aria-label="Island Previous Song"
              className="btn-ghost"
              style={{ width: 26, height: 26, padding: 0, borderRadius: '50%' }}
              onClick={(e) => {
                e.stopPropagation();
                onCycleTrack(-1);
              }}
            >
              <SkipBack size={11} />
            </button>

            <button
              type="button"
              aria-label={playingCount > 0 ? 'Island Pause' : 'Island Play'}
              className="btn-white"
              style={{ width: 28, height: 28, padding: 0, borderRadius: '50%' }}
              onClick={(e) => {
                e.stopPropagation();
                if (playingCount > 0) onPauseAll();
                else onPlayAll();
              }}
            >
              {playingCount > 0 ? <Pause size={12} /> : <Play size={12} />}
            </button>

            <button
              type="button"
              aria-label="Island Next Song"
              className="btn-ghost"
              style={{ width: 26, height: 26, padding: 0, borderRadius: '50%' }}
              onClick={(e) => {
                e.stopPropagation();
                onCycleTrack(1);
              }}
            >
              <SkipForward size={11} />
            </button>

            <span
              className="font-mono"
              style={{
                fontSize: 10.5,
                color: '#cfd4de',
                minWidth: 42,
                textAlign: 'right',
              }}
            >
              {dbText}
            </span>
          </div>
        </div>

        {/* Expanded Dynamic Island Drawer */}
        {expanded && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid rgba(255,255,255,0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              cursor: 'default',
            }}
          >
            {/* Song Selector & Now Playing Pills */}
            {activeDecks.length > 0 && (
              <div
                style={{
                  padding: '8px 11px',
                  borderRadius: 12,
                  background: `rgba(${activeNeon.rgb}, 0.08)`,
                  border: `1px solid rgba(${activeNeon.rgb}, 0.25)`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div
                  className="font-mono"
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: activeNeon.hex,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Disc3
                    size={11}
                    style={{
                      animation:
                        playingCount > 0 ? 'spin 3s linear infinite' : 'none',
                    }}
                  />
                  {playingCount > 0
                    ? `NOW PLAYING (${playingCount})`
                    : 'CLICK A SONG TO PLAY'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {activeDecks.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`btn-ghost ${d.isPlaying ? 'active' : ''}`}
                      style={{
                        fontSize: 11,
                        padding: '4px 9px',
                        borderRadius: 8,
                      }}
                      onClick={() => onPlayDeck(d.id)}
                    >
                      {d.isPlaying ? <Pause size={10} /> : <Play size={10} />}
                      {d.label}: {d.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {notice && (
              <div
                style={{
                  padding: '6px 10px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 11.5, fontWeight: 600, color: '#fff' }}>
                  {notice.title}
                </span>
                <span style={{ fontSize: 11, color: '#9aa0ac' }}>
                  {notice.detail}
                </span>
              </div>
            )}

            {/* Quick Amplification Sliders */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    color: '#a3a9b5',
                    marginBottom: 4,
                  }}
                >
                  <span>PREAMP</span>
                  <span className="font-mono" style={{ color: '#fff' }}>
                    {master.preampGain.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Island Preamp"
                  className="amp-slider"
                  min={0.2}
                  max={2.4}
                  step={0.05}
                  value={master.preampGain}
                  onChange={(e) => onPreampGain(Number(e.target.value))}
                />
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    color: '#a3a9b5',
                    marginBottom: 4,
                  }}
                >
                  <span>TUBE DRIVE</span>
                  <span className="font-mono" style={{ color: '#fff' }}>
                    {Math.round(master.tubeDrive)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Island Tube Drive"
                  className="amp-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={master.tubeDrive}
                  onChange={(e) => onTubeDrive(Number(e.target.value))}
                />
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    color: '#a3a9b5',
                    marginBottom: 4,
                  }}
                >
                  <span>MASTER GAIN</span>
                  <span className="font-mono" style={{ color: '#fff' }}>
                    {Math.round(master.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Island Master Gain"
                  className="amp-slider"
                  min={0}
                  max={1.6}
                  step={0.02}
                  value={master.masterVolume}
                  onChange={(e) => onMasterVolume(Number(e.target.value))}
                />
              </div>
            </div>

            {/* 3D Animation Models inside Dynamic Island */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span
                className="font-mono"
                style={{
                  fontSize: 10,
                  color: '#9ca3b0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginRight: 2,
                }}
              >
                <Sparkles size={11} /> 3D MODEL:
              </span>
              {SHADER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn-ghost ${shaderMode === opt.id ? 'active' : ''}`}
                  style={{ padding: '4px 9px', fontSize: 11 }}
                  onClick={() => onShaderChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Neon Color Theme Selector inside Dynamic Island */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span
                className="font-mono"
                style={{
                  fontSize: 10,
                  color: '#9ca3b0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginRight: 2,
                }}
              >
                <Palette size={11} /> NEON:
              </span>
              {(Object.keys(NEON_THEMES) as NeonThemeId[]).map((id) => {
                const t = NEON_THEMES[id];
                const isSelected = neonTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`btn-ghost ${isSelected ? 'active' : ''}`}
                    style={{
                      padding: '4px 9px',
                      fontSize: 11,
                      gap: 5,
                    }}
                    onClick={() => onNeonThemeChange(id)}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: t.hex,
                        boxShadow: `0 0 8px ${t.hex}`,
                        border: '1px solid rgba(0,0,0,0.45)',
                      }}
                    />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
