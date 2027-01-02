import React from 'react';
import { CameraMode } from '../engine/rushlineRenderer';
import { TimeOfDayPreset, WeatherPreset } from '../simulation/weatherSystem';
import { GraphicsTier, PlayerSettings } from '../state/store';

export function PauseModal(props: {
  trackName: string;
  cameraMode: CameraMode;
  ghostEnabled: boolean;
  onHands: () => void;
  onResume: () => void;
  onRestart: () => void;
  onCycleCamera: () => void;
  onToggleGhost: () => void;
  onOpenSettings: () => void;
  onQuitToEvents: () => void;
}) {
  const {
    trackName,
    cameraMode,
    ghostEnabled,
    onResume,
    onRestart,
    onCycleCamera,
    onToggleGhost,
    onOpenSettings,
    onQuitToEvents,
  } = props;

  return (
    <div className="rl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Race Paused">
      <div className="rl-modal-card">
        <div className="rl-modal-kicker">{trackName} · SPRINT</div>
        <h2 className="rl-modal-title">RACE PAUSED</h2>

        <div className="rl-modal-actions">
          <button type="button" className="rl-modal-btn primary" onClick={onResume}>
            <span>RESUME RACE</span>
            <span>ESC</span>
          </button>
          <button type="button" className="rl-modal-btn" aria-label="HAND DRIVE" onClick={props.onHands}>
            <span>HAND DRIVE</span>
            <span>CAMERA</span>
          </button>
          <button type="button" className="rl-modal-btn" onClick={onRestart}>
            <span>RESTART EVENT</span>
            <span>↺</span>
          </button>
          <button type="button" className="rl-modal-btn" onClick={onCycleCamera}>
            <span>CAMERA: {cameraMode.toUpperCase()}</span>
            <span>C</span>
          </button>
          <button type="button" className="rl-modal-btn" onClick={onToggleGhost}>
            <span>GHOST CAR: {ghostEnabled ? 'ON' : 'OFF'}</span>
            <span>◈</span>
          </button>
          <button type="button" className="rl-modal-btn" onClick={onOpenSettings}>
            <span>SETTINGS</span>
            <span>⚙</span>
          </button>
          <button type="button" className="rl-modal-btn" onClick={onQuitToEvents}>
            <span>QUIT TO EVENTS</span>
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal(props: {
  settings: PlayerSettings;
  onUpdate: (patch: Partial<PlayerSettings>) => void;
  onResetSave: () => void;
  onClose: () => void;
}) {
  const { settings, onUpdate, onResetSave, onClose } = props;

  const cycleQuality = () => {
    const order: GraphicsTier[] = ['ultra', 'high', 'medium'];
    const next = order[(order.indexOf(settings.graphicsQuality) + 1) % order.length];
    onUpdate({ graphicsQuality: next });
  };

  const cycleWeather = () => {
    const order: WeatherPreset[] = ['dynamic', 'clear', 'rain', 'storm'];
    const next = order[(order.indexOf(settings.weatherPreset) + 1) % order.length];
    onUpdate({ weatherPreset: next });
  };

  const cycleTod = () => {
    const order: TimeOfDayPreset[] = ['dynamic', 'day', 'sunset', 'night'];
    const next = order[(order.indexOf(settings.todPreset) + 1) % order.length];
    onUpdate({ todPreset: next });
  };

  return (
    <div className="rl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Game Settings">
      <div className="rl-modal-card">
        <div className="rl-modal-kicker">SYSTEM CONFIGURATION</div>
        <h2 className="rl-modal-title">SETTINGS</h2>

        <div className="rl-settings-list">
          <div className="rl-setting-row">
            <span className="rl-setting-lbl">WEATHER CONDITION</span>
            <button type="button" className="rl-toggle-pill" onClick={cycleWeather}>
              <span>{settings.weatherPreset.toUpperCase()}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">TIME OF DAY</span>
            <button type="button" className="rl-toggle-pill" onClick={cycleTod}>
              <span>{settings.todPreset.toUpperCase()}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">GHOST CAR REPLAY</span>
            <button
              type="button"
              className="rl-toggle-pill"
              onClick={() => onUpdate({ ghostEnabled: !settings.ghostEnabled })}
            >
              <span>{settings.ghostEnabled ? 'ENABLED' : 'OFF'}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">SPEED & DISTANCE UNITS</span>
            <button
              type="button"
              className="rl-toggle-pill"
              onClick={() =>
                onUpdate({ units: settings.units === 'metric' ? 'imperial' : 'metric' })
              }
            >
              <span>{settings.units === 'metric' ? 'METRIC (KM/H)' : 'IMPERIAL (MPH)'}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">GRAPHICS QUALITY</span>
            <button type="button" className="rl-toggle-pill" onClick={cycleQuality}>
              <span>{settings.graphicsQuality === 'ultra' ? 'ULTRA HD' : settings.graphicsQuality.toUpperCase()}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">ENGINE & UI AUDIO</span>
            <button
              type="button"
              className="rl-toggle-pill"
              onClick={() => onUpdate({ audioEnabled: !settings.audioEnabled })}
            >
              <span>{settings.audioEnabled ? 'ENABLED' : 'MUTED'}</span>
            </button>
          </div>

          <div className="rl-setting-row">
            <span className="rl-setting-lbl">REDUCED CAMERA MOTION</span>
            <button
              type="button"
              className="rl-toggle-pill"
              onClick={() => onUpdate({ reducedMotion: !settings.reducedMotion })}
            >
              <span>{settings.reducedMotion ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        <div className="rl-modal-actions">
          <button type="button" className="rl-modal-btn" onClick={onResetSave}>
            <span>RESET CAREER PROGRESS</span>
            <span>DEFAULT</span>
          </button>
          <button type="button" className="rl-modal-btn primary" onClick={onClose}>
            <span>CLOSE SETTINGS</span>
            <span>✓</span>
          </button>
        </div>
      </div>
    </div>
  );
}

