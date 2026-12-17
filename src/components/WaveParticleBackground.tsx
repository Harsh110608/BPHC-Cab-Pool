import { useEffect, useRef } from 'react';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

// Google Blue -> Cyan/Teal -> Violet/Indigo -> Soft Coral/Magenta -> Google Blue
const SPECTRUM_STOPS: Rgb[] = [
  { r: 66, g: 133, b: 244 },   // #4285F4
  { r: 36, g: 193, b: 224 },   // #24C1E0
  { r: 124, g: 77, b: 255 },   // #7C4DFF
  { r: 240, g: 98, b: 146 },   // #F06292
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleSpectrum(phase: number): Rgb {
  const count = SPECTRUM_STOPS.length;
  const wrapped = ((phase % count) + count) % count;
  const index = Math.floor(wrapped);
  const nextIndex = (index + 1) % count;
  const t = wrapped - index;
  const smoothT = t * t * (3 - 2 * t);
  const c1 = SPECTRUM_STOPS[index];
  const c2 = SPECTRUM_STOPS[nextIndex];
  return {
    r: Math.round(lerp(c1.r, c2.r, smoothT)),
    g: Math.round(lerp(c1.g, c2.g, smoothT)),
    b: Math.round(lerp(c1.b, c2.b, smoothT)),
  };
}

export function WaveParticleBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let width = 0;
    let height = 0;
    let cols = 38;
    let rows = 26;

    // Subtle damped cursor parallax
    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (width < 640) {
        cols = 22;
        rows = 18;
      } else if (width < 1024) {
        cols = 30;
        rows = 22;
      } else {
        cols = 42;
        rows = 28;
      }
    }

    function handlePointerMove(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / Math.max(1, width)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, height)) * 2 - 1;
      targetTiltX = nx * 28;
      targetTiltY = ny * 18;
    }

    function drawFrame(timeSec: number) {
      if (!ctx) return;

      // Deep obsidian/midnight gradient sky
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#050814');
      bg.addColorStop(0.55, '#070C1C');
      bg.addColorStop(1, '#0B1022');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Smooth damped cursor parallax
      currentTiltX += (targetTiltX - currentTiltX) * 0.05;
      currentTiltY += (targetTiltY - currentTiltY) * 0.05;

      const perspective = 520;
      const horizonY = height * 0.36 + currentTiltY * 0.6;
      const centerX = width * 0.5 + currentTiltX;
      const spacingX = width < 640 ? 46 : 54;
      const spacingZ = 38;
      const baseColorCycle = timeSec * 0.16;

      // Subtle atmospheric aurora glow near horizon
      const horizonColor = sampleSpectrum(baseColorCycle);
      const glow = ctx.createRadialGradient(
        centerX,
        horizonY + 40,
        20,
        centerX,
        horizonY + 40,
        Math.max(width, height) * 0.65
      );
      glow.addColorStop(
        0,
        `rgba(${horizonColor.r}, ${horizonColor.g}, ${horizonColor.b}, 0.13)`
      );
      glow.addColorStop(1, 'rgba(5, 8, 20, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Render back-to-front so foreground particles layer cleanly
      for (let rz = rows - 1; rz >= 0; rz--) {
        const z = 80 + rz * spacingZ;
        const depthNorm = 1 - rz / Math.max(1, rows - 1); // 0 far -> 1 near
        const scale = perspective / (perspective + z);

        // Horizon atmospheric fade at far rows
        const rowAlpha = Math.pow(depthNorm, 0.85) * 0.88 + 0.05;

        for (let cx = 0; cx < cols; cx++) {
          const gridX = (cx - (cols - 1) / 2) * spacingX;

          // Multi-layered 3D sine/cosine undulating wave motion
          const wave1 = Math.sin(cx * 0.34 + timeSec * 1.15 + rz * 0.18) * 28;
          const wave2 = Math.cos(rz * 0.42 - timeSec * 0.85 + cx * 0.16) * 20;
          const wave3 = Math.sin((cx + rz) * 0.22 + timeSec * 0.6) * 12;
          const y3d = 125 + wave1 + wave2 + wave3;

          const screenX = centerX + gridX * scale;
          const screenY = horizonY + y3d * scale;

          if (screenX < -20 || screenX > width + 20 || screenY < -20 || screenY > height + 20) {
            continue;
          }

          const radius = Math.max(0.8, (1.1 + depthNorm * 2.5) * scale * 1.35);
          const color = sampleSpectrum(baseColorCycle + cx * 0.045 + rz * 0.035);
          const alpha = Math.min(0.95, rowAlpha * (0.65 + (wave1 + 28) / 140));

          if (depthNorm > 0.65) {
            ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${(alpha * 0.22).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(screenX, screenY, radius * 2.5, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(screenX, screenY, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let startMs = performance.now();

    function loop(nowMs: number) {
      if (document.hidden || motionQuery.matches) return;
      drawFrame((nowMs - startMs) / 1000);
      rafId = window.requestAnimationFrame(loop);
    }

    function handleVisibility() {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
      } else if (!motionQuery.matches) {
        startMs = performance.now();
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(loop);
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);

    if (motionQuery.matches) {
      drawFrame(0);
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
