/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeCarStats, UpgradeKey } from './data/car';
import {
  HudTelemetrySnapshot,
  parseUrlLaunchParams,
  RaceResultsSnapshot,
  ScreenView,
  SHARED_REVIEW_HUD,
} from './data/reviewShots';
import { getTrackById, TrackId } from './data/tracks';
import { GameStore, PlayerSettings, SaveState } from './state/store';
import { formatGhostDelta } from './simulation/ghostSystem';
import { RaceSession } from './simulation/raceSession';
import { TimeOfDayPreset, WeatherPreset } from './simulation/weatherSystem';
import { RapierPhysicsBridge } from './simulation/rapierBridge';
import { CameraMode, RushlineGraphicsEngine } from './engine/rushlineRenderer';
import { ProceduralAudioEngine } from './audio/synthAudio';
import { UnifiedInputManager } from './input/inputManager';
import {
  EventSelectScreen,
  GarageScreen,
  ResultsScreen,
  RushlineHeader,
  TuningScreen,
} from './components/MenuScreens';
import { RaceHud, RaceHudHandle } from './components/RaceHud';
import { PauseModal, SettingsModal } from './components/Modals';

export default function App() {
  const launch = useMemo(
    () => parseUrlLaunchParams(typeof window !== 'undefined' ? window.location.search : ''),
    []
  );

  const isReviewMode = launch.reviewShot !== null;
  const store = useMemo(() => new GameStore(!isReviewMode), [isReviewMode]);
  const [saveState, setSaveState] = useState<SaveState>(() => store.getState());

  const [view, setView] = useState<ScreenView>(() => {
    if (launch.reviewShot) return launch.reviewShot.view;
    if (launch.autostart) return 'race';
    return 'garage';
  });

  const [selectedTrackId, setSelectedTrackId] = useState<TrackId>(() => {
    if (launch.reviewShot) return launch.reviewShot.trackId;
    if (launch.trackOverride) return launch.trackOverride;
    return 'riviera';
  });

  const [selectedUpgrade, setSelectedUpgrade] = useState<UpgradeKey>(
    () => launch.reviewShot?.selectedUpgrade ?? 'engine'
  );
  const [inspectRear, setInspectRear] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');

  const [resultsSnapshot, setResultsSnapshot] = useState<RaceResultsSnapshot>(() => {
    if (launch.reviewShot?.resultsValues) {
      return launch.reviewShot.resultsValues;
    }
    return {
      trackId: 'riviera',
      place: 1,
      isPersonalBest: true,
      raceTimeMs: 28616,
      topSpeedKmh: 368,
      rewardCr: 8500,
      rewardXp: 350,
    };
  });

  const canvasMountRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<RaceHudHandle>(null);

  const engineRef = useRef<RushlineGraphicsEngine | null>(null);
  const rapierRef = useRef<RapierPhysicsBridge | null>(null);
  const raceSessionRef = useRef<RaceSession | null>(null);
  const inputRef = useRef<UnifiedInputManager | null>(null);
  const audioRef = useRef<ProceduralAudioEngine | null>(null);

  // Mutable state ref read by the 60 FPS loop without tearing down WebGL
  const runtimeRef = useRef({
    view,
    selectedTrackId,
    isPaused,
    isSettingsOpen,
    isReviewMode,
    saveState,
  });
  runtimeRef.current = {
    view,
    selectedTrackId,
    isPaused,
    isSettingsOpen,
    isReviewMode,
    saveState,
  };

  const carStats = useMemo(() => computeCarStats(saveState.upgrades), [saveState.upgrades]);

  // Subscribe to persistent GameStore
  useEffect(() => {
    return store.subscribe((next) => setSaveState(next));
  }, [store]);

  // Mirror state machine to document.body.dataset.state & classes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (view === 'race') {
      document.body.dataset.state = isPaused ? 'paused' : 'playing';
    } else if (view === 'results') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'title';
    }
    document.body.classList.toggle('review-mode', isReviewMode);
    document.body.classList.toggle('reduced-motion', saveState.settings.reducedMotion);
  }, [view, isPaused, isReviewMode, saveState.settings.reducedMotion]);

  // Uniform 1920x1080 Stage Scaling (min(vw/1920, vh/1080))
  useEffect(() => {
    const updateScale = () => {
      const vw = window.innerWidth || 1920;
      const vh = window.innerHeight || 1080;
      const scale = Math.min(vw / 1920, vh / 1080);
      document.documentElement.style.setProperty('--stage-scale', scale.toFixed(5));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const buildRaceSession = useCallback(
    (trackIdToRun: TrackId) => {
      const trackDef = getTrackById(trackIdToRun);
      const stNow = store.getState();
      const statsNow = computeCarStats(stNow.upgrades);
      const weatherPreset = launch.weatherOverride ?? stNow.settings.weatherPreset;
      const todPreset = launch.todOverride ?? stNow.settings.todPreset;
      const existingGhost = store.getGhostReplay(trackIdToRun);
      return new RaceSession(trackDef, statsNow, {
        weatherPreset,
        todPreset,
        existingGhost,
        ghostEnabled: stNow.settings.ghostEnabled,
      });
    },
    [launch.todOverride, launch.weatherOverride, store]
  );

  const startLiveRace = useCallback(
    (trackIdToRun: TrackId) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      // If restarting mid-race before any PB ghost exists, persist the partial run so the player immediately races their ghost!
      const prevSession = raceSessionRef.current;
      if (prevSession && prevSession.track.id === trackIdToRun) {
        const partialGhost = prevSession.exportPartialGhostIfEligible();
        if (partialGhost) {
          store.saveGhostReplay(trackIdToRun, partialGhost);
        }
      }

      inputRef.current?.clearHeldInputs();
      rapierRef.current?.reset();

      const session = buildRaceSession(trackIdToRun);
      raceSessionRef.current = session;
      engineRef.current?.mountRaceWorld(trackIdToRun);

      setSelectedTrackId(trackIdToRun);
      setIsPaused(false);
      setIsSettingsOpen(false);
      setView('race');
    },
    [buildRaceSession, store]
  );

  // Mount WebGL2 Graphics Engine, Rapier3D WASM Bridge, Audio & Game Loop ONCE
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new RushlineGraphicsEngine(container);
    engineRef.current = engine;
    engine.setQuality(
      runtimeRef.current.saveState.settings.graphicsQuality,
      runtimeRef.current.saveState.settings.reducedMotion
    );

    const rapier = new RapierPhysicsBridge();
    rapierRef.current = rapier;
    void rapier.init();

    const input = new UnifiedInputManager();
    input.mount();
    inputRef.current = input;

    const audio = new ProceduralAudioEngine();
    audio.setEnabled(runtimeRef.current.saveState.settings.audioEnabled);
    audioRef.current = audio;

    // Initialize session if ?autostart=1 or deterministic review shot
    if (launch.reviewShot && launch.reviewShot.view === 'race') {
      engine.poseDeterministicHudReview(launch.reviewShot.trackId);
    } else if (launch.autostart) {
      if (launch.weatherOverride || launch.todOverride) {
        store.updateSettings({
          ...(launch.weatherOverride ? { weatherPreset: launch.weatherOverride } : {}),
          ...(launch.todOverride ? { todPreset: launch.todOverride } : {}),
        });
      }
      const tid = runtimeRef.current.selectedTrackId;
      raceSessionRef.current = buildRaceSession(tid);
      engine.mountRaceWorld(tid);
    } else {
      // Snap initial camera immediately on first frame
      engine.renderMenuFrame(
        runtimeRef.current.view,
        runtimeRef.current.selectedTrackId,
        0.016,
        0,
        true
      );
    }

    let rafId = 0;
    let softTimeoutId = 0;
    let cancelled = false;
    let lastTimeMs = performance.now();
    const bootTimeMs = lastTimeMs;

    const tick = () => {
      if (cancelled) return;
      const nowMs = performance.now();
      const rawDt = (nowMs - lastTimeMs) / 1000;
      lastTimeMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      const elapsedSec = (nowMs - bootTimeMs) / 1000;

      const cur = runtimeRef.current;
      const edges = input.consumeEdges();

      // Global keyboard shortcuts
      if (edges.pausePressed) {
        if (cur.isSettingsOpen) {
          setIsSettingsOpen(false);
        } else if (cur.view === 'race' && !cur.isReviewMode) {
          setIsPaused((p) => !p);
        } else if (cur.view === 'tuning') {
          setView('garage');
        }
      }

      if (edges.cameraPressed && cur.view === 'race' && !cur.isPaused) {
        const nextMode = engine.cycleCameraMode();
        setCameraMode(nextMode);
      }

      if (
        edges.startConfirmPressed &&
        !cur.isSettingsOpen &&
        !cur.isReviewMode &&
        (cur.view === 'garage' || cur.view === 'events' || cur.view === 'results')
      ) {
        // Only trigger keyboard quick-start when user is not focused on a different button
        const activeEl = document.activeElement;
        const isOtherButton =
          activeEl instanceof HTMLButtonElement && activeEl.dataset.start !== 'true';
        if (!isOtherButton) {
          if (cur.view === 'garage') {
            setView('events');
          } else if (cur.view === 'events') {
            startLiveRace(cur.selectedTrackId);
          } else if (cur.view === 'results') {
            setView('events');
          }
        }
      }

      if (cur.view === 'race') {
        if (cur.isReviewMode && launch.reviewShot?.hudValues) {
          // Deterministic static 3D review render for ?shot=06..08
          engine.drawActiveScene?.();
        } else {
          let session = raceSessionRef.current;
          if (!session) {
            session = buildRaceSession(cur.selectedTrackId);
            raceSessionRef.current = session;
            engine.mountRaceWorld(cur.selectedTrackId);
          }

          const pausedNow = cur.isPaused || cur.isSettingsOpen;
          const vehInput = pausedNow
            ? { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false, recover: false }
            : input.sampleVehicleInput();

          if (!pausedNow) {
            const liveStats = computeCarStats(cur.saveState.upgrades);
            session.step(dt, vehInput, liveStats);
            rapier.syncVehicles(session.allVehicles);
          }

          const projections = engine.renderRaceFrame(session, pausedNow ? 0.001 : dt, elapsedSec);

          audio.updateRaceTelemetry({
            active: !pausedNow && !session.finished,
            rpm: session.player.rpm,
            gear: session.player.gear,
            throttle: vehInput.throttle,
            skidding: session.player.wheels[2].skidding && session.player.speedKmh > 30,
            nitroActive: session.player.nitroActive,
            impact: session.player.impactIntensity,
            rainIntensity: session.weatherState.rainIntensity,
          });

          // Update DOM-ref HUD at 60 FPS without React re-renders
          const playerMm = session.spline.sampleMinimapProgress(session.player.progressRatio);
          const opp0Mm = session.spline.sampleMinimapProgress(
            session.rivals[0].vehicle.progressRatio
          );
          const opp1Mm = session.spline.sampleMinimapProgress(
            session.rivals[1].vehicle.progressRatio
          );

          let ghostMinimapPos: [number, number] | null = null;
          if (session.ghostSample && session.ghostSample.active) {
            const gMm = session.spline.sampleMinimapProgress(session.ghostSample.progressRatio);
            ghostMinimapPos = [gMm.x, gMm.y];
          }

          const ghostMode: 'off' | 'rec' | 'replay' = !session.ghostEnabled
            ? 'off'
            : session.ghostPlayer
              ? 'replay'
              : 'rec';

          hudRef.current?.updateTelemetry({
            position: session.getPlayerRank(),
            totalRacers: 3,
            progressPct: Math.min(100, Math.floor(session.player.progressRatio * 100)),
            nitroPct: session.player.nitroAmount,
            elapsedMs: session.elapsedMs,
            speedKmh: session.player.speedKmh,
            gear: session.player.gear,
            rpmNormalized: session.player.rpmNormalized,
            playerMinimapPos: [playerMm.x, playerMm.y],
            playerMinimapAngleDeg: playerMm.angleDeg,
            minimapOpponents: [
              [opp0Mm.x, opp0Mm.y],
              [opp1Mm.x, opp1Mm.y],
            ],
            opponentMarkers: projections.rivalMarkers,
            conditionLabel: session.weatherState.conditionLabel,
            gripPct: session.weatherState.gripPct,
            ghostMode,
            ghostDeltaText: formatGhostDelta(session.ghostDeltaMs),
            ghostAhead: (session.ghostDeltaMs ?? 0) <= 0,
            ghostMinimapPos,
            ghostMarker: projections.ghostMarker,
          });

          // Transition cleanly to 09 Results screen upon crossing finish line
          if (session.finished && session.finishSummary) {
            const summary = session.finishSummary;
            const trackDef = session.track;
            const rewardOutcome = store.recordRaceFinish(
              trackDef.id,
              summary.elapsedMs,
              trackDef.rewardCr,
              trackDef.rewardXp,
              summary.place,
              summary.recordedGhost
            );
            audio.silenceLoops();
            audio.playVictoryFanfare();

            setResultsSnapshot({
              trackId: trackDef.id,
              place: summary.place,
              isPersonalBest: rewardOutcome.isPersonalBest,
              raceTimeMs: summary.elapsedMs,
              topSpeedKmh: Math.max(240, summary.topSpeedKmh),
              rewardCr: rewardOutcome.grantedCr,
              rewardXp: rewardOutcome.grantedXp,
              ghostSaved: rewardOutcome.ghostSaved,
            });
            raceSessionRef.current = null;
            setView('results');
          }
        }
      } else {
        audio.silenceLoops();
        engine.renderMenuFrame(
          cur.view,
          cur.selectedTrackId,
          dt,
          elapsedSec,
          cur.isReviewMode,
          cur.isReviewMode
            ? undefined
            : {
                weatherPreset: cur.saveState.settings.weatherPreset,
                todPreset: cur.saveState.settings.todPreset,
              }
        );
      }

      if (engine.isSoftwareGl) {
        softTimeoutId = engine.afterSoftwareDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (engine.isSoftwareGl) {
      // Initial synchronous paint already done; schedule paced software loop
      softTimeoutId = engine.afterSoftwareDraw(tick);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(softTimeoutId);
      audio.silenceLoops();
      input.unmount();
      rapier.dispose();
      engine.dispose();
    };
  }, [buildRaceSession, launch, startLiveRace, store]);

  // Propagate settings updates to graphics, active race session & audio engines
  const handleUpdateSettings = (patch: Partial<PlayerSettings>) => {
    store.updateSettings(patch);
    const next = store.getState().settings;
    engineRef.current?.setQuality(next.graphicsQuality, next.reducedMotion);
    audioRef.current?.setEnabled(next.audioEnabled);
    if (raceSessionRef.current) {
      if (patch.weatherPreset !== undefined || patch.todPreset !== undefined) {
        raceSessionRef.current.weather.setPresets(next.weatherPreset, next.todPreset);
      }
      if (patch.ghostEnabled !== undefined) {
        raceSessionRef.current.setGhostEnabled(next.ghostEnabled);
      }
    }
    audioRef.current?.playUiClick();
  };

  const handleCycleWeather = () => {
    const order: WeatherPreset[] = ['dynamic', 'clear', 'rain', 'storm'];
    const curW = saveState.settings.weatherPreset;
    handleUpdateSettings({ weatherPreset: order[(order.indexOf(curW) + 1) % order.length] });
  };

  const handleCycleTod = () => {
    const order: TimeOfDayPreset[] = ['dynamic', 'day', 'sunset', 'night'];
    const curT = saveState.settings.todPreset;
    handleUpdateSettings({ todPreset: order[(order.indexOf(curT) + 1) % order.length] });
  };

  const handleToggleGhost = () => {
    handleUpdateSettings({ ghostEnabled: !saveState.settings.ghostEnabled });
  };

  const shadeClass =
    view === 'garage'
      ? 'shade-garage'
      : view === 'tuning'
        ? 'shade-tuning'
        : view === 'events'
          ? 'shade-events'
          : view === 'results'
            ? 'shade-results'
            : 'shade-hud';

  const currentTrack = getTrackById(selectedTrackId);
  const initialHudValues: HudTelemetrySnapshot =
    launch.reviewShot?.hudValues ?? SHARED_REVIEW_HUD;

  return (
    <div className="viewport-shell">
      <div className="landscape-notice" aria-live="polite">
        <span>ROTATE DEVICE TO LANDSCAPE FOR RUSHLINE</span>
      </div>

      <div className="rushline-stage" role="application" aria-label="RUSHLINE 3D Arcade Racing">
        {/* Isolated WebGL2 3D Viewport Layer */}
        <div ref={canvasMountRef} className="canvas-mount-layer" />

        {/* Measured Edge-Shading Contrast Scrim */}
        <div className={`shade-overlay ${shadeClass}`} />

        {/* Shared Top Navigation Header on Garage, Tuning & Event Selection */}
        {(view === 'garage' || view === 'tuning' || view === 'events') && (
          <RushlineHeader
            activeView={view}
            saveState={saveState}
            levelProgressRatio={store.getLevelProgressRatio()}
            onNavigate={(dest) => {
              audioRef.current?.playUiClick();
              setView(dest);
            }}
            onOpenSettings={() => {
              audioRef.current?.playUiClick();
              setIsSettingsOpen(true);
            }}
          />
        )}

        {/* 01 · Garage Screen */}
        {view === 'garage' && (
          <GarageScreen
            stats={carStats}
            saveState={saveState}
            inspectRear={inspectRear}
            onOpenTuning={() => {
              audioRef.current?.playUiClick();
              setView('tuning');
            }}
            onToggleViewCar={() => {
              audioRef.current?.playUiClick();
              const rear = engineRef.current?.toggleGarageCarAngle() ?? false;
              setInspectRear(rear);
            }}
            onGoToRace={() => {
              audioRef.current?.playUiClick(true);
              setView('events');
            }}
          />
        )}

        {/* 02 · Vehicle Upgrades & Tuning Screen */}
        {view === 'tuning' && (
          <TuningScreen
            stats={carStats}
            upgrades={saveState.upgrades}
            credits={saveState.credits}
            units={saveState.settings.units}
            selectedUpgrade={selectedUpgrade}
            onSelectUpgrade={(key) => {
              audioRef.current?.playUiClick();
              setSelectedUpgrade(key);
            }}
            onInstallUpgrade={(key) => {
              const ok = store.installUpgrade(key);
              if (ok) {
                audioRef.current?.playUpgradeInstall();
              }
            }}
            onBack={() => {
              audioRef.current?.playUiClick();
              setView('garage');
            }}
          />
        )}

        {/* 03–05 · World Series Event Selection Screen */}
        {view === 'events' && (
          <EventSelectScreen
            selectedTrackId={selectedTrackId}
            saveState={saveState}
            isReviewMode={isReviewMode}
            hasGhostReplay={store.getGhostReplay(selectedTrackId) !== null}
            onSelectTrack={(id) => {
              audioRef.current?.playUiClick();
              setSelectedTrackId(id);
            }}
            onCycleWeather={handleCycleWeather}
            onCycleTod={handleCycleTod}
            onToggleGhost={handleToggleGhost}
            onStartRace={() => {
              audioRef.current?.playUiClick(true);
              startLiveRace(selectedTrackId);
            }}
          />
        )}

        {/* 06–08 · Live 3D Gameplay & Race HUD */}
        {view === 'race' && (
          <RaceHud
            ref={hudRef}
            track={currentTrack}
            units={saveState.settings.units}
            initialSnapshot={initialHudValues}
            isReviewShot={isReviewMode}
            onPause={() => {
              audioRef.current?.playUiClick();
              setIsPaused(true);
            }}
            onTouchControl={(ctrl, pressed) => {
              inputRef.current?.setTouchControl(ctrl, pressed);
            }}
            onRecover={() => {
              inputRef.current?.triggerRecover();
            }}
            onCycleCamera={() => {
              const nextMode = engineRef.current?.cycleCameraMode() ?? 'chase';
              setCameraMode(nextMode);
            }}
          />
        )}

        {/* 09 · Race Results & Rewards Screen */}
        {view === 'results' && (
          <ResultsScreen
            result={resultsSnapshot}
            units={saveState.settings.units}
            onContinue={() => {
              audioRef.current?.playUiClick(true);
              setView('events');
            }}
            onRetry={() => {
              audioRef.current?.playUiClick(true);
              startLiveRace(resultsSnapshot.trackId);
            }}
            onGarage={() => {
              audioRef.current?.playUiClick();
              setView('garage');
            }}
          />
        )}

        {/* Pause & Settings Modal Layer */}
        <div className={`modal-layer ${isPaused || isSettingsOpen ? 'open' : ''}`}>
          {isSettingsOpen ? (
            <SettingsModal
              settings={saveState.settings}
              onUpdate={handleUpdateSettings}
              onResetSave={() => {
                store.resetProgress();
                audioRef.current?.playUiClick();
              }}
              onClose={() => {
                audioRef.current?.playUiClick();
                setIsSettingsOpen(false);
              }}
            />
          ) : isPaused && view === 'race' ? (
            <PauseModal
              trackName={currentTrack.name}
              cameraMode={cameraMode}
              ghostEnabled={saveState.settings.ghostEnabled}
              onResume={() => {
                audioRef.current?.playUiClick();
                setIsPaused(false);
              }}
              onRestart={() => {
                audioRef.current?.playUiClick(true);
                startLiveRace(selectedTrackId);
              }}
              onCycleCamera={() => {
                audioRef.current?.playUiClick();
                const next = engineRef.current?.cycleCameraMode() ?? 'chase';
                setCameraMode(next);
              }}
              onToggleGhost={handleToggleGhost}
              onOpenSettings={() => {
                audioRef.current?.playUiClick();
                setIsSettingsOpen(true);
              }}
              onQuitToEvents={() => {
                const prev = raceSessionRef.current;
                if (prev) {
                  const partial = prev.exportPartialGhostIfEligible();
                  if (partial) store.saveGhostReplay(prev.track.id, partial);
                }
                raceSessionRef.current = null;
                audioRef.current?.playUiClick();
                audioRef.current?.silenceLoops();
                setIsPaused(false);
                setView('events');
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
