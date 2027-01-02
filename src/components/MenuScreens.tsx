import { HandDriveButton } from './HandDrive';
import { fleet, variant, type ModelId } from '../data/fleet';
import React, { useState } from 'react';
import {
  CarStats,
  getStatForUpgrade,
  getUpgradeCost,
  statToSegments,
  UPGRADE_SPECS,
  UpgradeKey,
  UpgradeLevels,
  VELARO_FURIA_BASE,
} from '../data/car';
import { getTrackById, TRACKS, TrackId } from '../data/tracks';
import { RaceResultsSnapshot, ScreenView } from '../data/reviewShots';
import {
  formatDistance,
  formatRaceClock,
  formatShortBest,
  formatSpeed,
  SaveState,
} from '../state/store';
import {
  BackArrowIcon,
  BrandChevronMark,
  CheckIcon,
  CountryFlag,
  CreditCoinIcon,
  DoubleChevronIcon,
  EyeCarIcon,
  FlagCheckeredIcon,
  GarageIcon,
  RetryIcon,
  RouteDistanceIcon,
  SettingsGearIcon,
  StarIcon,
  StatMetricIcon,
  StopwatchIcon,
  TrophyIcon,
  WrenchIcon,
} from './Icons';

export function RushlineHeader(props: {
  activeView: ScreenView;
  saveState: SaveState;
  levelProgressRatio: number;
  onNavigate: (view: 'garage' | 'events') => void;
  onOpenSettings: () => void;
}) {
  const { activeView, saveState, levelProgressRatio, onNavigate, onOpenSettings } = props;
  const isGarageTab = activeView === 'garage' || activeView === 'tuning';
  const isEventsTab = activeView === 'events';
  const pct = Math.round(Math.min(1, Math.max(0.08, levelProgressRatio)) * 100);

  return (
    <header className="rl-header">
      <button
        type="button"
        className="rl-brand"
        onClick={() => onNavigate('garage')}
        aria-label="RUSHLINE Home Garage"
      >
        <BrandChevronMark />
        <span className="rl-brand-word">RUSHLINE</span>
      </button>

      <nav className="rl-nav" aria-label="Main Menu">
        <button
          type="button"
          className={`rl-nav-btn ${isGarageTab ? 'active' : ''}`}
          onClick={() => onNavigate('garage')}
        >
          <GarageIcon />
          <span>GARAGE</span>
        </button>
        <button
          type="button"
          className={`rl-nav-btn ${isEventsTab ? 'active' : ''}`}
          onClick={() => onNavigate('events')}
        >
          <FlagCheckeredIcon />
          <span>EVENTS</span>
        </button>
      </nav>

      <div className="rl-profile-cluster">
        <div
          className="rl-credits"
          aria-label={`Credits ${saveState.credits.toLocaleString('en-US')}`}
        >
          <CreditCoinIcon />
          <span className="rl-cr-val">{saveState.credits.toLocaleString('en-US')} CR</span>
        </div>

        <div className="rl-header-sep" aria-hidden="true" />

        <div className="rl-level" aria-label={`Player Level ${saveState.level}`}>
          <TrophyIcon />
          <span className="rl-level-txt">LV {saveState.level}</span>
          <svg
            className="rl-level-bar"
            viewBox="0 0 100 3"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect x="0" y="0" width="100" height="3" fill="rgba(255,255,255,0.22)" />
            <rect x="0" y="0" width={pct} height="3" fill="#DAFE32" />
          </svg>
        </div>

        <button
          type="button"
          className="rl-settings-btn"
          onClick={onOpenSettings}
          aria-label="Open Settings"
        >
          <SettingsGearIcon />
        </button>
      </div>
    </header>
  );
}

export function StartingGrid({ onGarage, onRace, onHands }: { onHands: () => void; onGarage: () => void; onRace: () => void }) {
  return (
    <main className="rl-screen-layer launch" aria-label="Rushline">
      <h1>
        <BrandChevronMark />
        RUSHLINE
      </h1>
      <div className="launch-actions">
        <HandDriveButton onClick={onHands}/>
        <button type="button" className="rl-secondary-btn" onClick={onGarage}>
          <span className="rl-secondary-btn-inner">
            <GarageIcon />
            GARAGE
          </span>
        </button>
        <div className="rl-primary-cta-wrap">
          <span className="rl-cta-slash" aria-hidden="true" />
          <button type="button" className="rl-primary-btn" onClick={onRace}>
            <span className="rl-primary-btn-inner">
              QUICK RACE
              <DoubleChevronIcon />
            </span>
          </button>
        </div>
      </div>
    </main>
  );
}

