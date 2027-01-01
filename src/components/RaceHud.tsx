import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { HudTelemetrySnapshot } from '../data/reviewShots';
import { TrackDefinition } from '../data/tracks';
import { formatRaceClock, formatSpeed, UnitSystem } from '../state/store';
import { PauseBarsIcon, StatMetricIcon, StopwatchIcon } from './Icons';

export interface RaceHudHandle {
  updateTelemetry(snapshot: HudTelemetrySnapshot): void;
}

const TACHO_CX = 172;
const TACHO_CY = 160;
const TACHO_R = 125;
const START_DEG = -207;
const SWEEP_DEG = 234;
const TACHO_ARC_LENGTH = (SWEEP_DEG / 360) * 2 * Math.PI * TACHO_R;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function buildSweepArcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [sx, sy] = polarToCartesian(cx, cy, r, startDeg);
  const [ex, ey] = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

const FULL_TACHO_PATH = buildSweepArcPath(TACHO_CX, TACHO_CY, TACHO_R, START_DEG, START_DEG + SWEEP_DEG);

export const RaceHud = forwardRef<
  RaceHudHandle,
  {
    track: TrackDefinition;
    units: UnitSystem;
    initialSnapshot: HudTelemetrySnapshot;
    isReviewShot: boolean;
    onPause: () => void;
    onTouchControl: (
      ctrl: 'left' | 'right' | 'throttle' | 'brake' | 'nitro' | 'drift',
      pressed: boolean
    ) => void;
    onRecover: () => void;
    onCycleCamera: () => void;
  }
