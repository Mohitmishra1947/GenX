import { BookOpen, Disc3, Headphones, Layers, Move3d, Sliders } from 'lucide-react';

const GUIDE_ITEMS = [
  {
    icon: Layers,
    title: '1. Combine Songs (Decks)',
    steps: [
      'Drop local audio files (.mp3, .wav, .flac, .m4a) onto Deck A–D or pick a Studio Stem.',
      'Use Level, Low/Mid/High, Pan, Speed, and Merge Offset sliders to blend 2–4 songs together.',
      'Click Export WAV to render and download the combined mix.',
    ],
  },
  {
    icon: Sliders,
    title: '2. Amplify & Shape (Amp & EQ)',
    steps: [
      'Adjust Preamp, Tube Drive, Sub Boost, Stereo Wide, and Master sliders.',
      'Sculpt frequencies with the 7-Band Equalizer (60Hz–14kHz) and Crossfader (A ↔ B).',
      'Click the top Dynamic Island pill anytime to open quick Gain & Tube Drive sliders.',
    ],
  },
  {
    icon: Headphones,
    title: '3. Add Stream (Spotify, Apple Music, SoundCloud)',
    steps: [
      'Open Add Stream in the dock and paste any Spotify, Apple Music, SoundCloud, or JioSaavn link.',
      'Queue multiple streams side-by-side in the rack.',
      'Click Capture Tab Audio and check "Share tab audio" to route browser playback into the 3D Amp.',
    ],
  },
  {
    icon: Disc3,
    title: '4. Local Folders & Mic / Line-In',
    steps: [
      'In Add Stream, click Scan Folder to index a local music folder.',
      'Assign any local track directly to Deck A, B, C, or D with one click.',
      'Use Mic / Line-In to feed external hardware or instruments into the amp.',
    ],
  },
  {
    icon: Move3d,
    title: '5. 3D Stage Controls',
    steps: [
      'Drag anywhere on the background to orbit 360° around the 3D model.',
      'Scroll over empty space to zoom in and out.',
      'Click the top Dynamic Island pill to switch 3D scenes (Stone Vault, Cavern Relic, 3D Amp Rig, Ferrofluid, Terrain, Chrome Rings, Lattice) & Neon colors.',
    ],
  },
];

export function ManualPanel() {
  return (
    <section id="manual" className="amp-chassis" style={{ padding: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          marginBottom: 16,
          paddingBottom: 12,
          borderBottom: '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <BookOpen size={17} />
        <h2
          className="font-display"
          style={{
            margin: 0,
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: '0.03em',
          }}
        >
          QUICK USER MANUAL
        </h2>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 12,
        }}
      >
        {GUIDE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="amp-subpanel"
              style={{
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  fontWeight: 700,
                  fontSize: 13,
                  color: '#ffffff',
                }}
              >
                <Icon size={14} />
                <span>{item.title}</span>
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  fontSize: 12,
                  color: '#b4bac6',
                }}
              >
                {item.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
