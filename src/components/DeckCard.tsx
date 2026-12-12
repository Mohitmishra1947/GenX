import { useRef, useState } from 'react';
import {
  Disc3,
  FolderOpen,
  Headphones,
  Link2,
  Pause,
  Play,
  Repeat,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DEMO_STEMS } from '../audio/demoStems';
import type { CrossfadeBus, DeckState, StreamSlot } from '../types/amp';

interface DeckCardProps {
  deck: DeckState;
  streams: StreamSlot[];
  attachedStream: StreamSlot | null;
  canRemove: boolean;
  onLoadFile: (deckId: string, file: File) => void;
  onLoadStem: (deckId: string, stemId: string) => void;
  onLoadStream: (deckId: string, stream: StreamSlot) => void;
  onClearAttachedStream: (deckId: string) => void;
  onLoadUrl: (deckId: string, url: string) => void;
  onCaptureAudio: (deckId: string) => void;
  onPlayPause: (deckId: string) => void;
  onSeek: (deckId: string, timeSec: number) => void;
  onUpdate: (
    deckId: string,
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
  ) => void;
  onRemove: (deckId: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface DeckSliderProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}

function DeckSlider({
  label,
  valueText,
  value,
  min,
  max,
  step,
  onChange,
}: DeckSliderProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 10.5,
        }}
      >
        <span style={{ color: '#9ca2ae', fontWeight: 600, letterSpacing: '0.06em' }}>
          {label}
        </span>
        <span className="font-mono" style={{ color: '#ffffff', fontWeight: 600 }}>
          {valueText}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        className="amp-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function DeckCard({
  deck,
  streams,
  attachedStream,
  canRemove,
  onLoadFile,
  onLoadStem,
  onLoadStream,
  onClearAttachedStream,
  onLoadUrl,
  onCaptureAudio,
  onPlayPause,
  onSeek,
  onUpdate,
  onRemove,
}: DeckCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlValue, setUrlValue] = useState('');

  const progress =
    deck.duration > 0 ? Math.min(1, deck.currentTime / deck.duration) : 0;

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onLoadFile(deck.id, file);
    }
  };

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      !deck.duration ||
      deck.sourceKind === 'capture' ||
      deck.sourceKind === 'mic'
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(deck.id, ratio * deck.duration);
  };

  return (
    <div
      className="amp-chassis"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      style={{
        padding: 16,
        borderColor: isDragging
          ? '#ffffff'
          : deck.isPlaying
            ? 'rgba(255,255,255,0.28)'
            : undefined,
        transition: 'border-color 0.2s ease, transform 0.2s ease',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onLoadFile(deck.id, file);
          e.target.value = '';
        }}
      />

      {/* Deck Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 11,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: deck.isPlaying
                ? 'linear-gradient(145deg, #ffffff, #b8bec9)'
                : 'linear-gradient(145deg, #2b2e37, #15171c)',
              color: deck.isPlaying ? '#090a0c' : '#d2d6de',
              display: 'grid',
              placeItems: 'center',
              border: '1px solid rgba(255,255,255,0.2)',
              flexShrink: 0,
            }}
          >
            <Disc3
              size={18}
              style={{
                animation: deck.isPlaying ? 'spin 3.2s linear infinite' : 'none',
              }}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                className="font-mono"
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  padding: '2px 7px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.09)',
                  color: '#f4f4f6',
                }}
              >
                {deck.label}
              </span>
              <span
                className="font-mono"
                style={{ fontSize: 10, color: '#8f96a3', textTransform: 'uppercase' }}
              >
                {deck.sourceKind === 'capture'
                  ? 'CAPTURE'
                  : deck.sourceKind === 'mic'
                    ? 'MIC'
                    : deck.hasAudio
                      ? deck.sourceKind.toUpperCase()
                      : 'EMPTY'}
              </span>
            </div>
            <div
              style={{
                fontWeight: 700,
                fontSize: 14,
                color: '#fafafa',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: 2,
              }}
              title={deck.title}
            >
              {deck.title}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {(['A', 'THRU', 'B'] as CrossfadeBus[]).map((bus) => (
            <button
              key={bus}
              type="button"
              className={`btn-ghost ${deck.bus === bus ? 'active' : ''}`}
              style={{ padding: '4px 7px', fontSize: 10.5 }}
              onClick={() => onUpdate(deck.id, { bus })}
              title={`Crossfader ${bus}`}
            >
              {bus}
            </button>
          ))}
          <button
            type="button"
            className={`btn-ghost ${deck.muted ? 'active' : ''}`}
            style={{ padding: '4px 7px' }}
            onClick={() => onUpdate(deck.id, { muted: !deck.muted })}
            title="Mute"
          >
            {deck.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
          </button>
          <button
            type="button"
            className={`btn-ghost ${deck.solo ? 'active' : ''}`}
            style={{ padding: '4px 7px', fontSize: 10.5 }}
            onClick={() => onUpdate(deck.id, { solo: !deck.solo })}
            title="Solo"
          >
            S
          </button>
          {canRemove && (
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '4px 7px' }}
              onClick={() => onRemove(deck.id)}
              title="Remove Deck"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Source Loader Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          marginBottom: 11,
          alignItems: 'center',
        }}
      >
        <button
          type="button"
          className="btn-chrome"
          style={{ padding: '6px 10px', fontSize: 11.5 }}
          onClick={() => fileInputRef.current?.click()}
        >
          <FolderOpen size={12} /> Local File
        </button>

        <button
          type="button"
          className="btn-chrome"
          style={{ padding: '6px 10px', fontSize: 11.5 }}
          onClick={() => onCaptureAudio(deck.id)}
        >
          <Headphones size={12} /> Tab Audio
        </button>

        <select
          aria-label={`Load studio stem into ${deck.label}`}
          className="mono-input"
          style={{
            width: 'auto',
            padding: '5px 9px',
            fontSize: 11.5,
            cursor: 'pointer',
          }}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              onLoadStem(deck.id, e.target.value);
              e.target.value = '';
            }
          }}
        >
          <option value="" disabled>
            + Studio Stem…
          </option>
          {DEMO_STEMS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>

        <select
          aria-label={`Load added stream into ${deck.label}`}
          className="mono-input"
          style={{
            width: 'auto',
            padding: '5px 9px',
            fontSize: 11.5,
            cursor: 'pointer',
          }}
          defaultValue=""
          onChange={(e) => {
            const found = streams.find((s) => s.id === e.target.value);
            if (found) {
              onLoadStream(deck.id, found);
              e.target.value = '';
            }
          }}
        >
          <option value="" disabled>
            + Added Stream…
          </option>
          {streams.map((s) => (
            <option key={s.id} value={s.id}>
              {s.provider.toUpperCase()}: {s.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn-ghost"
          style={{ padding: '6px 9px', fontSize: 11.5 }}
          onClick={() => setShowUrlInput((v) => !v)}
        >
          <Link2 size={12} /> URL
        </button>
      </div>

      {attachedStream && (
        <div
          className="amp-subpanel"
          style={{ padding: 10, marginBottom: 12, borderRadius: 12 }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span
              className="font-mono"
              style={{ fontSize: 10.5, color: 'var(--accent)', fontWeight: 700 }}
            >
              ATTACHED {attachedStream.provider.toUpperCase()} STREAM ·{' '}
              {attachedStream.title}
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                type="button"
                className="btn-chrome"
                style={{ padding: '3px 8px', fontSize: 10.5 }}
                onClick={() => onCaptureAudio(deck.id)}
                title="Route browser tab audio into this deck's EQ & Amp"
              >
                <Headphones size={11} /> Route Audio
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '3px 7px', fontSize: 10.5 }}
                onClick={() => onClearAttachedStream(deck.id)}
              >
                ×
              </button>
            </div>
          </div>
          {attachedStream.embedUrl && (
            <iframe
              title={`${deck.label}-${attachedStream.title}`}
              src={attachedStream.embedUrl}
              width="100%"
              height={152}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              style={{
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 10,
                background: '#0b0c0e',
                filter: 'grayscale(88%) contrast(1.06)',
              }}
            />
          )}
        </div>
      )}

      {showUrlInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (urlValue.trim()) {
              onLoadUrl(deck.id, urlValue.trim());
              setShowUrlInput(false);
              setUrlValue('');
            }
          }}
          style={{ display: 'flex', gap: 6, marginBottom: 10 }}
        >
          <input
            type="url"
            className="mono-input"
            placeholder="Direct audio URL (.mp3 / .wav / .ogg)…"
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
          />
          <button type="submit" className="btn-white" style={{ whiteSpace: 'nowrap' }}>
            Load
          </button>
        </form>
      )}

      {/* Waveform Display + Transport */}
      <div
        className="amp-subpanel"
        onClick={handleWaveformClick}
        style={{
          padding: '10px 12px',
          marginBottom: 12,
          cursor: deck.duration > 0 ? 'pointer' : 'default',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            height: 40,
          }}
        >
          {deck.peaks.map((pk, idx) => {
            const barPos = idx / deck.peaks.length;
            const passed = deck.hasAudio && barPos <= progress;
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: `${Math.max(10, Math.round(pk * 100))}%`,
                  borderRadius: 2,
                  background: !deck.hasAudio
                    ? 'rgba(255,255,255,0.08)'
                    : passed
                      ? 'var(--accent)'
                      : 'rgba(175,182,196,0.34)',
                  transition: 'background 90ms linear',
                }}
              />
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <button
              type="button"
              className="btn-white"
              disabled={!deck.hasAudio}
              onClick={(e) => {
                e.stopPropagation();
                onPlayPause(deck.id);
              }}
              style={{ padding: '5px 11px' }}
            >
              {deck.isPlaying ? <Pause size={13} /> : <Play size={13} />}
              {deck.isPlaying ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              className={`btn-ghost ${deck.isLooping ? 'active' : ''}`}
              style={{ padding: '5px 8px' }}
              onClick={(e) => {
                e.stopPropagation();
                onUpdate(deck.id, { isLooping: !deck.isLooping });
              }}
              title="Loop"
            >
              <Repeat size={12} />
            </button>
          </div>

          <span className="font-mono" style={{ fontSize: 11, color: '#c4c9d4' }}>
            {deck.sourceKind === 'capture' || deck.sourceKind === 'mic'
              ? 'LIVE'
              : `${formatTime(deck.currentTime)} / ${formatTime(deck.duration)}`}
          </span>
        </div>
      </div>

      {/* Sliding Bar Controls (replaces circular knobs) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '10px 14px',
        }}
      >
        <DeckSlider
          label="LEVEL"
          valueText={`${Math.round(deck.gain * 100)}%`}
          value={deck.gain * 100}
          min={0}
          max={160}
          step={1}
          onChange={(v) => onUpdate(deck.id, { gain: v / 100 })}
        />
        <DeckSlider
          label="SPEED"
          valueText={`${deck.rate.toFixed(2)}x`}
          value={deck.rate}
          min={0.5}
          max={1.5}
          step={0.01}
          onChange={(v) => onUpdate(deck.id, { rate: v })}
        />
        <DeckSlider
          label="LOW"
          valueText={`${deck.eq.low > 0 ? '+' : ''}${deck.eq.low.toFixed(1)} dB`}
          value={deck.eq.low}
          min={-12}
          max={12}
          step={0.5}
          onChange={(v) => onUpdate(deck.id, { eq: { ...deck.eq, low: v } })}
        />
        <DeckSlider
          label="MID"
          valueText={`${deck.eq.mid > 0 ? '+' : ''}${deck.eq.mid.toFixed(1)} dB`}
          value={deck.eq.mid}
          min={-12}
          max={12}
          step={0.5}
          onChange={(v) => onUpdate(deck.id, { eq: { ...deck.eq, mid: v } })}
        />
        <DeckSlider
          label="HIGH"
          valueText={`${deck.eq.high > 0 ? '+' : ''}${deck.eq.high.toFixed(1)} dB`}
          value={deck.eq.high}
          min={-12}
          max={12}
          step={0.5}
          onChange={(v) => onUpdate(deck.id, { eq: { ...deck.eq, high: v } })}
        />
        <DeckSlider
          label="PAN"
          valueText={
            deck.pan === 0
              ? 'C'
              : deck.pan < 0
                ? `L${Math.round(Math.abs(deck.pan) * 100)}`
                : `R${Math.round(deck.pan * 100)}`
          }
          value={deck.pan * 100}
          min={-100}
          max={100}
          step={2}
          onChange={(v) => onUpdate(deck.id, { pan: v / 100 })}
        />
        <div style={{ gridColumn: '1 / -1' }}>
          <DeckSlider
            label="MERGE OFFSET"
            valueText={`${deck.offsetSec.toFixed(1)}s`}
            value={deck.offsetSec}
            min={0}
            max={30}
            step={0.25}
            onChange={(v) => onUpdate(deck.id, { offsetSec: v })}
          />
        </div>
      </div>
    </div>
  );
}