export function GarageScreen(props: {
  model: ModelId;
  onChoose: (id: ModelId) => void;
  stats: CarStats;
  saveState: SaveState;
  inspectRear: boolean;
  onOpenTuning: () => void;
  onToggleViewCar: () => void;
  onGoToRace: () => void;
}) {
  const { stats, saveState, inspectRear, onOpenTuning, onToggleViewCar, onGoToRace } = props;
  const selected = variant(props.model);
  const speedFmt = formatSpeed(stats.topSpeedKmh, saveState.settings.units);

  const statRows: Array<{
    key: UpgradeKey;
    label: string;
    icon: 'speed' | 'accel' | 'handling' | 'nitro';
    displayNum: number;
    unit?: string;
    rawForSegments: number;
  }> = [
    {
      key: 'engine',
      label: 'TOP SPEED',
      icon: 'speed',
      displayNum: speedFmt.value,
      unit: speedFmt.unit,
      rawForSegments: stats.topSpeedKmh,
    },
    {
      key: 'gearbox',
      label: 'ACCELERATION',
      icon: 'accel',
      displayNum: stats.acceleration,
      rawForSegments: stats.acceleration,
    },
    {
      key: 'tires',
      label: 'HANDLING',
      icon: 'handling',
      displayNum: stats.handling,
      rawForSegments: stats.handling,
    },
    {
      key: 'nitro',
      label: 'NITRO',
      icon: 'nitro',
      displayNum: stats.nitro,
      rawForSegments: stats.nitro,
    },
  ];

  return (
    <main className="rl-screen-layer" aria-label="Garage Showroom">
      <div className="garage-origin">
        <CountryFlag country={VELARO_FURIA_BASE.flag} />
        <span className="garage-make">{VELARO_FURIA_BASE.make}</span>
      </div>

      <h1 className="garage-model" style={selected.model.length > 6 ? { fontSize: 78 } : undefined}>
        {selected.model} <span className="accent-r">{selected.grade}</span>
      </h1>

      <div className="garage-class-row">
        <div className="rl-class-badge" aria-label={`Class ${stats.classLetter}`}>
          <span>{stats.classLetter}</span>
        </div>
        <span className="rl-pi-num" data-testid="car-pi-value">
          {stats.performanceIndex}
        </span>
        <div className="rl-class-sep" aria-hidden="true" />
        <div className="rl-stars" aria-label={`${stats.starsFilled} of ${stats.starsTotal} stars`}>
          {Array.from({ length: stats.starsTotal }).map((_, idx) => (
            <StarIcon key={idx} filled={idx < stats.starsFilled} />
          ))}
        </div>
      </div>

      <section className="garage-stats" aria-label="Vehicle Performance Specs">
        {statRows.map((row) => {
          const filledCount = statToSegments(row.key, row.rawForSegments);
          return (
            <div key={row.key} className="stat-block">
              <div className="stat-head">
                <div className="stat-label-wrap">
                  <StatMetricIcon kind={row.icon} />
                  <span className="stat-label">{row.label}</span>
                </div>
                <span className="stat-val">
                  {row.displayNum}
                  {row.unit ? <small> {row.unit}</small> : null}
                </span>
              </div>
              <div className="stat-segments" aria-hidden="true">
                {Array.from({ length: 10 }).map((_, segIdx) => (
                  <span
                    key={segIdx}
                    className={`stat-seg ${segIdx < filledCount ? `filled seg-${segIdx}` : ''}`}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <div className="fleet-selector" aria-label="Choose car">
        {fleet.map((car) => (
          <button
            type="button"
            key={car.id}
            aria-label={car.model + ' ' + car.grade}
            title={car.model + ' ' + car.grade}
            aria-pressed={props.model === car.id}
            onClick={() => props.onChoose(car.id)}
          >
            <span style={{ backgroundColor: car.paint }} />
          </button>
        ))}
      </div>
      <div className="rl-secondary-group">
        <button type="button" className="rl-secondary-btn" onClick={onOpenTuning}>
          <span className="rl-secondary-btn-inner">
            <WrenchIcon />
            <span>TUNING</span>
          </span>
        </button>
        <button
          type="button"
          className="rl-secondary-btn"
          onClick={onToggleViewCar}
          aria-pressed={inspectRear}
        >
          <span className="rl-secondary-btn-inner">
            <EyeCarIcon />
            <span>{inspectRear ? 'FRONT VIEW' : 'VIEW CAR'}</span>
          </span>
        </button>
      </div>

      <div className="rl-primary-cta-wrap">
        <span className="rl-cta-slash" aria-hidden="true" />
        <button type="button" className="rl-primary-btn" data-start="true" onClick={onGoToRace}>
          <span className="rl-primary-btn-inner">
            <span>RACE</span>
            <DoubleChevronIcon />
          </span>
        </button>
      </div>
    </main>
  );
}

export function TuningScreen(props: {
  model: ModelId;
  stats: CarStats;
  upgrades: UpgradeLevels;
  credits: number;
  units: SaveState['settings']['units'];
  selectedUpgrade: UpgradeKey;
  onSelectUpgrade: (key: UpgradeKey) => void;
  onInstallUpgrade: (key: UpgradeKey) => void;
  onBack: () => void;
}) {
  const {
    stats,
    upgrades,
    credits,
    units,
    selectedUpgrade,
    onSelectUpgrade,
    onInstallUpgrade,
    onBack,
  } = props;

  const activeStage = upgrades[selectedUpgrade];
  const activeCost = getUpgradeCost(selectedUpgrade, activeStage);
  const canAfford = activeCost !== null && credits >= activeCost;

  return (
    <main className="rl-screen-layer" aria-label="Vehicle Upgrades and Tuning">
      <div className="tuning-panel">
        <div className="tuning-car-line">
          <div className="rl-class-badge">
            <span>{stats.classLetter}</span>
          </div>
          <span className="tuning-car-name">
            {VELARO_FURIA_BASE.make} {variant(props.model).model} {variant(props.model).grade}
          </span>
        </div>

        <h1 className="tuning-heading">TUNING</h1>

        <div className="tuning-rows" role="listbox" aria-label="Upgrade Categories">
          {UPGRADE_SPECS.map((spec) => {
            const stage = upgrades[spec.key];
            const curRaw = getStatForUpgrade(stats, spec.key);
            const isMax = stage >= spec.maxStage;
            const nextRaw = isMax ? curRaw : curRaw + spec.stepDelta;

            const curDisplay = spec.isSpeedUnit
              ? formatSpeed(curRaw, units)
              : { value: curRaw, unit: '' };
            const nextDisplay = spec.isSpeedUnit
              ? formatSpeed(nextRaw, units)
              : { value: nextRaw, unit: '' };

            const isSelected = selectedUpgrade === spec.key;

            return (
              <button
                key={spec.key}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`tuning-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectUpgrade(spec.key)}
              >
                <div className="tuning-row-left">
                  <StatMetricIcon kind={spec.icon} />
                  <div>
                    <div className="tuning-part-name">{spec.name}</div>
                    <div className="tuning-pips" aria-label={`Stage ${stage} of ${spec.maxStage}`}>
                      {Array.from({ length: spec.maxStage }).map((_, pIdx) => (
                        <span key={pIdx} className={`tuning-pip ${pIdx < stage ? 'active' : ''}`} />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="tuning-row-right">
                  <span className="tuning-stat-lbl">{spec.statLabel}</span>
                  <div className="tuning-stat-preview">
                    <span>
                      {curDisplay.value}
                      {curDisplay.unit ? <span className="unit">{curDisplay.unit}</span> : null}
                    </span>
                    {!isMax ? (
                      <>
                        <span className="arrow" aria-hidden="true">
                          →
                        </span>
                        <span className="next-val">
                          {nextDisplay.value}
                          {nextDisplay.unit ? (
                            <span className="unit">{nextDisplay.unit}</span>
                          ) : null}
                        </span>
                      </>
                    ) : (
                      <span className="next-val">MAX</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rl-primary-cta-wrap left-docked">
        <span className="rl-cta-slash" aria-hidden="true" />
        <button
          type="button"
          className="rl-primary-btn wide-install"
          disabled={!canAfford}
          onClick={() => onInstallUpgrade(selectedUpgrade)}
        >
          <span className="rl-primary-btn-inner">
            {activeCost === null ? (
              <span>STAGE MAXED</span>
            ) : (
              <span>INSTALL · {activeCost.toLocaleString('en-US')} CR</span>
            )}
          </span>
        </button>
      </div>

      <div className="rl-secondary-group right-docked">
        <button type="button" className="rl-secondary-btn" onClick={onBack}>
          <span className="rl-secondary-btn-inner">
            <BackArrowIcon />
            <span>BACK</span>
          </span>
        </button>
      </div>
    </main>
  );
}

export function EventSelectScreen(props: {
  selectedTrackId: TrackId;
  saveState: SaveState;
  isReviewMode?: boolean;
  hasGhostReplay?: boolean;
  onSelectTrack: (id: TrackId) => void;
  onCycleWeather?: () => void;
  onCycleTod?: () => void;
  onToggleGhost?: () => void;
  onHands: () => void;
  onStartRace: () => void;
}) {
  const {
    selectedTrackId,
    saveState,
    isReviewMode = false,
    hasGhostReplay = false,
    onSelectTrack,
    onCycleWeather,
    onCycleTod,
    onToggleGhost,
    onStartRace,
  } = props;
  const track = getTrackById(selectedTrackId);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const bestTimeMs = saveState.bestTimesMs[track.id];
  const ghostTimeMs = saveState.ghostTimesMs[track.id];

  const ghostStatusText = !saveState.settings.ghostEnabled
    ? 'OFF'
    : ghostTimeMs !== undefined
      ? `PB ${formatShortBest(ghostTimeMs)}`
      : hasGhostReplay
        ? 'RUN READY'
        : 'REC RUN';

  return (
    <main className="rl-screen-layer" aria-label="World Series Event Selection">
      <div className="event-hero">
        <div className="event-series-kicker">
          <span className="event-slashes" aria-hidden="true">
            <i />
            <i />
          </span>
          <span>WORLD SERIES</span>
          <span className="sep">·</span>
          <span>EVENT {track.seriesIndex}/03</span>
        </div>

        <h1 className="event-title">
          <span className="line-1">{track.titleLines[0]}</span>
          <span className="line-2">{track.titleLines[1]}</span>
        </h1>

        <div className="event-meta-row">
          <span className="event-meta-item">
            <CountryFlag country={track.flag} />
            <span>{track.country}</span>
          </span>
          <span className="event-meta-div" aria-hidden="true" />
          <span className="event-meta-item">
            <FlagCheckeredIcon className="meta-ico" />
            <span>{track.modeLabel}</span>
          </span>
          <span className="event-meta-div" aria-hidden="true" />
          <span className="event-meta-item">
            <RouteDistanceIcon className="meta-ico" />
            <span>{formatDistance(track.distanceKm, saveState.settings.units)}</span>
          </span>
        </div>

        <div className="event-rewards-row">
          <div className="event-stat-col">
            <span className="event-stat-kicker">REWARD</span>
            <span className="event-stat-val">
              <CreditCoinIcon />
              <span>{track.rewardCr.toLocaleString('en-US')} CR</span>
            </span>
          </div>

          <div className="event-stat-col">
            <span className="event-stat-kicker">REPUTATION</span>
            <span className="event-stat-val">
              <TrophyIcon />
              <span>+{track.rewardXp} XP</span>
            </span>
          </div>

          <div className="event-stat-col">
            <span className="event-stat-kicker">BEST TIME</span>
            <span className="event-stat-val">
              <StopwatchIcon />
              <span>{formatShortBest(bestTimeMs)}</span>
            </span>
          </div>
        </div>

        {!isReviewMode ? (
          <div className="event-conditions-bar" aria-label="Race Environment and Ghost Controls">
            <button
              type="button"
              className="event-cond-btn"
              onClick={onCycleWeather}
              aria-label={`Weather Condition ${saveState.settings.weatherPreset}`}
            >
              <span className="event-cond-inner">
                <span className="cond-kicker">WEATHER</span>
                <span className="cond-val">{saveState.settings.weatherPreset.toUpperCase()}</span>
              </span>
            </button>

            <button
              type="button"
              className="event-cond-btn"
              onClick={onCycleTod}
              aria-label={`Time of Day ${saveState.settings.todPreset}`}
            >
              <span className="event-cond-inner">
                <span className="cond-kicker">TIME</span>
                <span className="cond-val">{saveState.settings.todPreset.toUpperCase()}</span>
              </span>
            </button>

            <button
              type="button"
              className={`event-cond-btn ghost-btn ${saveState.settings.ghostEnabled ? 'ghost-on' : ''}`}
              onClick={onToggleGhost}
              aria-pressed={saveState.settings.ghostEnabled}
              aria-label={`Ghost Car ${ghostStatusText}`}
            >
              <span className="event-cond-inner">
                <span className="cond-kicker">GHOST</span>
                <span className="cond-val">{ghostStatusText}</span>
              </span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="event-thumbs" role="tablist" aria-label="Select Race Track">
        {TRACKS.map((item) => {
          const isActive = item.id === selectedTrackId;
          const isCompleted = Boolean(saveState.completedTracks[item.id]);
          const imgFailed = Boolean(brokenImages[item.id]);

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`event-thumb-card ${isActive ? 'active' : ''} fallback-${item.id}`}
              onClick={() => onSelectTrack(item.id)}
            >
              {!imgFailed ? (
                <img
                  src={item.thumbnailUrl}
                  alt={`${item.name} sprint circuit preview`}
                  referrerPolicy="no-referrer"
                  className="event-thumb-img"
                  onError={() =>
                    setBrokenImages((prev) => ({
                      ...prev,
                      [item.id]: true,
                    }))
                  }
                />
              ) : null}
              <div className="event-thumb-shade" />
              <span className="event-thumb-num">{item.seriesIndex}</span>
              <span className="event-thumb-name">{item.name}</span>
              {isCompleted ? (
                <span className="event-thumb-check" aria-label="Completed">
                  <CheckIcon />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {!isReviewMode && <div className="event-wheel"><HandDriveButton onClick={props.onHands}/></div>}
      <div className="rl-primary-cta-wrap">
        <span className="rl-cta-slash" aria-hidden="true" />
        <button type="button" className="rl-primary-btn" data-start="true" onClick={onStartRace}>
          <span className="rl-primary-btn-inner">
            <span>START RACE</span>
            <DoubleChevronIcon />
          </span>
        </button>
      </div>
    </main>
  );
}

export function ResultsScreen(props: {
  result: RaceResultsSnapshot;
  units: SaveState['settings']['units'];
  onContinue: () => void;
  onRetry: () => void;
  onGarage: () => void;
}) {
  const { result, units, onContinue, onRetry, onGarage } = props;
  const track = getTrackById(result.trackId);
  const topSpd = formatSpeed(result.topSpeedKmh, units);

  const ordinal = result.place === 1 ? 'ST' : result.place === 2 ? 'ND' : 'RD';
  const outcomeTitle =
    result.place === 1 ? 'VICTORY' : result.place === 2 ? 'PODIUM FINISH' : 'RACE COMPLETE';

  return (
    <main className="rl-screen-layer" aria-label="Race Results and Rewards">
      {result.isPersonalBest ? (
        <div className="results-top-badge" aria-label="New Personal Best">
          <span className="results-top-badge-inner">
            <TrophyIcon />
            <span>PERSONAL BEST</span>
          </span>
        </div>
      ) : null}

      <div className="results-column">
        <div className="results-kicker">
          <span className="event-slashes" aria-hidden="true">
            <i />
            <i />
          </span>
          <span>{track.name}</span>
          <span className="sep">·</span>
          <span>{track.modeLabel}</span>
        </div>

        <div className="results-place" aria-label={`${result.place}${ordinal} Place`}>
          <span className="results-place-num">{result.place}</span>
          <span className="results-place-ord">{ordinal}</span>
        </div>

        <h1 className="results-outcome">{outcomeTitle}</h1>

        <div className="results-table">
          <div className="results-row">
            <span className="results-row-lbl">
              <StopwatchIcon />
              <span>RACE TIME</span>
            </span>
            <span className="results-row-val">{formatRaceClock(result.raceTimeMs)}</span>
          </div>

          <div className="results-row">
            <span className="results-row-lbl">
              <StatMetricIcon kind="speed" />
              <span>TOP SPEED</span>
            </span>
            <span className="results-row-val">
              {topSpd.value} {topSpd.unit}
            </span>
          </div>
        </div>

        <div className="results-payouts">
          <span className="results-payout-item">
            <CreditCoinIcon />
            <span>+{result.rewardCr.toLocaleString('en-US')} CR</span>
          </span>
          <span className="results-payout-item results-xp-tag">
            <TrophyIcon />
            <span>+{result.rewardXp} XP</span>
          </span>
        </div>

        {result.ghostSaved ? (
          <div className="results-ghost-saved" data-testid="results-ghost-saved">
            <span>GHOST REPLAY SAVED FOR NEXT RUN</span>
          </div>
        ) : null}
      </div>

      <div className="rl-primary-cta-wrap left-docked">
        <span className="rl-cta-slash" aria-hidden="true" />
        <button type="button" className="rl-primary-btn" data-start="true" onClick={onContinue}>
          <span className="rl-primary-btn-inner">
            <span>CONTINUE</span>
            <DoubleChevronIcon />
          </span>
        </button>
      </div>

      <div className="rl-secondary-group right-docked">
        <button type="button" className="rl-secondary-btn" onClick={onRetry}>
          <span className="rl-secondary-btn-inner">
            <RetryIcon />
            <span>RETRY</span>
          </span>
        </button>
        <button type="button" className="rl-secondary-btn" onClick={onGarage}>
          <span className="rl-secondary-btn-inner">
            <GarageIcon />
            <span>GARAGE</span>
          </span>
        </button>
      </div>
    </main>
  );
}
