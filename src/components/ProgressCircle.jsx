import { artworkUrl } from '../utils/providerAssets';
import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FALLBACK_COVER } from '../Spotify/Spotify';
import '../styles/progresscircle.css';

const ProgressCircle = ({
  percentage = 0,
  duration = 30,
  isPlaying = false,
  isLoading = false,
  size = 240,
  image,
  onSeek,
  onTogglePlay,
}) => {
  const wrapRef = useRef(null);
  const modeRef = useRef(null); // 'ring' | 'vinyl' | null
  const startPointRef = useRef({ x: 0, y: 0 });
  const movedRef = useRef(false);
  const lastAngleRef = useRef(0);
  const lastRatioRef = useRef(0);
  const onSeekRef = useRef(onSeek);
  const onTogglePlayRef = useRef(onTogglePlay);
  const durationRef = useRef(duration);

  const [dragRatio, setDragRatio] = useState(null);
  const [scratchDeg, setScratchDeg] = useState(0);

  useEffect(() => {
    onSeekRef.current = onSeek;
    onTogglePlayRef.current = onTogglePlay;
    durationRef.current = duration;
  }, [onSeek, onTogglePlay, duration]);

  const center = size / 2;
  const ringRadius = center - 10;
  const circumference = 2 * Math.PI * ringRadius;

  const isDragging = dragRatio !== null;
  const displayedPct =
    dragRatio !== null
      ? Math.max(0, Math.min(100, dragRatio * 100))
      : Math.max(0, Math.min(100, percentage));

  // Snap instantly (no slow backward sweep!) on drag, track change, jump-back, or loading transition
  const prevPctRef = useRef(displayedPct);
  const prevLoadingRef = useRef(isLoading);
  const jumpedBack = displayedPct < prevPctRef.current - 3;
  const exitedLoading = prevLoadingRef.current && !isLoading;
  prevPctRef.current = displayedPct;
  prevLoadingRef.current = isLoading;

  const disableArcTransition = isDragging || isLoading || exitedLoading || jumpedBack || displayedPct === 0;

  const strokeDashoffset = circumference * (1 - displayedPct / 100);
  const discRadius = center - 24;
  const labelRadius = discRadius * 0.44;
  const safeImage = image || FALLBACK_COVER;

  const angleRad = ((displayedPct / 100) * 360 - 90) * (Math.PI / 180);
  const thumbX = center + ringRadius * Math.cos(angleRad);
  const thumbY = center + ringRadius * Math.sin(angleRad);

  const getPointerInfo = useCallback((clientX, clientY) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    const rawAngle = Math.atan2(dy, dx);
    let theta = rawAngle + Math.PI / 2;
    if (theta < 0) theta += Math.PI * 2;
    const ratio = Math.max(0, Math.min(1, theta / (Math.PI * 2)));
    return { dist, rawAngle, ratio, maxR: rect.width / 2 };
  }, []);

  const endDrag = useCallback((commit = true) => {
    const mode = modeRef.current;
    if (!mode) return;
    modeRef.current = null;

    if (mode === 'ring') {
      const finalRatio = lastRatioRef.current;
      setDragRatio(null);
      if (commit && onSeekRef.current) {
        onSeekRef.current(finalRatio * (durationRef.current || 30));
      }
      return;
    }

    if (movedRef.current) {
      const finalRatio = lastRatioRef.current;
      setDragRatio(null);
      if (commit && onSeekRef.current) {
        onSeekRef.current(finalRatio * (durationRef.current || 30));
      }
    } else if (commit && onTogglePlayRef.current) {
      onTogglePlayRef.current();
    }
    movedRef.current = false;
  }, []);

  // Global window listeners guarantee drag ALWAYS releases even if cursor exits CD/browser!
  useEffect(() => {
    const onWinMove = (e) => {
      if (!modeRef.current) return;
      // Failsafe: if left mouse button is no longer pressed, end drag immediately!
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        endDrag(true);
        return;
      }
      const info = getPointerInfo(e.clientX, e.clientY);
      if (!info) return;

      if (modeRef.current === 'ring') {
        lastRatioRef.current = info.ratio;
        setDragRatio(info.ratio);
        return;
      }

      const travel = Math.hypot(
        e.clientX - startPointRef.current.x,
        e.clientY - startPointRef.current.y
      );
      if (!movedRef.current && travel < 6) return;
      movedRef.current = true;

      let delta = info.rawAngle - lastAngleRef.current;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      lastAngleRef.current = info.rawAngle;

      const nextRatio = Math.max(0, Math.min(1, lastRatioRef.current + delta / (Math.PI * 2)));
      lastRatioRef.current = nextRatio;
      setDragRatio(nextRatio);
      setScratchDeg((d) => d + (delta * 180) / Math.PI);
    };

    const onWinUp = () => {
      if (modeRef.current) endDrag(true);
    };

    const onWinBlur = () => {
      if (modeRef.current) endDrag(true);
    };

    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    window.addEventListener('mouseup', onWinUp);
    window.addEventListener('blur', onWinBlur);

    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      window.removeEventListener('mouseup', onWinUp);
      window.removeEventListener('blur', onWinBlur);
    };
  }, [endDrag, getPointerInfo]);

  const handlePointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const info = getPointerInfo(e.clientX, e.clientY);
    if (!info) return;

    e.preventDefault();
    e.stopPropagation();
    startPointRef.current = { x: e.clientX, y: e.clientY };
    movedRef.current = false;
    lastAngleRef.current = info.rawAngle;

    if (onSeek && info.dist >= info.maxR * 0.72) {
      modeRef.current = 'ring';
      lastRatioRef.current = info.ratio;
      setDragRatio(info.ratio);
    } else {
      modeRef.current = 'vinyl';
      lastRatioRef.current = Math.max(0, Math.min(1, percentage / 100));
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`progress-circle ${isLoading ? 'is-loading' : ''} ${onSeek ? 'seekable' : ''} ${isDragging ? 'is-dragging' : ''}`}
      style={{ width: size, height: size }}
      onPointerDown={handlePointerDown}
      onDragStart={(e) => e.preventDefault()}
      title="Spin CD or drag ring to seek · Tap CD to play/pause"
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        onDragStart={(e) => e.preventDefault()}
      >
        <defs>
          <linearGradient id="vsRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1db954" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>

          <linearGradient id="vsVinylSheen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
            <stop offset="35%" stopColor="rgba(255,255,255,0.01)" />
            <stop offset="65%" stopColor="rgba(56,189,248,0.06)" />
            <stop offset="100%" stopColor="rgba(29,185,84,0.14)" />
          </linearGradient>

          <radialGradient id="vsVinylBase" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="68%" stopColor="#0b0f18" />
            <stop offset="100%" stopColor="#06080d" />
          </radialGradient>

          <clipPath id="vsLabelClip">
            <circle cx={center} cy={center} r={labelRadius} />
          </clipPath>
        </defs>

        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke="transparent"
          strokeWidth="26"
          className="ring-hit-area"
        />

        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke="rgba(255,255,255,0.10)"
          strokeWidth="6"
        />

        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke="url(#vsRingGrad)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          opacity={displayedPct <= 0.1 && !isDragging ? 0 : 1}
          className={`progress-arc ${disableArcTransition ? 'no-transition' : ''}`}
          transform={`rotate(-90 ${center} ${center})`}
        />

        {(!isLoading || isDragging) && onSeek && (
          <g className="ring-thumb">
            <circle
              cx={thumbX}
              cy={thumbY}
              r={isDragging ? 11 : 9}
              fill="rgba(56,189,248,0.3)"
            />
            <circle cx={thumbX} cy={thumbY} r={isDragging ? 6.5 : 5.5} fill="#ffffff" />
          </g>
        )}

        <g style={{ transform: `rotate(${scratchDeg}deg)`, transformOrigin: '50% 50%' }}>
          <g className={`vinyl-disc ${isPlaying && !isDragging ? 'spinning' : ''}`}>
            <circle cx={center} cy={center} r={discRadius} fill="url(#vsVinylBase)" />

            {[0.9, 0.8, 0.7, 0.6].map((factor) => (
              <circle
                key={factor}
                cx={center}
                cy={center}
                r={discRadius * factor}
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
            ))}

            <circle cx={center} cy={center} r={discRadius} fill="url(#vsVinylSheen)" />

            <circle
              cx={center}
              cy={center}
              r={labelRadius + 3}
              fill="none"
              stroke="url(#vsRingGrad)"
              strokeWidth="2.5"
              opacity="0.92"
            />

            <image
              x={center - labelRadius}
              y={center - labelRadius}
              width={labelRadius * 2}
              height={labelRadius * 2}
              href={artworkUrl(safeImage)}
              preserveAspectRatio="xMidYMid slice"
              clipPath="url(#vsLabelClip)"
              style={{ pointerEvents: 'none' }}
            />

            <circle cx={center} cy={center} r="5.5" fill="#090b10" stroke="url(#vsRingGrad)" strokeWidth="1.5" />
          </g>
        </g>
      </svg>
    </div>
  );
};

ProgressCircle.propTypes = {
  percentage: PropTypes.number,
  duration: PropTypes.number,
  isPlaying: PropTypes.bool,
  isLoading: PropTypes.bool,
  size: PropTypes.number,
  image: PropTypes.string,
  onSeek: PropTypes.func,
  onTogglePlay: PropTypes.func,
};

export default ProgressCircle;
