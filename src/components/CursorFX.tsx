import { useEffect, useRef } from 'react';
import { NEON_THEMES } from '../themes/neon';
import type { NeonThemeId } from '../types/amp';

interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface RibbonPoint {
  x: number;
  y: number;
  life: number;
}

interface ClickRipple {
  x: number;
  y: number;
  radius: number;
  life: number;
}

interface CursorFXProps {
  neonTheme: NeonThemeId;
}

export function CursorFX({ neonTheme }: CursorFXProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rgbRef = useRef<string>(NEON_THEMES[neonTheme].rgb);
  const hexRef = useRef<string>(NEON_THEMES[neonTheme].hex);

  useEffect(() => {
    rgbRef.current = NEON_THEMES[neonTheme].rgb;
    hexRef.current = NEON_THEMES[neonTheme].hex;
  }, [neonTheme]);

  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let mouseX = -200;
    let mouseY = -200;
    let ringX = -200;
    let ringY = -200;
    let ringScale = 1;
    let targetScale = 1;
    let reticleAngle = 0;
    let isHoverInteractive = false;
    let isVisible = false;

    const particles: TrailParticle[] = [];
    const ribbon: RibbonPoint[] = [];
    const ripples: ClickRipple[] = [];

    const onMove = (e: PointerEvent) => {
      const prevX = mouseX < 0 ? e.clientX : mouseX;
      const prevY = mouseY < 0 ? e.clientY : mouseY;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      mouseX = e.clientX;
      mouseY = e.clientY;
      isVisible = true;

      const target = e.target as HTMLElement | null;
      isHoverInteractive = Boolean(
        target?.closest(
          'button, a, input, select, [role="button"], [role="slider"]',
        ),
      );
      targetScale = isHoverInteractive ? 1.44 : 1;

      ribbon.push({ x: mouseX, y: mouseY, life: 1 });
      if (ribbon.length > 18) {
        ribbon.shift();
      }

      const speed = Math.hypot(dx, dy);
      const count = Math.min(4, Math.max(1, Math.floor(speed / 9)));
      for (let i = 0; i < count; i++) {
        particles.push({
          x: mouseX + (Math.random() - 0.5) * 4,
          y: mouseY + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 1.6 - dx * 0.09,
          vy: (Math.random() - 0.5) * 1.6 - dy * 0.09,
          life: 1,
          maxLife: 9 + Math.random() * 6,
          size: 1.4 + Math.random() * 1.9,
        });
      }
      if (particles.length > 80) {
        particles.splice(0, particles.length - 80);
      }
    };

    const onDown = (e: PointerEvent) => {
      targetScale = 0.72;
      ripples.push({ x: e.clientX, y: e.clientY, radius: 6, life: 1 });
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        particles.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(angle) * 3.8,
          vy: Math.sin(angle) * 3.8,
          life: 1,
          maxLife: 12,
          size: 2.3,
        });
      }
    };

    const onUp = () => {
      targetScale = isHoverInteractive ? 1.44 : 1;
    };

    const onLeave = () => {
      isVisible = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('mouseleave', onLeave);
    window.addEventListener('resize', resize);

    let rafId = 0;
    const render = () => {
      rafId = requestAnimationFrame(render);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      const rgb = rgbRef.current;
      const hex = hexRef.current;

      // 1) Smooth glowing spline ribbon trail
      for (let i = ribbon.length - 1; i >= 0; i--) {
        ribbon[i].life -= 0.095;
        if (ribbon[i].life <= 0) {
          ribbon.splice(i, 1);
        }
      }
      if (ribbon.length > 1) {
        for (let i = 1; i < ribbon.length; i++) {
          const p0 = ribbon[i - 1];
          const p1 = ribbon[i];
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(${rgb}, ${Math.max(0, p1.life * 0.42)})`;
          ctx.lineWidth = Math.max(0.6, p1.life * 3.2);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // 2) Expanding click shockwave ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.radius += 3.6;
        rp.life -= 0.065;
        if (rp.life <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${rp.life * 0.65})`;
        ctx.lineWidth = 1.6 * rp.life;
        ctx.stroke();
      }

      // 3) Snappy trailing particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.85;
        p.vy *= 0.85;
        p.life -= 1 / p.maxLife;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${p.life * 0.72})`;
        ctx.fill();
      }

      if (!isVisible) return;

      // 4) Snappy magnetic reticle ring
      ringX += (mouseX - ringX) * 0.6;
      ringY += (mouseY - ringY) * 0.6;
      ringScale += (targetScale - ringScale) * 0.42;
      reticleAngle += isHoverInteractive ? 0.09 : 0.03;

      const radius = 14 * ringScale;
      const grad = ctx.createRadialGradient(
        ringX,
        ringY,
        2,
        ringX,
        ringY,
        radius * 1.9,
      );
      grad.addColorStop(0, `rgba(${rgb}, 0.22)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.beginPath();
      ctx.arc(ringX, ringY, radius * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ringX, ringY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = isHoverInteractive
        ? `rgba(${rgb}, 0.95)`
        : `rgba(${rgb}, 0.56)`;
      ctx.lineWidth = isHoverInteractive ? 1.8 : 1.25;
      ctx.stroke();

      // Rotating segmented outer hover reticle arcs
      if (isHoverInteractive) {
        const arcR = radius + 5;
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = `rgba(${rgb}, 0.88)`;
        for (let k = 0; k < 2; k++) {
          const start = reticleAngle + k * Math.PI;
          ctx.beginPath();
          ctx.arc(ringX, ringY, arcR, start, start + Math.PI * 0.45);
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.arc(mouseX, mouseY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = hex;
      ctx.fill();
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 140,
      }}
    />
  );
}
