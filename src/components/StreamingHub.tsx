import { useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Headphones,
  Layers,
  Mic,
  Music,
  Play,
  Plus,
  Radio,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  parseStreamUrlToSlot,
  searchPublicCatalog,
} from '../services/streaming';
import type { DeckState, LocalTrackFile, StreamSlot } from '../types/amp';

interface StreamingHubProps {
  decks: DeckState[];
  streams: StreamSlot[];
  onAddStream: (slot: StreamSlot) => void;
  onRemoveStream: (streamId: string) => void;
  onPlayStreamInPlayer: (slot: StreamSlot) => void;
  onSendStreamToDeck: (slot: StreamSlot, deckId: string) => void;
  onLoadLocalFiles: (files: File[], targetDeckId?: string) => void;
  onCaptureIntoDeck: (label: string, targetDeckId?: string) => void;
  onConnectMic: (targetDeckId?: string) => void;
  onNotify: (title: string, detail: string) => void;
}

const AUDIO_EXT_RE = /\.(mp3|wav|flac|ogg|m4a|aac|opus|webm)$/i;

function formatDurationTag(sec?: number, isFull?: boolean): string {
  if (!sec || !Number.isFinite(sec)) return isFull ? 'FULL' : '30s';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${isFull ? 'FULL' : 'PREVIEW'} ${m}:${s.toString().padStart(2, '0')}`;
}

export function StreamingHub({
  decks,
  streams,
  onAddStream,
  onRemoveStream,
  onPlayStreamInPlayer,
  onSendStreamToDeck,
  onLoadLocalFiles,
  onCaptureIntoDeck,
  onConnectMic,
  onNotify,
}: StreamingHubProps) {
  const [streamUrlInput, setStreamUrlInput] = useState('');
  const [findQuery, setFindQuery] = useState('');
  const [catalogResults, setCatalogResults] = useState<StreamSlot[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [localLibrary, setLocalLibrary] = useState<LocalTrackFile[]>([]);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const backupImportRef = useRef<HTMLInputElement | null>(null);

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(streams, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `genx-streams-backup-${Date.now()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify('Backup Exported', `${streams.length} streams saved to JSON`);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StreamSlot[];
      if (!Array.isArray(parsed)) {
        throw new Error('Invalid backup file');
      }
      let added = 0;
      parsed.forEach((slot) => {
        if (slot && slot.id && slot.title) {
          onAddStream(slot);
          added++;
        }
      });
      onNotify('Backup Restored', `Restored ${added} streams`);
    } catch {
      setUrlError('Invalid stream backup JSON file.');
    }
  };

  const handleAddStreamUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseStreamUrlToSlot(streamUrlInput);
    if (!parsed) {
      setUrlError(
        'Paste a Spotify, Apple Music, SoundCloud, JioSaavn, or direct audio URL.',
      );
      return;
    }
    setUrlError(null);
    onAddStream(parsed);
    setStreamUrlInput('');
    onNotify(`${parsed.provider.toUpperCase()} Stream Added`, parsed.title);
  };

  const handleFindSongs = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = findQuery.trim();
    if (!q) {
      setCatalogResults([]);
      return;
    }
    setIsSearching(true);
    setUrlError(null);
    try {
      const results = await searchPublicCatalog(q);
      setCatalogResults(results);
      onNotify('Song Search', `Found ${results.length} streams for "${q}"`);
    } catch (err: unknown) {
      setUrlError(
        err instanceof Error ? err.message : 'Could not search catalog',
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleFolderSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []).filter(
      (f) => f.type.startsWith('audio/') || AUDIO_EXT_RE.test(f.name),
    );
    e.target.value = '';
    if (fileList.length === 0) {
      onNotify('No Audio Found', 'Select a folder with MP3/WAV/FLAC files');
      return;
    }
    const items: LocalTrackFile[] = fileList.slice(0, 120).map((file, idx) => {
      const rel = (file as File & { webkitRelativePath?: string })
        .webkitRelativePath;
      const folder = rel ? rel.split('/').slice(0, -1).join('/') : 'Local';
      return {
        id: `${file.name}-${file.size}-${idx}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        folder: folder || 'Local',
        sizeMb: (file.size / (1024 * 1024)).toFixed(1),
        file,
      };
    });
    setLocalLibrary(items);
    onNotify('Local Folder Loaded', `${items.length} tracks indexed`);
  };

  const qLower = findQuery.trim().toLowerCase();
  const filteredStreams = qLower
    ? streams.filter(
        (s) =>
          s.title.toLowerCase().includes(qLower) ||
          s.subtitle.toLowerCase().includes(qLower) ||
          s.provider.toLowerCase().includes(qLower),
      )
    : streams;

  const filteredLocal = qLower
    ? localLibrary.filter((item) => item.name.toLowerCase().includes(qLower))
    : localLibrary;

  return (
    <section id="streaming" className="amp-chassis" style={{ padding: 20 }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 16,
          paddingBottom: 12,
          borderBottom: '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
          <Radio size={17} />
          <h2
            className="font-display dynamic-title"
            style={{
              margin: 0,
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: '0.03em',
            }}
          >
            ADD STREAM &amp; FIND SONG
          </h2>
          <span
            className="font-mono"
            style={{
              fontSize: 10,
              padding: '2px 8px',
              borderRadius: 999,
              background: 'rgba(var(--accent-rgb), 0.14)',
              color: 'var(--accent)',
            }}
          >
            AUTO-SAVED ({streams.length})
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            style={{ display: 'none' }}
            onChange={handleFolderSelected}
          />
          <input
            ref={multiFileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac"
            style={{ display: 'none' }}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length > 0) onLoadLocalFiles(files);
            }}
          />
          <input
            ref={backupImportRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportBackup(e)}
          />
          <button
            type="button"
            className="btn-chrome"
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderSearch size={13} /> Scan Folder
          </button>
          <button
            type="button"
            className="btn-chrome"
            onClick={() => multiFileInputRef.current?.click()}
          >
            <FolderOpen size={13} /> Multi-File Load
          </button>
          <button
            type="button"
            className="btn-chrome"
            onClick={() => onConnectMic()}
          >
            <Mic size={13} /> Mic / Line-In
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={handleExportBackup}
            title="Download stream backup JSON"
          >
            <Download size={12} /> Backup
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => backupImportRef.current?.click()}
            title="Restore streams from backup JSON"
          >
            <Upload size={12} /> Restore
          </button>
        </div>
      </div>

      {/* Two Bars: Find Song in Stream + Add Stream URL */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <form onSubmit={handleFindSongs} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="mono-input"
            placeholder="Find song by title or artist (filters + searches live)…"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
          />
          <button
            type="submit"
            className="btn-white"
            disabled={isSearching}
            style={{ whiteSpace: 'nowrap' }}
          >
            <Search size={14} /> {isSearching ? 'Finding…' : 'Find Song'}
          </button>
        </form>

        <form onSubmit={handleAddStreamUrl} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="mono-input"
            placeholder="Paste Spotify, Apple Music, SoundCloud, JioSaavn, or .mp3 URL…"
            value={streamUrlInput}
            onChange={(e) => setStreamUrlInput(e.target.value)}
          />
          <button
            type="submit"
            className="btn-chrome"
            style={{ whiteSpace: 'nowrap' }}
          >
            <Plus size={14} /> Add Stream
          </button>
        </form>
      </div>

      {urlError && (
        <div
          style={{
            marginBottom: 12,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.28)',
            background: 'rgba(255,255,255,0.08)',
            fontSize: 12,
          }}
        >
          {urlError}
        </div>
      )}

      {/* Search Results from Public Catalog */}
      {catalogResults.length > 0 && (
        <div className="amp-subpanel" style={{ padding: 14, marginBottom: 14 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <span
              className="font-mono"
              style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}
            >
              FOUND SONGS ({catalogResults.length})
            </span>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '3px 9px', fontSize: 10.5 }}
              onClick={() => setCatalogResults([])}
            >
              Clear
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
              gap: 8,
            }}
          >
            {catalogResults.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.09)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  {item.artworkUrl ? (
                    <img
                      src={item.artworkUrl}
                      alt={item.title}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 8,
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <Music size={20} />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.title}
                      </div>
                      <span
                        className="font-mono"
                        style={{
                          fontSize: 9.5,
                          padding: '1px 6px',
                          borderRadius: 5,
                          background: item.isFullLength
                            ? 'rgba(var(--accent-rgb), 0.2)'
                            : 'rgba(255,255,255,0.08)',
                          color: item.isFullLength ? 'var(--accent)' : '#9ca3b0',
                          flexShrink: 0,
                          fontWeight: 700,
                        }}
                      >
                        {formatDurationTag(item.durationSec, item.isFullLength)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: '#8f96a3',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.subtitle}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  <button
                    type="button"
                    className="btn-white"
                    style={{ padding: '4px 9px', fontSize: 10.5 }}
                    onClick={() => {
                      onAddStream(item);
                      onPlayStreamInPlayer(item);
                    }}
                  >
                    <Play size={11} /> Player
                  </button>
                  <button
                    type="button"
                    className="btn-chrome"
                    style={{ padding: '4px 9px', fontSize: 10.5 }}
                    onClick={() => {
                      onAddStream(item);
                      onNotify('Stream Added', item.title);
                    }}
                  >
                    <Plus size={11} /> Stream
                  </button>
                  {decks.slice(0, 4).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="btn-ghost"
                      style={{ padding: '4px 7px', fontSize: 10.5 }}
                      onClick={() => {
                        onAddStream(item);
                        onSendStreamToDeck(item, d.id);
                      }}
                      title={`Load into ${d.label}`}
                    >
                      {d.label.replace('DECK ', 'D')}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Local Library Results */}
      {filteredLocal.length > 0 && (
        <div className="amp-subpanel" style={{ padding: 14, marginBottom: 14 }}>
          <div
            className="font-mono"
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#e5e7eb',
              marginBottom: 9,
            }}
          >
            LOCAL LIBRARY ({filteredLocal.length})
          </div>

          <div
            style={{
              maxHeight: 190,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
              gap: 7,
            }}
          >
            {filteredLocal.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '7px 10px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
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
                    {item.name}
                  </div>
                  <div style={{ fontSize: 10.5, color: '#8e95a3' }}>
                    {item.sizeMb} MB · {item.folder}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {decks.slice(0, 4).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="btn-ghost"
                      style={{ padding: '3px 7px', fontSize: 10.5 }}
                      onClick={() => onLoadLocalFiles([item.file], d.id)}
                      title={`Load into ${d.label}`}
                    >
                      {d.label.replace('DECK ', '')}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-Slot Stream Rack with Play in Player + Send to Deck */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 12,
        }}
      >
        {filteredStreams.map((slot, index) => (
          <div key={slot.id} className="amp-subpanel" style={{ padding: 11 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <span
                  className="font-mono"
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 5,
                    background: slot.isFullLength
                      ? 'rgba(var(--accent-rgb), 0.2)'
                      : 'rgba(255,255,255,0.12)',
                    color: slot.isFullLength ? 'var(--accent)' : '#fff',
                  }}
                >
                  #{index + 1} · {slot.provider.toUpperCase()} ·{' '}
                  {formatDurationTag(slot.durationSec, slot.isFullLength)}
                </span>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    marginTop: 3,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {slot.title}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                {slot.originalUrl && (
                  <a
                    href={slot.originalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost"
                    style={{ padding: '4px 7px' }}
                    title="Open Link"
                  >
                    <ExternalLink size={12} />
                  </a>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '4px 7px' }}
                  onClick={() => onRemoveStream(slot.id)}
                  title="Remove Stream"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {/* Play in Player + Send to Deck Action Strip */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 5,
                marginBottom: 9,
              }}
            >
              <button
                type="button"
                className="btn-white"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={() => onPlayStreamInPlayer(slot)}
              >
                <Play size={11} /> Play in Player
              </button>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontSize: 10.5,
                  color: '#9ca3b0',
                  marginLeft: 2,
                }}
              >
                <Layers size={11} /> Deck:
              </span>
              {decks.slice(0, 4).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '4px 8px', fontSize: 10.5 }}
                  onClick={() => onSendStreamToDeck(slot, d.id)}
                  title={`Send ${slot.title} to ${d.label}`}
                >
                  {d.label.replace('DECK ', '')}
                </button>
              ))}
            </div>

            {slot.provider === 'jiosaavn' ? (
              <div
                style={{
                  padding: '16px 12px',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(8,9,11,0.75)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 11.5, color: '#b4bac6' }}>
                  Play in tab &amp; capture into 3D Amp
                </span>
                <button
                  type="button"
                  className="btn-chrome"
                  style={{ padding: '6px 10px', fontSize: 11 }}
                  onClick={() => onCaptureIntoDeck(slot.title)}
                >
                  <Headphones size={12} /> Route Audio
                </button>
              </div>
            ) : (slot.provider === 'direct' || slot.provider === 'audius') &&
              slot.audioUrl ? (
              <audio
                controls
                src={slot.audioUrl}
                style={{ width: '100%', height: 42, borderRadius: 8 }}
              />
            ) : (
              <iframe
                title={slot.title}
                src={slot.embedUrl}
                width="100%"
                height={slot.provider === 'apple' ? 165 : 152}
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
        ))}
      </div>
    </section>
  );
}
