import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ShelterCanvasHandle } from '../game/renderer/ShelterCanvas.tsx';
import type { ContainerMenuRequest, SceneHoverLabel, SceneStationState } from '../game/renderer/shelterScene.ts';
import { useGameStore } from '../game/store/useGameStore.ts';
import { SITES } from '../game/data/sites.ts';
import { UI_ASSETS, travelerSpriteSrc, type TerraceStage } from '../game/data/media.ts';
import type { TravelerPose } from '../game/data/media.ts';
import { RESOURCE_MAP } from '../game/data/resources.ts';
import { getSceneConfig } from '../game/data/scenes/index.ts';
import { MENDING_PERKS } from '../game/data/recipes.ts';
import type { StationId } from '../game/data/scenes/types.ts';
import {
  canUpgradeTerraceStage,
  nextTerraceStageCost,
  stationTierConfig,
  terraceStageChecklist,
} from '../game/engine/stations.ts';
import { unplacedStations } from '../game/engine/buildSlots.ts';
import { readStoredTerraceState } from '../game/engine/terraceState.ts';
import {
  playClaim,
  playClick,
  playHover,
  playLocked,
  playWaterChime,
  setWeatherAmbience,
  startSiteAmbience,
} from '../game/audio/soundEngine.ts';
import { WEATHER_INFO } from '../game/data/modes.ts';
import type { ResourceId } from '../game/types/game.ts';
import PropActionMenu, { ContainerActionMenu, SlotBuildMenu, type StationMenuAction } from './PropActionMenu.tsx';
import StationPopover, { type PopoverStation } from './StationPopover.tsx';
import VitalityDialHud from './VitalityDialHud.tsx';
import { formatRewardCallout, POUCH_RESOURCE_IDS } from '../game/engine/rewardCallouts.ts';
import ElevatorPanelModal from './ElevatorPanelModal.tsx';
import MaterialPouch from './MaterialPouch.tsx';
import FloatingRewards, { type FloatingCallout } from './FloatingRewards.tsx';
import type { BuildingFloorId } from '../game/data/floors.ts';
import { stagePointToPx, type StagePoint, type StageRect } from '../game/engine/stageFit.ts';
import { useHudStageFrame, useViewport } from './useViewport.ts';
import StageTooltipPill from './StageTooltipPill.tsx';

export interface ShelterScreenProps {
  onBackToTitle: () => void;
  /** Ride the old lift from the rooftop to a floor picked on the elevator panel */
  onRide?: (to: BuildingFloorId) => void;
  /** Fired once the Pixi rooftop stage finishes revealing its painted backdrop */
  onSceneReady?: () => void;
}

/** Soft loudness for the in-shelter ambience bed */
const SHELTER_AMBIENCE_LEVEL = 0.55;

interface TimelapseBeat {
  pose: Extract<TravelerPose, 'search' | 'fix' | 'reach' | 'walk'>;
  x: string;
  y: string;
  delay: string;
  flip: boolean;
}

const STAGE_RESTORE_COPY: Readonly<Record<2 | 3 | 4, {
  caption: string;
  sub: string;
  callout: string;
  noticeTitle: string;
  noticeBody: string;
}>> = {
  2: {
    caption: 'The rubble is gone. The concrete breathes again.',
    sub: 'Rainwater Barrel unlocked by the stairwell · Floor 2 reachable by lift',
    callout: 'Floor 2 Unlocked in Elevator!',
    noticeTitle: 'Stage 2 · Terrace Restored & Floor 2 Open',
    noticeBody: 'The rubble is cleared. Rainwater Barrel is ready by the stairwell, and the elevator reaches Floor 2.',
  },
  3: {
    caption: 'Soil finds sun. Smoke drifts warm above clean brick.',
    sub: 'Herb Plantation & Cooking Grill unlocked · Floor 3 reachable by lift',
    callout: 'Floor 3 Unlocked in Elevator!',
    noticeTitle: 'Stage 3 · Garden, Grill & Floor 3 Open',
    noticeBody: 'Herb Plantation & Cooking Grill are unlocked on the terrace, and Floor 3 is now reachable by elevator.',
  },
  4: {
    caption: 'Fresh timber meets the open air. Your rooftop workshop awaits.',
    sub: 'Crafting Workbench & Sewing Kit unlocked · Hearth Kitchen & Floor 4 reachable by lift',
    callout: 'Floor 4 Unlocked in Elevator!',
    noticeTitle: 'Stage 4 · Workshop, Sewing & Floor 4 Open',
    noticeBody: 'Crafting Workbench, Sewing Kit, and Hearth Kitchen are unlocked, and the elevator reaches Floor 4.',
  },
};

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Generates 9 brisk task beats cycling across pulling weeds (`search`), repairing shelter/hearth (`fix`),
 * rummaging cartons/crates (`search`), and tending the barrel/garden/workbench (`reach`) with short `walk` steps.
 */