>(function RaceHud(props, ref) {
  const {
    track,
    units,
    initialSnapshot,
    isReviewShot,
    onPause,
    onTouchControl,
    onRecover,
    onCycleCamera,
  } = props;

  const posMainRef = useRef<HTMLSpanElement>(null);
  const progMainRef = useRef<HTMLSpanElement>(null);
  const nitroRectRef = useRef<SVGRectElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const speedDigitsRef = useRef<HTMLDivElement>(null);
  const speedUnitRef = useRef<HTMLDivElement>(null);
  const tachoArcRef = useRef<SVGPathElement>(null);

  const marker0GroupRef = useRef<SVGGElement>(null);
  const marker0TextRef = useRef<SVGTextElement>(null);
  const marker1GroupRef = useRef<SVGGElement>(null);
  const marker1TextRef = useRef<SVGTextElement>(null);
  const ghostMarkerGroupRef = useRef<SVGGElement>(null);

  const mmPlayerGroupRef = useRef<SVGGElement>(null);
  const mmOpp0Ref = useRef<SVGCircleElement>(null);
  const mmOpp1Ref = useRef<SVGCircleElement>(null);
  const mmGhostRef = useRef<SVGCircleElement>(null);

  const condLabelRef = useRef<HTMLSpanElement>(null);
  const gripLabelRef = useRef<HTMLSpanElement>(null);
  const ghostValRef = useRef<HTMLSpanElement>(null);

  const routePathD = useMemo(() => {
    return track.minimapPoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt[0]} ${pt[1]}`)
      .join(' ');
  }, [track]);

  const ticks = useMemo(() => {
    const items: Array<{ x1: number; y1: number; x2: number; y2: number; redline: boolean; major: boolean }> = [];
    const totalTicks = 48;
    for (let i = 0; i <= totalTicks; i++) {
      const deg = START_DEG + (i / totalTicks) * SWEEP_DEG;
      const major = i % 6 === 0;
      const innerR = major ? TACHO_R - 17 : TACHO_R - 10;
      const outerR = TACHO_R - 2;
      const [x1, y1] = polarToCartesian(TACHO_CX, TACHO_CY, innerR, deg);
      const [x2, y2] = polarToCartesian(TACHO_CX, TACHO_CY, outerR, deg);
      items.push({
        x1,
        y1,
        x2,
        y2,
        redline: i >= 39,
        major,
      });
    }
    return items;
  }, []);

  // Compute initial values for deterministic SSR / first frame render
  const initSpeed = formatSpeed(initialSnapshot.speedKmh, units);
  const initNitroWidth = Math.round((Math.max(0, Math.min(100, initialSnapshot.nitroPct)) / 100) * 508);
  const initDashOffset = TACHO_ARC_LENGTH * (1 - Math.max(0, Math.min(1, initialSnapshot.rpmNormalized)));

  // Initial minimap marker placement (42% along polyline in review mode)
  const defaultPlayerMm = useMemo(() => {
    if (initialSnapshot.playerMinimapPos) {
      return {
        x: initialSnapshot.playerMinimapPos[0],
        y: initialSnapshot.playerMinimapPos[1],
        deg: initialSnapshot.playerMinimapAngleDeg ?? -15,
      };
    }
    const midIdx = Math.min(track.minimapPoints.length - 2, Math.floor(track.minimapPoints.length * 0.44));
    const p0 = track.minimapPoints[midIdx];
    const p1 = track.minimapPoints[midIdx + 1];
    return {
      x: p0[0],
      y: p0[1],
      deg: (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI,
    };
  }, [track, initialSnapshot]);

  useImperativeHandle(
    ref,
    () => ({
      updateTelemetry(snap: HudTelemetrySnapshot) {
        if (posMainRef.current) posMainRef.current.textContent = String(snap.position);
        if (progMainRef.current) progMainRef.current.textContent = String(Math.round(snap.progressPct));
        if (nitroRectRef.current) {
          const w = Math.round((Math.max(0, Math.min(100, snap.nitroPct)) / 100) * 508);
          nitroRectRef.current.setAttribute('width', String(w));
        }
        if (clockRef.current) {
          clockRef.current.textContent = formatRaceClock(snap.elapsedMs);
        }
        if (gearRef.current) {
          gearRef.current.textContent = String(snap.gear);
        }
        const spd = formatSpeed(snap.speedKmh, units);
        if (speedDigitsRef.current) {
          speedDigitsRef.current.textContent = String(spd.value);
        }
        if (speedUnitRef.current) {
          speedUnitRef.current.textContent = spd.unit;
        }
        if (tachoArcRef.current) {
          const offset = TACHO_ARC_LENGTH * (1 - Math.max(0.03, Math.min(1, snap.rpmNormalized)));
          tachoArcRef.current.setAttribute('stroke-dashoffset', offset.toFixed(2));
        }

        // Update 3D projected rival markers
        const markerRefs = [
          { g: marker0GroupRef.current, t: marker0TextRef.current },
          { g: marker1GroupRef.current, t: marker1TextRef.current },
        ];
        for (let i = 0; i < 2; i++) {
          const m = snap.opponentMarkers[i];
          const target = markerRefs[i];
          if (!target.g || !target.t) continue;
          if (m) {
            target.g.setAttribute('visibility', 'visible');
            target.g.setAttribute('transform', `translate(${m.x} ${m.y})`);
            target.t.textContent = String(m.rank);
          } else {
            target.g.setAttribute('visibility', 'hidden');
          }
        }

        // Update minimap live positions
        if (snap.playerMinimapPos && mmPlayerGroupRef.current) {
          const [px, py] = snap.playerMinimapPos;
          const deg = snap.playerMinimapAngleDeg ?? 0;
          mmPlayerGroupRef.current.setAttribute(
            'transform',
            `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${deg.toFixed(1)})`
          );
        }
        if (snap.minimapOpponents) {
          if (snap.minimapOpponents[0] && mmOpp0Ref.current) {
            mmOpp0Ref.current.setAttribute('cx', snap.minimapOpponents[0][0].toFixed(1));
            mmOpp0Ref.current.setAttribute('cy', snap.minimapOpponents[0][1].toFixed(1));
          }
          if (snap.minimapOpponents[1] && mmOpp1Ref.current) {
            mmOpp1Ref.current.setAttribute('cx', snap.minimapOpponents[1][0].toFixed(1));
            mmOpp1Ref.current.setAttribute('cy', snap.minimapOpponents[1][1].toFixed(1));
          }
        }

        // Update 3D projected Ghost Car marker & Minimap Ghost dot
        if (ghostMarkerGroupRef.current) {
          if (snap.ghostMarker) {
            ghostMarkerGroupRef.current.setAttribute('visibility', 'visible');
            ghostMarkerGroupRef.current.setAttribute(
              'transform',
              `translate(${snap.ghostMarker.x} ${snap.ghostMarker.y})`
            );
          } else {
            ghostMarkerGroupRef.current.setAttribute('visibility', 'hidden');
          }
        }

        if (mmGhostRef.current) {
          if (snap.ghostMinimapPos) {
            mmGhostRef.current.setAttribute('visibility', 'visible');
            mmGhostRef.current.setAttribute('cx', snap.ghostMinimapPos[0].toFixed(1));
            mmGhostRef.current.setAttribute('cy', snap.ghostMinimapPos[1].toFixed(1));
          } else {
            mmGhostRef.current.setAttribute('visibility', 'hidden');
          }
        }

        // Update live Weather/Surface Grip & Ghost Split readouts
        if (condLabelRef.current && snap.conditionLabel) {
          condLabelRef.current.textContent = snap.conditionLabel;
        }
        if (gripLabelRef.current && typeof snap.gripPct === 'number') {
          gripLabelRef.current.textContent = `${snap.gripPct}% GRIP`;
          gripLabelRef.current.dataset.wet = snap.gripPct < 92 ? 'true' : 'false';
        }
        if (ghostValRef.current && snap.ghostMode) {
          if (snap.ghostMode === 'off') {
            ghostValRef.current.textContent = 'OFF';
            ghostValRef.current.dataset.delta = 'neutral';
          } else if (snap.ghostMode === 'rec') {
            ghostValRef.current.textContent = 'REC';
            ghostValRef.current.dataset.delta = 'rec';
          } else {
            ghostValRef.current.textContent = snap.ghostDeltaText || '0.00S';
            ghostValRef.current.dataset.delta = snap.ghostAhead ? 'ahead' : 'behind';
          }
        }
      },
    }),
    [units]
  );

  const m0 = initialSnapshot.opponentMarkers[0];
  const m1 = initialSnapshot.opponentMarkers[1];
  const oppMm0 = initialSnapshot.minimapOpponents?.[0] ?? track.reviewMinimapOpponents[0];
  const oppMm1 = initialSnapshot.minimapOpponents?.[1] ?? track.reviewMinimapOpponents[1];

  return (
    <div className="hud-root" aria-label={`${track.name} Race HUD`}>
      {/* 3D World Projected Floating Opponent Rank Markers */}
      <svg className="hud-world-markers-svg" viewBox="0 0 1920 1080" aria-hidden="true">
        <g
          ref={marker0GroupRef}
          transform={m0 ? `translate(${m0.x} ${m0.y})` : 'translate(-100 -100)'}
          visibility={m0 ? 'visible' : 'hidden'}
        >
          <text
            ref={marker0TextRef}
            x="0"
            y="-22"
            textAnchor="middle"
            className="hud-svg-opp-rank"
          >
            {m0 ? m0.rank : 2}
          </text>
          <polygon points="-11,-14 11,-14 0,0" fill="#FFFFFF" />
        </g>

        <g
          ref={marker1GroupRef}
          transform={m1 ? `translate(${m1.x} ${m1.y})` : 'translate(-100 -100)'}
          visibility={m1 ? 'visible' : 'hidden'}
        >
          <text
            ref={marker1TextRef}
            x="0"
            y="-22"
            textAnchor="middle"
            className="hud-svg-opp-rank"
          >
            {m1 ? m1.rank : 1}
          </text>
          <polygon points="-11,-14 11,-14 0,0" fill="#FFFFFF" />
        </g>

        <g
          ref={ghostMarkerGroupRef}
          transform="translate(-100 -100)"
          visibility="hidden"
        >
          <text x="0" y="-20" textAnchor="middle" className="hud-svg-ghost-tag">
            GHOST
          </text>
          <polygon points="-10,-12 10,-12 0,0" fill="#4CF6FF" />
        </g>
      </svg>

      {/* Top-Left Position & Progress Cluster */}
      <div className="hud-top-left">
        <div className="hud-metric-col">
          <span className="hud-kicker">POSITION</span>
          <div className="hud-pos-digits">
            <span ref={posMainRef} className="hud-pos-main" data-testid="hud-position">
              {initialSnapshot.position}
            </span>
            <span className="hud-pos-total">/{initialSnapshot.totalRacers}</span>
          </div>
        </div>

        <div className="hud-top-sep" aria-hidden="true" />

        <div className="hud-metric-col">
          <span className="hud-kicker">PROGRESS</span>
          <div className="hud-pos-digits">
            <span ref={progMainRef} className="hud-prog-main" data-testid="hud-progress">
              {initialSnapshot.progressPct}
            </span>
            <span className="hud-prog-pct">%</span>
          </div>
        </div>
      </div>

      {/* Live Weather/Grip & Ghost Split Telemetry Sub-Cluster (Upper-Left Perimeter, Live Play Only) */}
      {!isReviewShot ? (
        <div className="hud-live-telemetry-row">
          <div className="hud-telemetry-tag" data-testid="hud-weather-tag">
            <span ref={condLabelRef} className="hud-tel-cond">
              {initialSnapshot.conditionLabel ?? 'SUNSET · DYNAMIC'}
            </span>
            <span className="hud-tel-dot" aria-hidden="true">
              ·
            </span>
            <span ref={gripLabelRef} className="hud-tel-grip" data-wet="false">
              {initialSnapshot.gripPct ?? 100}% GRIP
            </span>
          </div>

          <div className="hud-telemetry-tag ghost-tag" data-testid="hud-ghost-tag">
            <span className="hud-tel-ghost-kicker">GHOST</span>
            <span ref={ghostValRef} className="hud-tel-ghost-val" data-delta="rec">
              REC
            </span>
          </div>
        </div>
      ) : null}

      {/* Top-Center Skewed Cyan Nitro Meter */}
      <div className="hud-nitro-center">
        <div className="hud-nitro-track">
          <svg
            className="hud-nitro-svg"
            viewBox="0 0 508 16"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="nitroCyanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00BCFF" />
                <stop offset="100%" stopColor="#4CF6FF" />
              </linearGradient>
            </defs>
            <rect
              ref={nitroRectRef}
              x="0"
              y="0"
              width={initNitroWidth}
              height="16"
              fill="url(#nitroCyanGrad)"
            />
          </svg>
        </div>
        <div className="hud-nitro-caption">
          <StatMetricIcon kind="nitro" />
          <span className="hud-nitro-word">NITRO</span>
          <span className="hud-keycap">SPACE</span>
        </div>
      </div>

      {/* Top-Right Race Clock & Pause Control */}
      <div className="hud-top-right">
        <div className="hud-clock-wrap">
          <StopwatchIcon />
          <span ref={clockRef} className="hud-clock" data-testid="hud-clock">
            {formatRaceClock(initialSnapshot.elapsedMs)}
          </span>
        </div>

        {!isReviewShot ? (
          <button
            type="button"
            tabIndex={-1}
            className="hud-utility-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            aria-label="Change Camera View (C)"
          >
            <span>CAM</span>
          </button>
        ) : null}

        <button
          type="button"
          tabIndex={-1}
          className="hud-pause-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          aria-label="Pause Race"
        >
          <PauseBarsIcon />
        </button>
      </div>

      {/* Bottom-Left Custom Route SVG Minimap */}
      <div className="hud-minimap" aria-label="Track Minimap">
        <svg viewBox="0 0 307 215" width="307" height="215">
          {/* Dark outer track casing */}
          <path
            d={routePathD}
            fill="none"
            stroke="rgba(9, 13, 16, 0.88)"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Inner track route line */}
          <path
            d={routePathD}
            fill="none"
            stroke="rgba(255, 255, 255, 0.72)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Finish Flag Endpoint */}
          <circle
            cx={track.minimapPoints[track.minimapPoints.length - 1][0]}
            cy={track.minimapPoints[track.minimapPoints.length - 1][1]}
            r="6.5"
            fill="#FFFFFF"
            stroke="#090D10"
            strokeWidth="2.5"
          />
          {/* Rival Dots */}
          <circle
            ref={mmOpp0Ref}
            cx={oppMm0[0]}
            cy={oppMm0[1]}
            r="5.2"
            fill="#FFFFFF"
            stroke="#090D10"
            strokeWidth="2"
          />
          <circle
            ref={mmOpp1Ref}
            cx={oppMm1[0]}
            cy={oppMm1[1]}
            r="5.2"
            fill="#FFFFFF"
            stroke="#090D10"
            strokeWidth="2"
          />
          {/* Holographic Ghost Replay Dot */}
          <circle
            ref={mmGhostRef}
            cx="-50"
            cy="-50"
            r="5.8"
            fill="#4CF6FF"
            stroke="#090D10"
            strokeWidth="2"
            visibility="hidden"
          />
          {/* Player Directional Lime Arrow */}
          <g
            ref={mmPlayerGroupRef}
            transform={`translate(${defaultPlayerMm.x.toFixed(1)} ${defaultPlayerMm.y.toFixed(1)}) rotate(${defaultPlayerMm.deg.toFixed(1)})`}
          >
            <circle cx="0" cy="0" r="10" fill="rgba(218, 254, 50, 0.28)" />
            <polygon
              points="9,0 -6,-6.5 -3,0 -6,6.5"
              fill="#DAFE32"
              stroke="#090D10"
              strokeWidth="1.8"
            />
          </g>
        </svg>
      </div>

      {/* Bottom-Center Flat Subtle Driving Hint (Live Play Only) */}
      {!isReviewShot ? (
        <div className="hud-controls-line" aria-hidden="true">
          WASD / ARROWS DRIVE · SHIFT DRIFT · SPACE NITRO · R RECOVER · C CAMERA · ESC PAUSE
        </div>
      ) : null}

      {/* Bottom-Right 234° Sweep Tachometer & Speedometer */}
      <div className="hud-tacho" aria-label="Speedometer and Tachometer">
        <svg viewBox="0 0 326 290" width="326" height="290" aria-hidden="true">
          {/* Outer faint gauge backing arc */}
          <path
            d={FULL_TACHO_PATH}
            fill="none"
            stroke="rgba(255, 255, 255, 0.16)"
            strokeWidth="7"
          />
          {/* Active RPM Lime Sweep Arc */}
          <path
            ref={tachoArcRef}
            d={FULL_TACHO_PATH}
            fill="none"
            stroke="#DAFE32"
            strokeWidth="7.5"
            strokeDasharray={TACHO_ARC_LENGTH.toFixed(2)}
            strokeDashoffset={initDashOffset.toFixed(2)}
          />
          {/* 48 Radial Ticks + Redline Zone */}
          {ticks.map((tk, idx) => (
            <line
              key={idx}
              x1={tk.x1.toFixed(1)}
              y1={tk.y1.toFixed(1)}
              x2={tk.x2.toFixed(1)}
              y2={tk.y2.toFixed(1)}
              stroke={
                tk.redline
                  ? '#FF5446'
                  : tk.major
                    ? 'rgba(255, 255, 255, 0.92)'
                    : 'rgba(255, 255, 255, 0.38)'
              }
              strokeWidth={tk.major ? '2.8' : '1.6'}
            />
          ))}
        </svg>

        <div className="hud-tacho-readout">
          <div className="hud-gear-box" aria-label="Current Gear">
            <span ref={gearRef}>{initialSnapshot.gear}</span>
          </div>
          <div ref={speedDigitsRef} className="hud-speed-digits" data-testid="hud-speed">
            {initSpeed.value}
          </div>
          <div ref={speedUnitRef} className="hud-speed-unit">
            {initSpeed.unit}
          </div>
        </div>
      </div>

      {/* Mobile Touch Driving Pads */}
      <div className={`hud-touch-controls ${!isReviewShot ? 'live' : ''}`}>
        <div className="touch-cluster-left">
          <button
            type="button"
            className="touch-pad-btn"
            onPointerDown={() => onTouchControl('left', true)}
            onPointerUp={() => onTouchControl('left', false)}
            onPointerCancel={() => onTouchControl('left', false)}
            aria-label="Steer Left"
          >
            <span>◀</span>
          </button>
          <button
            type="button"
            className="touch-pad-btn"
            onPointerDown={() => onTouchControl('right', true)}
            onPointerUp={() => onTouchControl('right', false)}
            onPointerCancel={() => onTouchControl('right', false)}
            aria-label="Steer Right"
          >
            <span>▶</span>
          </button>
          <button
            type="button"
            className="touch-pad-btn"
            onClick={onRecover}
            aria-label="Recover Vehicle"
          >
            <span>RESET</span>
          </button>
        </div>

        <div className="touch-cluster-right">
          <button
            type="button"
            className="touch-pad-btn"
            onPointerDown={() => onTouchControl('drift', true)}
            onPointerUp={() => onTouchControl('drift', false)}
            onPointerCancel={() => onTouchControl('drift', false)}
            aria-label="Drift"
          >
            <span>DRIFT</span>
          </button>
          <button
            type="button"
            className="touch-pad-btn accent-cyan"
            onPointerDown={() => onTouchControl('nitro', true)}
            onPointerUp={() => onTouchControl('nitro', false)}
            onPointerCancel={() => onTouchControl('nitro', false)}
            aria-label="Nitro Boost"
          >
            <span>NITRO</span>
          </button>
          <button
            type="button"
            className="touch-pad-btn"
            onPointerDown={() => onTouchControl('brake', true)}
            onPointerUp={() => onTouchControl('brake', false)}
            onPointerCancel={() => onTouchControl('brake', false)}
            aria-label="Brake"
          >
            <span>BRAKE</span>
          </button>
          <button
            type="button"
            className="touch-pad-btn accent-lime"
            onPointerDown={() => onTouchControl('throttle', true)}
            onPointerUp={() => onTouchControl('throttle', false)}
            onPointerCancel={() => onTouchControl('throttle', false)}
            aria-label="Accelerate"
          >
            <span>GAS</span>
          </button>
        </div>
      </div>
    </div>
  );
});
