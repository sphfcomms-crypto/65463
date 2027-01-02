/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { savedCar, type ModelId } from './data/fleet';
import { computeCarStats, UpgradeKey } from './data/car';
import {
  HudTelemetrySnapshot,
  parseUrlLaunchParams,
  RaceResultsSnapshot,
  ScreenView,
} from './data/reviewShots';
import { getTrackById, TrackId } from './data/tracks';
import { GameStore, PlayerSettings, SaveState } from './state/store';
import { formatGhostDelta } from './simulation/ghostSystem';
import { RaceSession } from './simulation/raceSession';
import { TimeOfDayPreset, WeatherPreset } from './simulation/weatherSystem';
import { RapierPhysicsBridge } from './simulation/rapierBridge';
import { CameraMode, RushlineGraphicsEngine } from './engine/rushlineRenderer';
import { ProceduralAudioEngine } from './audio/synthAudio';
import { HandDrive } from './components/HandDrive';
import { HandWheel } from './input/handWheel';
import { UnifiedInputManager } from './input/inputManager';
import {
  EventSelectScreen,
  GarageScreen,
  StartingGrid,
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
    return 'grid';
  });

  const [model, setModel] = useState<ModelId>(() => (isReviewMode ? 'Furia-R' : savedCar()));
  const countdown = useRef(0);
  const countLabel = useRef<HTMLDivElement>(null);

  const [selectedTrackId, setSelectedTrackId] = useState<TrackId>(() => {
    if (launch.reviewShot) return launch.reviewShot.trackId;
    if (launch.trackOverride) return launch.trackOverride;
    return 'riviera';
  });

  const [selectedUpgrade, setSelectedUpgrade] = useState<UpgradeKey>(
    () => launch.reviewShot?.selectedUpgrade ?? 'engine'
  );
  const [inspectRear, setInspectRear] = useState(false);
  const wheel = useMemo(() => new HandWheel(), []);
  const [hands, setHands] = useState<'off' | 'setup' | 'drive'>('off');
  const openHands = () => {
    inputRef.current?.clearHeldInputs();
    audioRef.current?.playUiClick();
    wheel.reset();
    setHands('setup');
  };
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
    hands,
    isPaused,
    isSettingsOpen,
    isReviewMode,
    saveState,
  });
  runtimeRef.current = {
    view,
    selectedTrackId,
    hands,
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

  // Pausing, switching tabs or leaving a race releases the camera.
  useEffect(() => {
    if (hands === 'drive' && (view !== 'race' || isPaused)) setHands('off');
    if (isPaused || hands === 'setup') inputRef.current?.clearHeldInputs();
  }, [view, hands, isPaused]);

  // Mirror state machine to document.body.dataset.state & classes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (view === 'race') {
      document.body.dataset.state = isPaused || hands === 'setup' ? 'paused' : 'playing';
    } else if (view === 'results') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'title';
    }
    document.body.classList.toggle('review-mode', isReviewMode);
    document.body.classList.toggle('reduced-motion', saveState.settings.reducedMotion);
  }, [view, hands, isPaused, isReviewMode, saveState.settings.reducedMotion]);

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

  const chooseCar = useCallback(
    (id: ModelId) => {
      engineRef.current?.selectCar(id);
      setModel(id);
      if (!isReviewMode) {
        try {
          localStorage.setItem('rushline.car', id);
        } catch {
          /* In-memory selection */
        }
      }
    },
    [isReviewMode]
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

      countdown.current = 3;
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

    let engine: RushlineGraphicsEngine;
    try {
      engine = new RushlineGraphicsEngine(container, model);
    } catch (error) {
      console.error('WebGL startup failed', error);
      document.body.dataset.render = 'error';
      return;
    }
    engineRef.current = engine;
    engine.setQuality(
      runtimeRef.current.saveState.settings.graphicsQuality,
      runtimeRef.current.saveState.settings.reducedMotion
    );

    const rapier = new RapierPhysicsBridge();
    rapierRef.current = rapier;
    // Load Rapier with the first sprint so the launch screen can paint immediately.
    let requestedPhysics = false;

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

    const pauseIfHidden = () => {
      if (document.hidden && runtimeRef.current.view === 'race' && !isReviewMode) setIsPaused(true);
    };
    document.addEventListener('visibilitychange', pauseIfHidden);

    let rafId = 0;
    let softTimeoutId = 0;
    let cancelled = false;
    let lastTimeMs = performance.now();
    const bootTimeMs = lastTimeMs;
    let lastBackdrop = -Infinity;

    // The display clock stays evenly spaced when the browser spends a few
    // extra milliseconds dispatching other callbacks before our frame.
    const tick = (nowMs = performance.now()) => {
      if (cancelled) return;
      const rawDt = (nowMs - lastTimeMs) / 1000;
      lastTimeMs = nowMs;
      const dt = Math.min(0.125, Math.max(0.001, rawDt));
      const cur = runtimeRef.current;
      if (!cur.isPaused && !cur.isSettingsOpen && cur.hands !== 'setup' && !isReviewMode)
        engine.pace(rawDt);
      const elapsedSec = (nowMs - bootTimeMs) / 1000;

      const edges = input.consumeEdges();

      // Global keyboard shortcuts
      if (edges.pausePressed) {
        if (cur.hands === 'setup') {
          setHands('off');
          if (cur.view === 'race') setIsPaused(true);
        } else if (cur.isSettingsOpen) {
          setIsSettingsOpen(false);
        } else if (cur.view === 'race' && !cur.isReviewMode) {
          setIsPaused((p) => !p);
        } else if (cur.view === 'garage' && !cur.isReviewMode) {
          setView('grid');
        } else if (cur.view === 'tuning' || cur.view === 'events') {
          setView('garage');
        }
      }

      if (cur.hands !== 'setup' && !cur.isSettingsOpen && edges.cameraPressed && cur.view === 'race' && !cur.isPaused) {
        const nextMode = engine.cycleCameraMode();
        setCameraMode(nextMode);
      }

      if (
        edges.startConfirmPressed && cur.hands !== 'setup' &&
        !cur.isSettingsOpen &&
        !cur.isReviewMode &&
        (cur.view === 'grid' ||
          cur.view === 'garage' ||
          cur.view === 'events' ||
          cur.view === 'results')
      ) {
        // Only trigger keyboard quick-start when user is not focused on a different button
        const activeEl = document.activeElement;
        const isOtherButton =
          activeEl instanceof HTMLButtonElement && activeEl.dataset.start !== 'true';
        if (!isOtherButton) {
          if (cur.view === 'grid') {
            chooseCar('Veloce-GT');
            audio.playUiClick(true);
            startLiveRace(cur.selectedTrackId);
          } else if (cur.view === 'garage') {
            setView('events');
          } else if (cur.view === 'events') {
            startLiveRace(cur.selectedTrackId);
          } else if (cur.view === 'results') {
            setView('events');
          }
        }
      }

      // Free GPU time for camera setup while a dialog covers the scene. Keep
      // polling input every frame so resuming never inherits a large timestep.
      if ((cur.hands === 'setup' || cur.isPaused || cur.isSettingsOpen) &&
          engine.ready && nowMs - lastBackdrop < 100) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      lastBackdrop = nowMs;
      if (cur.view === 'race') {
        if (cur.isReviewMode && launch.reviewShot?.hudValues) {
          // Deterministic static 3D review render for ?shot=06..08
          engine.drawActiveScene?.();
        } else {
          if (!requestedPhysics) {
            requestedPhysics = true;
            void rapier.init();
          }
          let session = raceSessionRef.current;
          if (!session) {
            session = buildRaceSession(cur.selectedTrackId);
            raceSessionRef.current = session;
            engine.mountRaceWorld(cur.selectedTrackId);
          }

          const realign = cur.hands === 'drive' && wheel.needsAlignment(nowMs);
          if (realign) {
            wheel.reset();
            setHands('setup');
          }
          const frozen = realign || cur.hands === 'setup' || cur.isPaused || cur.isSettingsOpen || !engine.ready;
          if (!frozen && countdown.current > -1) countdown.current -= dt;
          if (countLabel.current) {
            const n = countdown.current;
            countLabel.current.hidden = frozen || n < -0.52;
            const digit = countLabel.current.firstElementChild!;
            const label = n > 0 ? String(Math.ceil(n)) : 'GO';
            if (digit.textContent !== label) digit.textContent = label;
          }
          const pausedNow = frozen || countdown.current > 0;
          const vehInput = pausedNow
            ? { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false, recover: false }
            : input.sampleVehicleInput(
                cur.hands === 'drive' ? wheel.sample(nowMs) : undefined,
                session.player.speedKmh
              );

          if (!pausedNow) {
            const liveStats = computeCarStats(cur.saveState.upgrades);
            session.step(dt, vehInput, liveStats);
            rapier.syncVehicles(session.allVehicles);
          }

          const projections = engine.renderRaceFrame(
            session,
            pausedNow ? 0 : dt,
            elapsedSec,
            countdown.current
          );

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
            : session.ghostPlayer &&
                (session.ghostPlayer.replay.completeRun ||
                  session.ghostDeltaMs !== null ||
                  session.ghostSample?.active)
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
              topSpeedKmh: summary.topSpeedKmh,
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
      document.removeEventListener('visibilitychange', pauseIfHidden);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(softTimeoutId);
      audio.silenceLoops();
      input.unmount();
      rapier.dispose();
      engine.dispose();
    };
  }, [buildRaceSession, launch, startLiveRace, store, wheel]);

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
    view === 'grid'
      ? 'shade-grid'
      : view === 'garage'
        ? 'shade-garage'
        : view === 'tuning'
          ? 'shade-tuning'
          : view === 'events'
            ? 'shade-events'
            : view === 'results'
              ? 'shade-results'
              : 'shade-hud';

  const currentTrack = getTrackById(selectedTrackId);
  const initialHudValues: HudTelemetrySnapshot = launch.reviewShot?.hudValues ?? {
    position: 3,
    totalRacers: 3,
    progressPct: 0,
    nitroPct: 82,
    elapsedMs: 0,
    speedKmh: 0,
    gear: 1,
    rpmNormalized: 0.14,
    opponentMarkers: [],
    playerMinimapPos: currentTrack.minimapPoints[0],
  };

  return (
    <div className="viewport-shell">
      <div className="landscape-notice" aria-live="polite">
        <span>ROTATE DEVICE TO LANDSCAPE FOR RUSHLINE</span>
      </div>

      <div
        className="rushline-stage"
        data-view={view}
        role="application"
        aria-label="RUSHLINE 3D Arcade Racing"
      >
        {/* Isolated WebGL2 3D Viewport Layer */}
        <div ref={canvasMountRef} className="canvas-mount-layer" />

        <div style={{ display: 'contents' }} inert={hands === 'setup'}>
        <div className="loading-strip" role="status">
          LOADING
        </div>
        <div className="asset-error" role="alert">
          <p>The 3D scene could not load. Check your connection and WebGL settings.</p>
          <button onClick={() => window.location.reload()}>RELOAD SCENE</button>
        </div>
        {view === 'grid' && (
          <StartingGrid
            onHands={openHands}
            onGarage={() => {
              audioRef.current?.playUiClick();
              setView('garage');
            }}
            onRace={() => {
              chooseCar('Veloce-GT');
              audioRef.current?.playUiClick(true);
              startLiveRace(selectedTrackId);
            }}
          />
        )}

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
            model={model}
            onChoose={(id) => {
              audioRef.current?.playUiClick();
              chooseCar(id);
            }}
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
            model={model}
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
            onHands={openHands}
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

        {view === 'race' && !isReviewMode && (
          <div className="starting-count" hidden ref={countLabel} aria-live="polite">
            <strong>3</strong>
          </div>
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
              onHands={openHands}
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
        {hands !== 'off' && (
          <HandDrive
            wheel={wheel}
            driving={hands === 'drive'}
            resume={view === 'race'}
            onReady={() => {
              if (hands !== 'setup' || document.hidden) return;
              inputRef.current?.clearHeldInputs();
              setHands('drive');
              if (view === 'race') setIsPaused(false);
              else {
                if (view === 'grid') chooseCar('Veloce-GT');
                startLiveRace(selectedTrackId);
              }
            }}
            onError={() => setHands('setup')}
            onClose={() => {
              if (view === 'race' && hands === 'setup') setIsPaused(true);
              setHands('off');
            }}
          />
        )}
      </div>
    </div>
  );
}