function buildTimelapseBeats(targetStage: 2 | 3 | 4): TimelapseBeat[] {
  const weedSpots = [
    { x: '35%', y: '62%', flip: false },
    { x: '61%', y: '69%', flip: true },
    { x: '43%', y: '79%', flip: false },
    { x: '68%', y: '59%', flip: true },
  ] as const;
  const craftSpots = [
    { x: '24%', y: '74%', flip: true },
    { x: '49%', y: '75%', flip: false },
    { x: '27%', y: '72%', flip: false },
  ] as const;
  const crateSpots = [
    { x: '56%', y: '79%', flip: false },
    { x: '71%', y: '67%', flip: true },
  ] as const;
  const tendSpots: readonly { x: string; y: string; flip: boolean }[] = targetStage >= 4
    ? [
        { x: '21%', y: '78%', flip: true },
        { x: '34%', y: '63%', flip: false },
        { x: '85%', y: '79%', flip: false },
      ]
    : targetStage >= 3
      ? [
          { x: '85%', y: '79%', flip: false },
          { x: '77%', y: '69%', flip: true },
        ]
      : [
          { x: '78%', y: '69%', flip: false },
          { x: '25%', y: '74%', flip: true },
        ];
  const walks = [
    { x: '39%', y: '71%', flip: false },
    { x: '58%', y: '71%', flip: true },
    { x: '66%', y: '75%', flip: false },
  ] as const;

  const taskPools = [
    () => ({ pose: 'search' as const, ...pickRandom(weedSpots) }),
    () => ({ pose: 'fix' as const, ...pickRandom(craftSpots) }),
    () => ({ pose: 'search' as const, ...pickRandom(crateSpots) }),
    () => ({ pose: 'reach' as const, ...pickRandom(tendSpots) }),
  ];

  const beats: TimelapseBeat[] = [];
  for (let i = 0; i < 9; i++) {
    const step = i === 2 || i === 6
      ? { pose: 'walk' as const, ...pickRandom(walks) }
      : pickRandom(taskPools)();
    beats.push({
      ...step,
      delay: `${i * 380}ms`,
    });
  }
  return beats;
}

/* PixiJS and the scene code load on demand (kept out of the main bundle; usually warmed during the arrival / lift ride) */
const ShelterCanvas = lazy(() => import('../game/renderer/ShelterCanvas.tsx'));

/** The same lantern emblem the canvas shows while its stage decodes */
function SceneLoader() {
  return (
    <div className="ows-scene-loader" aria-hidden="true">
      <img src={UI_ASSETS.logoEmblem} alt="" width={72} height={72} draggable={false} />
    </div>
  );
}

