import { useEffect, useRef } from 'react';
import { Activity, Flame, RotateCcw, ShieldCheck, Sliders } from 'lucide-react';
import { EQ_FREQUENCIES } from '../audio/wavExport';
import type { AudioMetrics, MasterAmpSettings } from '../types/amp';

interface AmpConsoleProps {
  master: MasterAmpSettings;
  getMetrics: () => AudioMetrics;
  onChangeMaster: (patch: Partial<MasterAmpSettings>) => void;
  onResetMaster: () => void;
}

const EQ_LABELS = ['60Hz', '170Hz', '350Hz', '1kHz', '3.5kHz', '8kHz', '14kHz'];

interface AmpSliderRowProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}

function AmpSliderRow({
  label,
  valueText,
  value,
  min,
  max,
  step,
  onChange,
}: AmpSliderRowProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11,
        }}
      >
        <span style={{ fontWeight: 600, letterSpacing: '0.06em', color: '#a8aeb9' }}>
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

export function AmpConsole({
  master,
  getMetrics,
  onChangeMaster,
  onResetMaster,
}: AmpConsoleProps) {
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const m = getMetrics();

      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let y = 1; y < 4; y++) {
        ctx.beginPath();
        ctx.moveTo(0, (h / 4) * y);
        ctx.lineTo(w, (h / 4) * y);
        ctx.stroke();
      }

      const barCount = 48;
      const barW = w / barCount;
      for (let i = 0; i < barCount; i++) {
        const bin = Math.min(m.spectrum.length - 1, Math.floor(i * 3.5));
        const val = master.power ? m.spectrum[bin] / 255 : 0;
        const barH = val * (h * 0.86);
        const shade = Math.round(120 + val * 135);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.35)`;
        ctx.fillRect(i * barW + 1, h - barH, Math.max(2, barW - 2), barH);
      }

      ctx.beginPath();
      const accentColor =
        getComputedStyle(document.documentElement)
          .getPropertyValue('--accent')
          .trim() || '#ffffff';
      ctx.strokeStyle = master.power ? accentColor : '#555a66';
      ctx.lineWidth = 1.8;
      const len = m.waveform.length;
      for (let i = 0; i < len; i++) {
        const x = (i / (len - 1)) * w;
        const v = master.power ? (m.waveform[i] - 128) / 128 : 0;
        const y = h / 2 + v * (h * 0.38);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [getMetrics, master.power]);

  const updateEqBand = (index: number, db: number) => {
    const next = [...master.eqBands];
    next[index] = db;
    onChangeMaster({ eqBands: next });
  };

  const tubeGlow = Math.min(1, master.tubeDrive / 100);

  return (
    <section id="amp" className="amp-chassis" style={{ padding: 20 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 16,
          paddingBottom: 12,
          borderBottom: '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <Sliders size={17} />
          <h2
            className="font-display"
            style={{
              margin: 0,
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: '0.03em',
            }}
          >
            AMPLIFIER &amp; EQUALIZER
          </h2>
        </div>

        <button
          type="button"
          className="btn-ghost"
          onClick={onResetMaster}
          title="Reset Master EQ & DSP"
        >
          <RotateCcw size={13} /> Reset DSP
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
          gap: 14,
          alignItems: 'stretch',
        }}
      >
        {/* Left: Amplification & Stage Sliding Bars */}
        <div
          className="amp-subpanel"
          style={{
            padding: 15,
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 2,
            }}
          >
            <span
              className="font-mono"
              style={{ fontSize: 11, fontWeight: 700, color: '#d0d5df', letterSpacing: '0.08em' }}
            >
              AMPLIFICATION STAGE
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 10.5,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: `rgba(255,255,255,${0.06 + tubeGlow * 0.2})`,
                  color: '#ffffff',
                }}
              >
                <Flame size={11} />
                {Math.round(master.tubeDrive)}%
              </span>
              <button
                type="button"
                className={`btn-ghost ${master.limiterEnabled ? 'active' : ''}`}
                style={{ padding: '3px 8px', fontSize: 10.5 }}
                onClick={() =>
                  onChangeMaster({ limiterEnabled: !master.limiterEnabled })
                }
              >
                <ShieldCheck size={11} /> Limiter
              </button>
            </div>
          </div>

          <AmpSliderRow
            label="PREAMP"
            valueText={`${master.preampGain.toFixed(2)}x`}
            value={master.preampGain}
            min={0.2}
            max={2.4}
            step={0.05}
            onChange={(v) => onChangeMaster({ preampGain: v })}
          />
          <AmpSliderRow
            label="TUBE DRIVE"
            valueText={`${Math.round(master.tubeDrive)}%`}
            value={master.tubeDrive}
            min={0}
            max={100}
            step={1}
            onChange={(v) => onChangeMaster({ tubeDrive: v })}
          />
          <AmpSliderRow
            label="SUB BOOST"
            valueText={`${master.bassBoostDb.toFixed(1)} dB`}
            value={master.bassBoostDb}
            min={0}
            max={12}
            step={0.5}
            onChange={(v) => onChangeMaster({ bassBoostDb: v })}
          />
          <AmpSliderRow
            label="STEREO WIDE"
            valueText={`${Math.round(master.stereoWidth * 100)}%`}
            value={master.stereoWidth * 100}
            min={0}
            max={200}
            step={2}
            onChange={(v) => onChangeMaster({ stereoWidth: v / 100 })}
          />
          <AmpSliderRow
            label="MASTER GAIN"
            valueText={`${Math.round(master.masterVolume * 100)}%`}
            value={master.masterVolume * 100}
            min={0}
            max={160}
            step={1}
            onChange={(v) => onChangeMaster({ masterVolume: v / 100 })}
          />
        </div>

        {/* Center: 7-Band Graphic Equalizer */}
        <div className="amp-subpanel" style={{ padding: 15 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <span
              className="font-mono"
              style={{ fontSize: 11, fontWeight: 700, color: '#d0d5df', letterSpacing: '0.08em' }}
            >
              7-BAND EQUALIZER
            </span>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '2px 8px', fontSize: 10.5 }}
              onClick={() =>
                onChangeMaster({ eqBands: EQ_FREQUENCIES.map(() => 0) })
              }
            >
              Flat
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 6,
              alignItems: 'center',
            }}
          >
            {EQ_FREQUENCIES.map((freq, idx) => {
              const val = master.eqBands[idx] ?? 0;
              return (
                <div key={freq} className="eq-fader-wrap">
                  <span
                    className="font-mono"
                    style={{ fontSize: 10, color: '#f4f4f6' }}
                  >
                    {val > 0 ? `+${val.toFixed(0)}` : val.toFixed(0)}
                  </span>
                  <input
                    type="range"
                    aria-label={`${EQ_LABELS[idx]} EQ`}
                    className="eq-vertical"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => updateEqBand(idx, Number(e.target.value))}
                  />
                  <span
                    className="font-mono"
                    style={{ fontSize: 9.5, color: '#8f95a2' }}
                  >
                    {EQ_LABELS[idx]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Oscilloscope + Crossfader */}
        <div
          className="amp-subpanel"
          style={{
            padding: 15,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <span
                className="font-mono"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#d0d5df',
                  letterSpacing: '0.08em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Activity size={13} /> SIGNAL SCOPE
              </span>
              <span className="font-mono" style={{ fontSize: 10.5, color: '#9ca2ae' }}>
                {master.power ? 'ACTIVE' : 'STANDBY'}
              </span>
            </div>

            <canvas
              ref={scopeCanvasRef}
              width={420}
              height={116}
              style={{
                width: '100%',
                height: 116,
                borderRadius: 10,
                background: '#08090b',
                border: '1px solid rgba(255,255,255,0.09)',
                display: 'block',
              }}
            />
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#b7bdc9',
                marginBottom: 6,
                fontWeight: 600,
              }}
            >
              <span>DECK A</span>
              <span className="font-mono" style={{ color: '#ffffff' }}>
                CROSSFADER ({master.crossfader === 0 ? 'CENTER' : master.crossfader < 0 ? `A ${Math.round(Math.abs(master.crossfader) * 100)}%` : `B ${Math.round(master.crossfader * 100)}%`})
              </span>
              <span>DECK B</span>
            </div>
            <input
              type="range"
              aria-label="Crossfader"
              className="amp-slider"
              min={-1}
              max={1}
              step={0.02}
              value={master.crossfader}
              onChange={(e) => onChangeMaster({ crossfader: Number(e.target.value) })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
