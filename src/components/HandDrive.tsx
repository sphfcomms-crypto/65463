import { useEffect, useRef, useState } from 'react';
import type { HandWheel } from '../input/handWheel';
import { openHandCamera } from '../input/handCamera';
import './handDrive.css';

function WheelIcon() {
  return <svg viewBox="0 0 100 100" fill="none" aria-hidden="true">
    <circle cx="50" cy="50" r="43" stroke="currentColor" strokeWidth="8"/>
    <path d="M8 44Q50 30 92 44M50 46V92" stroke="currentColor" strokeWidth="9"/>
    <circle cx="50" cy="47" r="13" fill="#090d10" stroke="currentColor" strokeWidth="5"/>
    <path d="M50 0V15" stroke="#DAFE32" strokeWidth="8"/>
    <path d="M9 34A44 44 0 0 0 9 66M91 34A44 44 0 0 1 91 66" stroke="#4cf6ff" strokeWidth="11"/>
  </svg>;
}

export function HandDriveButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="rl-secondary-btn hand-drive-btn" onClick={onClick}>
    <span className="rl-secondary-btn-inner"><WheelIcon/> HAND DRIVE</span>
  </button>;
}

interface Props {
  wheel: HandWheel;
  driving: boolean;
  resume: boolean;
  onReady: () => void;
  onError: () => void;
  onClose: () => void;
}

export function HandDrive(props: Props) {
  const { wheel, driving, resume, onClose } = props;
  const latest = useRef(props);
  latest.current = props;
  const video = useRef<HTMLVideoElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const dial = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const shutdown = useRef<() => void>(null);
  const [phase, setPhase] = useState<'ask' | 'loading' | 'scan' | 'error'>('ask');
  const [error, setError] = useState('');

  function enable() {
    wheel.reset();
    setPhase('loading');
    shutdown.current = openHandCamera(video.current!, () => setPhase('scan'), result => {
      const wasReady = wheel.ready;
      wheel.observe(result.grips, result.aspect, result.time);
      if (wheel.ready && !wasReady) latest.current.onReady();
      if (latest.current.driving || !dots.current) return;
      Array.from(dots.current.children).forEach((child, i) => {
        const point = result.grips[i], dot = child as HTMLElement;
        dot.hidden = !point;
        if (point) { dot.style.left = point.x * 100 + '%'; dot.style.top = point.y * 100 + '%'; }
      });
      if (message.current) message.current.textContent = wheel.hint;
      if (progress.current) progress.current.style.transform = 'scaleX(' + wheel.progress + ')';
    }, reason => {
      wheel.reset();
      setError(reason);
      setPhase('error');
      latest.current.onError();
    });
  }

  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        shutdown.current?.();
        latest.current.onClose();
      }
    };
    const leave = () => { shutdown.current?.(); latest.current.onClose(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      shutdown.current?.();
      wheel.reset();
    };
  }, [wheel]);

  useEffect(() => {
    if (!driving) return;
    let id = 0, rotation = 0;
    const redraw = () => {
      if (!dial.current || !status.current) return;
      const now = performance.now();
      const lost = wheel.lost(now);
      const degrees = lost ? 0 : Math.round(wheel.angle);
      if (rotation !== degrees) {
        dial.current.style.transform = 'rotate(' + degrees + 'deg)';
        rotation = degrees;
      }
      const label = lost ? 'SHOW HANDS' : wheel.brakeHeld ? 'BRAKE' : 'AUTO GAS';
      if (label !== status.current.textContent) status.current.textContent = label;
      id = requestAnimationFrame(redraw);
    };
    redraw();
    return () => cancelAnimationFrame(id);
  }, [wheel, driving]);

  return <>
    <div className="hand-setup" role="dialog" aria-modal="true" aria-label="Hand Drive" hidden={driving}>
      <section className="hand-panel">
        <div className="hand-frame">
          <div className="hand-view" ref={dots}><i hidden/><i hidden/></div>
          <video autoPlay playsInline muted ref={video} onLoadedMetadata={e => {
            const v = e.currentTarget;
            if (v.videoHeight && v.parentElement) {
              const ratio = v.videoWidth / v.videoHeight;
              v.parentElement.style.setProperty('--feed-ratio', String(ratio));
            }
          }}/>
          {phase !== 'scan' && <div className="hand-art"><WheelIcon/></div>}
          <div className="hand-message" ref={message} role="status">
            {phase === 'scan' ? wheel.hint : phase === 'loading' ? 'Starting camera & tracking…' :
              phase === 'error' ? 'Camera unavailable' : 'Hold at 9 and 3'}
          </div>
          <div className="hand-progress" ref={progress}/>
        </div>
        <div className="hand-instructions">
          <span className="hand-eyebrow">FRONT CAMERA &nbsp; / &nbsp; STEERING</span>
          <h2>HAND <em>DRIVE</em></h2>
          <p>Face the camera. Hold your hands apart and level for one second to {resume ? 'resume' : 'start'}.</p>
          <p><b>TURN</b> Rotate both hands like a wheel.</p>
          <p><b>GAS</b> Keep both hands in view.</p>
          <p><b>BRAKE</b> Bring your hands closer together.</p>
          {phase === 'error' ? <p role="alert" className="hand-error">{error}</p> :
            <small>Video stays on this device. No microphone or recording. Pause to switch off. <a href="/steering/NOTICE.txt" target="_blank" rel="noreferrer">MediaPipe notice</a></small>}
          <div className="hand-actions">
            {(phase === 'ask' || phase === 'error') &&
              <button type="button" autoFocus className="hand-enable" onClick={enable}>
                {phase === 'error' ? 'TRY AGAIN' : 'ENABLE CAMERA'}
              </button>}
            <button type="button" onClick={onClose}>{phase === 'scan' ? 'CAMERA OFF' : 'BACK'}</button>
          </div>
        </div>
      </section>
    </div>
    {driving && <button type="button" className="hand-live" aria-label="Turn off Hand Drive" onClick={onClose}>
      <div ref={dial}><WheelIcon/></div>
      <span ref={status}>AUTO GAS</span>
      <small>OFF ×</small>
    </button>}
  </>;
}