export default function ShelterScreen({ onBackToTitle, onRide, onSceneReady }: ShelterScreenProps) {
  const chosenSite = useGameStore((s) => s.chosenSite);
  const day = useGameStore((s) => s.day);
  const dayPhase = useGameStore((s) => s.dayPhase);
  const weather = useGameStore((s) => s.weather);
  const resources = useGameStore((s) => s.resources);
  const reduceMotion = useGameStore((s) => s.reduceMotion);
  const travelerGender = useGameStore((s) => s.travelerGender);
  const pushNotice = useGameStore((s) => s.pushNotice);

  const prevResourcesRef = useRef(resources);
  const prevStationStateRef = useRef<SceneStationState | null>(null);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const calloutSeqRef = useRef(0);
  const canvasRef = useRef<ShelterCanvasHandle>(null);
  /* Null until the scene reports its restored station state */
  const [stationState, setStationState] = useState<SceneStationState | null>(null);
  /* Menu anchors are stage points, placed with the live stage so they stay on their prop through resizes */
  const [popover, setPopover] = useState<{ station: PopoverStation; anchor: StagePoint } | null>(null);
  const [propMenu, setPropMenu] = useState<{ stationId: StationId; anchor: StagePoint } | null>(null);
  const [slotMenu, setSlotMenu] = useState<{ slotId: string; anchor: StagePoint } | null>(null);
  const [containerMenu, setContainerMenu] = useState<ContainerMenuRequest | null>(null);
  const [stage, setStage] = useState<StageRect | null>(null);
  const { w: viewW, h: viewH } = useViewport();
  useHudStageFrame(stage);
  const [hoverLabel, setHoverLabel] = useState<SceneHoverLabel | null>(null);
  const [elevatorOpen, setElevatorOpen] = useState(false);
  const [restoreHoverOpen, setRestoreHoverOpen] = useState(false);
  const [restorePinnedOpen, setRestorePinnedOpen] = useState(false);
  const restoreChecklistOpen = restoreHoverOpen || restorePinnedOpen;
  const restoreWrapRef = useRef<HTMLDivElement>(null);
  const [restoringStage, setRestoringStage] = useState<'idle' | 'glow' | 'reveal'>('idle');
  const [restoringTarget, setRestoringTarget] = useState<2 | 3 | 4>(2);
  const [timelapseBeats, setTimelapseBeats] = useState<TimelapseBeat[]>([]);
  const restoreTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const enqueueCallout = useCallback((text: string, tone: 'reward' | 'build' = 'reward', y = 24) => {
    if (!text) return;
    const id = ++calloutSeqRef.current;
    setCallouts((curr) => [...curr, { id, text, tone, x: 50, y }]);
    setTimeout(() => {
      setCallouts((curr) => curr.filter((c) => c.id !== id));
    }, 1500);
  }, []);

  const stations = useMemo(() => getSceneConfig(chosenSite)?.stations ?? [], [chosenSite]);

  /* Float upward callouts whenever materials arrive or a station/perk completes */
  useEffect(() => {
    const prev = prevResourcesRef.current;
    if (resources === prev) return;
    prevResourcesRef.current = resources;
    const gained: Partial<Record<ResourceId, number>> = {};
    let hasGain = false;
    for (const id of POUCH_RESOURCE_IDS) {
      const diff = resources[id] - prev[id];
      if (diff > 0) {
        gained[id] = diff;
        hasGain = true;
      }
    }
    if (hasGain) enqueueCallout(formatRewardCallout(gained), 'reward', 22);
  }, [resources, enqueueCallout]);

  useEffect(() => {
    if (!stationState) return;
    const prev = prevStationStateRef.current;
    prevStationStateRef.current = stationState;
    if (!prev) return;
    for (const st of stations) {
      const nextTier = stationState.tiers[st.id];
      const prevTier = prev.tiers[st.id];
      if (nextTier > prevTier) {
        const cfg = stationTierConfig(st, nextTier);
        if (cfg) {
          enqueueCallout(`${prevTier === 0 ? 'Built' : 'Upgraded'} ${cfg.name}!`, 'build', 28);
        }
      }
    }
    if (stationState.perks.length > prev.perks.length) {
      const newPerkId = stationState.perks.find((id) => !prev.perks.includes(id));
      const perk = MENDING_PERKS.find((p) => p.id === newPerkId);
      if (perk) enqueueCallout(`${perk.icon} ${perk.name}`, 'build', 28);
    }
  }, [stationState, stations, enqueueCallout]);

  const closePopover = useCallback(() => setPopover(null), []);
  const openPopover = useCallback((station: PopoverStation, anchor: StagePoint) => {
    setPropMenu(null);
    setSlotMenu(null);
    setContainerMenu(null);
    setRestoreHoverOpen(false);
    setRestorePinnedOpen(false);
    setPopover({ station, anchor });
  }, []);

  const closePropMenu = useCallback(() => setPropMenu(null), []);
  const openPropMenu = useCallback((stationId: StationId, anchor: StagePoint) => {
    setPopover(null);
    setSlotMenu(null);
    setContainerMenu(null);
    setRestoreHoverOpen(false);
    setRestorePinnedOpen(false);
    setPropMenu({ stationId, anchor });
  }, []);

  const closeSlotMenu = useCallback(() => setSlotMenu(null), []);
  const openSlotMenu = useCallback((slotId: string, anchor: StagePoint) => {
    setPopover(null);
    setPropMenu(null);
    setContainerMenu(null);
    setRestoreHoverOpen(false);
    setRestorePinnedOpen(false);
    setSlotMenu({ slotId, anchor });
  }, []);

  const closeContainerMenu = useCallback(() => setContainerMenu(null), []);
  const openContainerMenu = useCallback((menu: ContainerMenuRequest) => {
    setPopover(null);
    setPropMenu(null);
    setSlotMenu(null);
    setRestoreHoverOpen(false);
    setRestorePinnedOpen(false);
    setContainerMenu(menu);
  }, []);

  const handlePropAction = useCallback((stationId: string, action: StationMenuAction) => {
    return canvasRef.current?.performStationAction(stationId, action) ?? false;
  }, []);

  const handleContainerAction = useCallback((hotspotId: string, action: 'search' | 'clean' | 'chop') => {
    return canvasRef.current?.performContainerAction(hotspotId, action) ?? false;
  }, []);

  useEffect(() => {
    return () => {
      restoreTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    if (!restorePinnedOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (restoreWrapRef.current && !restoreWrapRef.current.contains(e.target as Node)) {
        setRestorePinnedOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRestorePinnedOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [restorePinnedOpen]);

  useEffect(() => {
    if (!stationState?.movingShelter) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') canvasRef.current?.cancelMoveShelter();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stationState?.movingShelter]);

  /*
   * The traveler reached the stairwell/lift door: open the floor panel. Returning
   * false lets the scene unlock, so cancelling the panel leaves them free to roam.
   */
  const handleDoor = useCallback(
    (doorId: string) => {
      if (doorId !== 'stairwell-door' || !onRide) return false;
      setPopover(null);
      setPropMenu(null);
      setSlotMenu(null);
      setContainerMenu(null);
      setRestoreHoverOpen(false);
      setRestorePinnedOpen(false);
      setElevatorOpen(true);
      return false;
    },
    [onRide],
  );
  const closeElevator = useCallback(() => setElevatorOpen(false), []);

  /* Soft shelter soundscape while on this screen */
  useEffect(() => {
    startSiteAmbience(chosenSite, false, SHELTER_AMBIENCE_LEVEL);
    return () => startSiteAmbience(null);
  }, [chosenSite]);

  /* Rain patter / wind gusts over the open rooftop; silent indoors (this screen unmounts downstairs) */
  const outdoorWeather = chosenSite === 'terrace' ? weather : 'clear';
  useEffect(() => {
    setWeatherAmbience(outdoorWeather);
  }, [outdoorWeather]);
  useEffect(() => () => setWeatherAmbience(null), []);

  /* Real-time 3-phase clock (1s steps; pauses when tab is hidden or settings open) */
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      useGameStore.getState().tickDayCycle(1);
    }, 1000);
    return () => {
      window.clearInterval(id);
      useGameStore.getState()._save();
    };
  }, []);

  const siteName = SITES.find((s) => s.id === chosenSite)?.name ?? 'your shelter';
  const popoverStation = popover ? stations.find((s) => s.id === popover.station) : undefined;
  const popoverTitle =
    popoverStation && stationState
      ? (stationTierConfig(popoverStation, stationState.tiers[popoverStation.id])?.name ?? '')
      : '';
  const menuStation = propMenu ? stations.find((s) => s.id === propMenu.stationId) : undefined;
  /* What an empty slot can still host: every assignable station not yet placed anywhere */
  const slotChoices = stationState
    ? unplacedStations(stationState.slots).flatMap((id) => stations.filter((s) => s.assignableId === id))
    : [];
  /* Stage 1 -> 2, Stage 2 -> 3, and Stage 3 -> 4 restoration readiness & gentle trigger */
  const currentStage = stationState?.terraceStage ?? readStoredTerraceState()?.terraceStage ?? 1;
  const nextRestoreTarget: 2 | 3 | 4 | null =
    currentStage === 1 ? 2 : currentStage === 2 ? 3 : currentStage === 3 ? 4 : null;
  const restoreChecklist = useMemo(() => {
    if (
      !stationState ||
      chosenSite !== 'terrace' ||
      (stationState.terraceStage !== 1 && stationState.terraceStage !== 2 && stationState.terraceStage !== 3)
    ) {
      return [];
    }
    const stored = readStoredTerraceState();
    return terraceStageChecklist(
      {
        terraceStage: stationState.terraceStage,
        shelterTier: stationState.tiers.shelter,
        firepitTier: stationState.tiers.firepit,
        barrelTier: stationState.tiers.barrel,
        planterTier: stationState.tiers.planter,
        grillTier: stationState.tiers.grill,
        day,
        completedEverSpots: stored?.completedEverSpots ?? [],
        spawns: stored?.spawns ?? null,
        clearedWeeds: stored?.clearedWeeds ?? [],
        searchedBoxes: stored?.searchedBoxes ?? [],
      },
      resources,
    );
  }, [chosenSite, stationState, day, resources]);

  const restoreReady = useMemo(() => {
    if (
      !stationState ||
      chosenSite !== 'terrace' ||
      (stationState.terraceStage !== 1 && stationState.terraceStage !== 2 && stationState.terraceStage !== 3)
    ) {
      return false;
    }
    const stored = readStoredTerraceState();
    return canUpgradeTerraceStage(
      {
        terraceStage: stationState.terraceStage,
        shelterTier: stationState.tiers.shelter,
        firepitTier: stationState.tiers.firepit,
        barrelTier: stationState.tiers.barrel,
        planterTier: stationState.tiers.planter,
        grillTier: stationState.tiers.grill,
        day,
        completedEverSpots: stored?.completedEverSpots ?? [],
        spawns: stored?.spawns ?? null,
        clearedWeeds: stored?.clearedWeeds ?? [],
        searchedBoxes: stored?.searchedBoxes ?? [],
      },
      resources,
    );
  }, [chosenSite, stationState, day, resources]);

  const restoreCost = nextTerraceStageCost(currentStage as TerraceStage);
  const restoreCostEntries = restoreCost
    ? (Object.entries(restoreCost) as [ResourceId, number][]).filter(([, n]) => n > 0)
    : [];

  const handleRestoreTerrace = useCallback(() => {
    if (restoringStage !== 'idle' || !stationState || !nextRestoreTarget) return;
    if (!restoreReady) {
      playLocked();
      setRestorePinnedOpen((pinned) => !pinned);
      return;
    }
    const targetStage = nextRestoreTarget;
    const copy = STAGE_RESTORE_COPY[targetStage];
    setPopover(null);
    setPropMenu(null);
    setSlotMenu(null);
    setContainerMenu(null);
    setRestoreHoverOpen(false);
    setRestorePinnedOpen(false);
    setRestoringTarget(targetStage);
    setTimelapseBeats(buildTimelapseBeats(targetStage));
    canvasRef.current?.setTravelerHiddenForCutscene(true);
    setRestoringStage('glow');
    playClaim();

    const timers = restoreTimersRef.current;
    timers.forEach(clearTimeout);
    restoreTimersRef.current = [];
    const swapAt = reduceMotion ? 320 : 1900;
    const revealAt = reduceMotion ? 920 : 3400;
    const doneAt = reduceMotion ? 1180 : 4000;

    restoreTimersRef.current.push(
      setTimeout(() => {
        const ok = canvasRef.current?.restoreTerraceStage(targetStage) ?? false;
        if (ok) {
          useGameStore.getState().setWeather('clear');
          canvasRef.current?.settleByFirepitReading();
          playWaterChime();
        }
      }, swapAt),
      setTimeout(() => {
        canvasRef.current?.setTravelerHiddenForCutscene(false);
        setRestoringStage('reveal');
      }, revealAt),
      setTimeout(() => {
        setRestoringStage('idle');
        enqueueCallout(copy.callout, 'build', 28);
        pushNotice({
          icon: '🛎️',
          title: copy.noticeTitle,
          body: copy.noticeBody,
          tone: 'unlock',
        });
      }, doneAt),
    );
  }, [restoringStage, stationState, nextRestoreTarget, restoreReady, reduceMotion, enqueueCallout, pushNotice]);

  const toPx = (p: StagePoint) => (stage ? stagePointToPx(stage, p) : { x: 0, y: 0 });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Top-left Back + Title cluster */}
      <header className="ows-hud-header" data-hud-top="">
        <button
          type="button"
          onClick={() => {
            playClick();
            onBackToTitle();
          }}
          onMouseEnter={playHover}
          className="ows-pill"
          title="Return to the title screen (progress is saved)"
        >
          ← Title
        </button>
        <img
          className="ows-shelter-emblem"
          src={UI_ASSETS.logoEmblem}
          alt=""
          width={26}
          height={26}
          draggable={false}
          style={{ flexShrink: 0, filter: 'drop-shadow(0 2px 5px rgba(48, 38, 30, 0.45))' }}
        />
        <span className="ows-hud-place ows-shelter-name">
          {siteName}
        </span>
        {/* Today's weather and what it does on the rooftop (hover / focus) */}
        <span
          className="ows-sky-chip"
          tabIndex={0}
          aria-label={`Weather: ${WEATHER_INFO[outdoorWeather].label} — ${WEATHER_INFO[outdoorWeather].hint}`}
        >
          <span aria-hidden="true">{WEATHER_INFO[outdoorWeather].emoji}</span>
          <span className="ows-sky-chip__label">{WEATHER_INFO[outdoorWeather].label}</span>
          <span className="ows-pouch-tooltip ows-sky-chip__tooltip" role="tooltip">
            {WEATHER_INFO[outdoorWeather].hint}
          </span>
        </span>
      </header>

      {/* Enlarged, horizontally centered Found Materials Pouch with instant hover tooltips */}
      <MaterialPouch variant="rooftop" />
      <FloatingRewards callouts={callouts} />

      {/* Stage 1 & Stage 2 milestone prompt: gentle antique-brass Restore Terrace button + checklist */}
      {chosenSite === 'terrace' && nextRestoreTarget && stationState && restoringStage === 'idle' && (
        <div
          ref={restoreWrapRef}
          className="ows-restore-wrap"
          onMouseEnter={() => setRestoreHoverOpen(true)}
          onMouseLeave={() => setRestoreHoverOpen(false)}
        >
          <button
            type="button"
            className={`ows-pill ows-restore-btn ${restoreReady ? 'ows-restore-btn--ready' : ''}`}
            aria-expanded={restoreChecklistOpen}
            aria-describedby="ows-restore-checklist"
            onMouseEnter={playHover}
            onFocus={() => setRestoreHoverOpen(true)}
            onBlur={() => setRestoreHoverOpen(false)}
            onClick={handleRestoreTerrace}
          >
            <span aria-hidden="true">✨</span>
            <span>Restore Terrace</span>
            {restoreReady && <span className="ows-restore-btn__badge">Ready</span>}
          </button>

          <div
            id="ows-restore-checklist"
            className={`ows-restore-checklist ${restoreChecklistOpen ? 'ows-restore-checklist--open' : ''}`}
            role="tooltip"
          >
            <p className="ows-restore-checklist__title">
              {currentStage === 1
                ? 'Clear the rooftop rubble'
                : currentStage === 2
                  ? 'Restore terrace · Stage 3'
                  : 'Restore terrace · Stage 4'}
            </p>
            <ul className="ows-restore-checklist__list">
              {restoreChecklist.map((item) => (
                <li key={item.id} className={item.done ? 'ows-restore-item--done' : 'ows-restore-item--pending'}>
                  <span aria-hidden="true">{item.done ? '✓' : '○'}</span>
                  <span>
                    {item.label}
                    {item.detail ? ` (${item.detail})` : ''}
                  </span>
                </li>
              ))}
            </ul>
            {restoreCostEntries.length > 0 && (
              <p className="ows-restore-checklist__cost">
                Cost:{' '}
                {restoreCostEntries.map(([id, n], idx) => (
                  <span key={id}>
                    {idx > 0 ? ' · ' : ''}
                    {n} {RESOURCE_MAP[id]?.emoji ?? id}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Interactive PixiJS canvas (full viewport) */}
      <main style={{ position: 'relative', flex: 1, minHeight: 0, background: '#3a2d22' }}>
        <Suspense fallback={<SceneLoader />}>
        <ShelterCanvas
          ref={canvasRef}
          focusedHotspotId={containerMenu?.hotspotId ?? null}
          onStationStateChange={setStationState}
          onStationOpen={openPopover}
          onStationMenuOpen={openPropMenu}
          onSlotMenuOpen={openSlotMenu}
          onContainerMenuOpen={openContainerMenu}
          onDoor={handleDoor}
          onStageChange={setStage}
          onHoverLabelChange={setHoverLabel}
          onReady={onSceneReady}
        />
        </Suspense>

        {hoverLabel && !popover && !propMenu && !slotMenu && !containerMenu && !elevatorOpen && restoringStage === 'idle' && (
          <StageTooltipPill
            text={hoverLabel.text}
            anchorX={hoverLabel.x}
            anchorTopY={hoverLabel.y}
            anchorBottomY={hoverLabel.bottomY}
            viewW={viewW}
            viewH={viewH}
            className="ows-stage-tooltip"
          />
        )}

        {containerMenu && stage && stationState && (
          <ContainerActionMenu
            key={`${containerMenu.hotspotId}-${containerMenu.action}`}
            menu={containerMenu}
            anchor={toPx(containerMenu.anchor)}
            busy={stationState.pending !== null}
            onConfirm={handleContainerAction}
            onClose={closeContainerMenu}
          />
        )}

        {slotMenu && stage && stationState && slotChoices.length > 0 && (
          <SlotBuildMenu
            key={`${slotMenu.slotId}-${slotMenu.anchor.x}-${slotMenu.anchor.y}`}
            stations={slotChoices}
            anchor={toPx(slotMenu.anchor)}
            resources={resources}
            busy={stationState.pending !== null}
            onPick={(stationId) => canvasRef.current?.buildInSlot(slotMenu.slotId, stationId) ?? false}
            onClose={closeSlotMenu}
          />
        )}

        {propMenu && stage && menuStation && stationState && (
          <PropActionMenu
            key={`${propMenu.stationId}-${propMenu.anchor.x}-${propMenu.anchor.y}`}
            station={menuStation}
            anchor={toPx(propMenu.anchor)}
            dayPhase={dayPhase}
            weather={outdoorWeather}
            stationState={stationState}
            resources={resources}
            onAction={handlePropAction}
            onClose={closePropMenu}
          />
        )}

        {popover && stage && stationState && (
          <StationPopover
            key={`${popover.station}-${popover.anchor.x}-${popover.anchor.y}`}
            station={popover.station}
            anchor={toPx(popover.anchor)}
            title={popoverTitle}
            stationState={stationState}
            resources={resources}
            onCook={(id) => canvasRef.current?.cook(id) ?? { ok: false, message: 'Not ready yet' }}
            onCraft={(id) => canvasRef.current?.craftPerk(id) ?? { ok: false, message: 'Not ready yet' }}
            onClose={closePopover}
          />
        )}
      </main>

      <VitalityDialHud />

      {elevatorOpen && onRide && (
        <ElevatorPanelModal
          current="R"
          terraceStage={currentStage}
          onSelect={(to) => {
            setElevatorOpen(false);
            onRide(to);
          }}
          onClose={closeElevator}
        />
      )}

      {restoringStage !== 'idle' && (
        <div
          className={`ows-stage-restore-cutscene ows-stage-restore-cutscene--${restoringStage}`}
          role="status"
          aria-live="polite"
        >
          <div className="ows-timelapse-sky" aria-hidden="true" />
          {!reduceMotion && (
            <div className="ows-timelapse-stage" aria-hidden="true">
              {timelapseBeats.map((beat, i) => (
                <div
                  key={i}
                  className="ows-timelapse-beat"
                  style={{
                    left: beat.x,
                    top: beat.y,
                    animationDelay: beat.delay,
                  }}
                >
                  <span className="ows-timelapse-dust" style={{ animationDelay: beat.delay }} />
                  <img
                    src={travelerSpriteSrc(travelerGender, beat.pose)}
                    alt=""
                    width={96}
                    height={150}
                    draggable={false}
                    className={`ows-timelapse-sprite${beat.flip ? ' ows-timelapse-sprite--flip' : ''}`}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="ows-stage-restore-cutscene__card">
            <p className="ows-stage-restore-cutscene__caption">
              {STAGE_RESTORE_COPY[restoringTarget].caption}
            </p>
            <p className="ows-stage-restore-cutscene__sub">
              {STAGE_RESTORE_COPY[restoringTarget].sub}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
