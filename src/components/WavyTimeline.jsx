import { useEffect, useRef } from 'react';
import '../styles/wavytimeline.css';

const WavyTimeline = ({ progress = 0, duration = 30, isPlaying = false, isLoading = false, onSeek }) => {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const draggingRef = useRef(false);
  const dragRatioRef = useRef(0);
  const stateRef = useRef({ progress, duration, isPlaying, isLoading });
  const ampRef = useRef(0);
  const phaseRef = useRef(0);

  useEffect(() => {
    stateRef.current = { progress, duration, isPlaying, isLoading };
  }, [progress, duration, isPlaying, isLoading]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId;
    let lastTime = performance.now();

    const draw = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth || 260;
      const height = canvas.clientHeight || 30;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const { progress: p, duration: d, isPlaying: playing, isLoading: loading } = stateRef.current;
      const pct = draggingRef.current
        ? dragRatioRef.current
        : d > 0
          ? Math.max(0, Math.min(1, p / d))
          : 0;
      const pad = 8;
      const usableW = Math.max(10, width - pad * 2);
      const midY = height / 2;
      const thumbX = pad + pct * usableW;

      // Gentle, calm wave amplitude while playing (flattens smoothly when paused)
      const targetAmp = playing && !loading ? 2.6 : 0;
      ampRef.current += (targetAmp - ampRef.current) * Math.min(1, dt * 6);
      if (playing || loading) {
        phaseRef.current += dt * 2.5;
      }

      // Draw unplayed track line
      ctx.beginPath();
      ctx.moveTo(thumbX, midY);
      ctx.lineTo(pad + usableW, midY);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Clean Apple Music / Spotify style subtle white-silver pulsating sweep while loading
      if (loading) {
        const pulseAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(now * 0.006));
        const sweepX = ((now * 0.28) % (usableW + 160)) - 80 + pad;
        const grad = ctx.createLinearGradient(sweepX - 80, 0, sweepX + 80, 0);
        grad.addColorStop(0, `rgba(255, 255, 255, ${pulseAlpha * 0.2})`);
        grad.addColorStop(0.5, `rgba(255, 255, 255, ${pulseAlpha})`);
        grad.addColorStop(1, `rgba(255, 255, 255, ${pulseAlpha * 0.2})`);
        ctx.beginPath();
        ctx.moveTo(pad, midY);
        ctx.lineTo(pad + usableW, midY);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Played wavy portion (Material You / Apple Music fluid waveform!)
      if (thumbX > pad + 1) {
        const waveGrad = ctx.createLinearGradient(pad, 0, thumbX, 0);
        waveGrad.addColorStop(0, '#1db954');
        waveGrad.addColorStop(1, '#38bdf8');

        ctx.beginPath();
        const step = 2;
        for (let x = pad; x <= thumbX; x += step) {
          const distFromThumb = thumbX - x;
          // Taper gently into thumb & left start so ends look crisp
          const edgeFade = Math.min(1, (x - pad) / 14) * Math.min(1, distFromThumb / 14);
          // Gentle smooth wave motion
          const w1 = Math.sin(x * 0.085 - phaseRef.current);
          const w2 = 0.18 * Math.sin(x * 0.15 + phaseRef.current * 0.5);
          const y = midY + (w1 + w2) * ampRef.current * edgeFade;
          if (x === pad) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = waveGrad;
        ctx.lineWidth = 3.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      }

      // Glowing pill thumb (soft white pulse when loading)
      const pulse = loading ? 1 + 0.2 * Math.sin(now * 0.008) : 1;
      const thumbR = (draggingRef.current ? 7 : 5.6) * pulse;
      ctx.beginPath();
      ctx.arc(thumbX, midY, thumbR + 4, 0, Math.PI * 2);
      ctx.fillStyle = loading ? 'rgba(255, 255, 255, 0.24)' : 'rgba(29, 185, 84, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(thumbX, midY, thumbR, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const ratioFromClientX = (clientX) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const pad = 8;
    return Math.max(0, Math.min(1, (clientX - rect.left - pad) / Math.max(10, rect.width - pad * 2)));
  };

  const handlePointerDown = (e) => {
    draggingRef.current = true;
    dragRatioRef.current = ratioFromClientX(e.clientX);
    wrapRef.current?.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    dragRatioRef.current = ratioFromClientX(e.clientX);
  };

  const handlePointerUp = (e) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    wrapRef.current?.releasePointerCapture?.(e.pointerId);
    if (onSeek) onSeek(dragRatioRef.current * (duration || 30));
  };

  return (
    <div
      ref={wrapRef}
      className={`wavy-timeline ${isLoading ? 'loading' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="slider"
      aria-label="Audio seek timeline"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 30)}
      aria-valuenow={Math.round(progress || 0)}
      tabIndex={0}
    >
      <canvas ref={canvasRef} className="wavy-canvas" />
    </div>
  );
};

export default WavyTimeline;
