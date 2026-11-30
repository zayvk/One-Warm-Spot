import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useGameStore } from '../game/store/useGameStore.ts';
import { findEnterableDoor, type DownstairsFloorId } from '../game/data/floors.ts';
import { RESOURCE_MAP } from '../game/data/resources.ts';
import { travelerSpriteSrc, travelerWalkFrames } from '../game/data/media.ts';
import {
  ROOM_ACTION_POSES,
  ROOM_ART_H,
  ROOM_ART_W,
  generateRoomLayout,
  resetRoomTravelerPose,
  resolveRoomView,
  roomBackLabel,
  roomEntryPoint,
  roomSafeArea,
  roomStandTarget,
  roomTravelerScale,
  type GeneratedRoomLayout,
  type RoomActionPose,
  type RoomHotspot,
} from '../game/data/rooms.ts';
import {
  markStoredRoomPropFailedToday,
  markStoredRoomPropSearched,
  readStoredTerraceState,
  roomPropKey,
  storeRoomLayout,
  storedRoomLayout,
} from '../game/engine/terraceState.ts';
import { addResources } from '../game/engine/scavenge.ts';
import { formatRewardCallout } from '../game/engine/rewardCallouts.ts';
import { fitStage, stageLeavesGaps } from '../game/engine/stageFit.ts';
import {
  playClick,
  playDoorCreak,
  playFootstep,
  playHover,
  playLocked,
  playNailTink,
  playRummage,
  setRoomTone,
} from '../game/audio/soundEngine.ts';
import type { MiniGameResult } from '../game/minigames/types.ts';
import { useHudStageFrame, useViewport } from './useViewport.ts';
import MaterialPouch from './MaterialPouch.tsx';
import FloatingRewards, { type FloatingCallout } from './FloatingRewards.tsx';
import ConnectWiresGame from './minigames/ConnectWiresGame.tsx';
import TicTacToeGame from './minigames/TicTacToeGame.tsx';
import DotsAndBoxesGame from './minigames/DotsAndBoxesGame.tsx';
import JigsawGame from './minigames/JigsawGame.tsx';
import FindTheObjectGame from './minigames/FindTheObjectGame.tsx';
import SafeDialGame from './minigames/SafeDialGame.tsx';
import HitTheNailGame from './minigames/HitTheNailGame.tsx';
import { shouldExitRoomOnEscape } from './minigames/miniGameClose.ts';

/** The room fades out this long before the hallway fades back in */
const EXIT_FADE_MS = 280;
const GLOW_MS = 900;
const MOTE_COUNT = 16;
const WALK_SPEED = 0.4; // stage-width units per second
const WALK_MIN_MS = 260;
const WALK_MAX_MS = 1150;
const WALK_FRAME_MS = 150;
const FOOTSTEP_INTERVAL_MS = 300;
const ACTION_BEAT_MS = 550;
const ACTION_REDUCED_BEAT_MS = 140;

/** Parallax depth per layer, in px at full pointer travel (painted room + hotspots → foreground traveler → dust) */
const PARALLAX = { shell: 4, traveler: 7, motes: 10 } as const;

/** Localized subtle shimmer motes hovering softly over each unsearched furniture hotspot */
const HOTSPOT_MOTES = [
  { left: 26, top: 34, size: 3, delay: -0.4, duration: 4.8, dx: 8, dy: -16 },
  { left: 68, top: 28, size: 2.5, delay: -2.1, duration: 5.4, dx: -6, dy: -14 },
  { left: 48, top: 58, size: 3, delay: -3.6, duration: 4.4, dx: 10, dy: -18 },
] as const;

interface Mote {
  left: number;
  top: number;
  size: number;
  delay: number;
  duration: number;
  driftX: number;
  driftY: number;
}

interface TravelerRoomActor {
  x: number;
  y: number;
  pose: 'idle' | 'walk' | RoomActionPose;
  facingRight: boolean;
  walkFrame: number;
}

interface PuzzleSession {
  hotspot: RoomHotspot;
  key: number;
}

function makeMotes(): Mote[] {
  return Array.from({ length: MOTE_COUNT }, () => ({
    left: Math.random() * 100,
    top: Math.random() * 100,
    size: 2 + Math.random() * 3,
    delay: -Math.random() * 14,
    duration: 11 + Math.random() * 9,
    driftX: 18 + Math.random() * 36,
    driftY: -(10 + Math.random() * 26),
  }));
}

function playPoseBeatSfx(pose: RoomActionPose): void {
  if (pose === 'search') playRummage();
  else if (pose === 'fix') playNailTink();
  else playClick();
}

export interface ApartmentRoomScreenProps {
  floor: DownstairsFloorId;
  /** The opened door the traveler stepped through */
  doorId: string;
  /** Step back out into the hallway */
  onBack: () => void;
}

/**
 * Inside an opened apartment door: one of 20 painted furnished rooms (with 50% horizontal
 * mirroring for 40 unique layouts, remembered until wind re-locks the door), interactive
 * furniture hotspots with warm radial glow & shimmer motes, and the player's traveler
 * walking smoothly along the floor strip to strike each object's action pose before
 * launching its mini-game.
 */
export default function ApartmentRoomScreen({ floor, doorId, onBack }: ApartmentRoomScreenProps) {
  const reduceMotion = useGameStore((s) => s.reduceMotion);
  const pushNotice = useGameStore((s) => s.pushNotice);
  const dayPhase = useGameStore((s) => s.dayPhase);
  const weather = useGameStore((s) => s.weather);
  const travelerGender = useGameStore((s) => s.travelerGender);
  const selectedMode = useGameStore((s) => s.selectedMode);
  const door = findEnterableDoor(floor, doorId);

  /* The same room every visit until the door re-locks overnight */
  const [layout] = useState<GeneratedRoomLayout>(() => storedRoomLayout(doorId) ?? generateRoomLayout(doorId));
  const [motes] = useState(makeMotes);
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [glowing, setGlowing] = useState<{ id: string; key: number } | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [searchedProps, setSearchedProps] = useState<readonly string[]>(
    () => readStoredTerraceState()?.searchedRoomProps ?? [],
  );
  const [failedPropsToday, setFailedPropsToday] = useState<readonly string[]>(
    () => readStoredTerraceState()?.failedRoomPropsToday ?? [],
  );
  const [puzzleSession, setPuzzleSession] = useState<PuzzleSession | null>(null);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);

  const entry = useMemo(() => roomEntryPoint(), []);
  const [traveler, setTraveler] = useState<TravelerRoomActor>(() => ({
    x: entry.x,
    y: entry.y,
    pose: 'idle',
    facingRight: true,
    walkFrame: 0,
  }));

  const isTouchRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const walkRafRef = useRef<number | null>(null);
  const poseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingHotspotIdRef = useRef<string | null>(null);
  const travelerPosRef = useRef({ x: entry.x, y: entry.y });
  const puzzleSeqRef = useRef(0);
  const puzzleActiveRef = useRef(false);
  const puzzleJustClosedRef = useRef(false);
  const puzzleCloseClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calloutSeqRef = useRef(0);

  useEffect(() => {
    puzzleActiveRef.current = puzzleSession !== null;
  }, [puzzleSession]);

  const view = useMemo(() => resolveRoomView(layout), [layout]);
  const { template, windowSide, light, hotspots } = view;
  const { w: viewW, h: viewH } = useViewport();
  const safe = useMemo(() => roomSafeArea(layout), [layout]);
  const stage = useMemo(() => fitStage(viewW, viewH, ROOM_ART_W, ROOM_ART_H, safe), [viewW, viewH, safe]);
  const showFill = stageLeavesGaps(stage, viewW, viewH);
  const gapX = showFill && (stage.x > 0.5 || stage.x + stage.width < viewW - 0.5);
  const gapY = showFill && (stage.y > 0.5 || stage.y + stage.height < viewH - 0.5);
  const featherClass =
    gapX && gapY ? 'ows-stage-feather-xy' : gapY ? 'ows-stage-feather-y' : gapX ? 'ows-stage-feather-x' : '';
  useHudStageFrame(stage);

  useEffect(() => {
    const t = setTimeout(() => setBannerVisible(false), 2100);
    return () => clearTimeout(t);
  }, [doorId]);

  useEffect(() => {
    storeRoomLayout(doorId, layout);
  }, [doorId, layout]);

  /* A door that isn't on this floor (stale link) just leads back out */
  useEffect(() => {
    if (!door) onBack();
  }, [door, onBack]);

  /* Reveal the room once the painted room and traveler sprites have loaded */
  useEffect(() => {
    let alive = true;
    const urls = [
      template.image,
      travelerSpriteSrc(travelerGender, 'idle'),
      travelerSpriteSrc(travelerGender, 'walk'),
      ...travelerWalkFrames(travelerGender),
      ...ROOM_ACTION_POSES.map((p) => travelerSpriteSrc(travelerGender, p)),
    ].filter(Boolean);
    let left = urls.length;
    const done = () => {
      left -= 1;
      if (alive && left <= 0) setReady(true);
    };
    for (const url of urls) {
      const img = new Image();
      img.onload = done;
      img.onerror = done;
      img.src = url;
    }
    return () => {
      alive = false;
    };
  }, [template.image, travelerGender]);

  const cancelSequence = useCallback(() => {
    if (walkRafRef.current !== null) {
      cancelAnimationFrame(walkRafRef.current);
      walkRafRef.current = null;
    }
    if (poseTimerRef.current !== null) {
      clearTimeout(poseTimerRef.current);
      poseTimerRef.current = null;
    }
    pendingHotspotIdRef.current = null;
  }, []);

  /* Muffled indoor room tone for the current weather & time of day */
  useEffect(() => {
    setRoomTone({ weather, phase: dayPhase });
  }, [weather, dayPhase]);
  useEffect(
    () => () => {
      setRoomTone(null);
      if (exitTimer.current) clearTimeout(exitTimer.current);
      if (puzzleCloseClearTimerRef.current) clearTimeout(puzzleCloseClearTimerRef.current);
      cancelSequence();
    },
    [cancelSequence],
  );

  useEffect(() => {
    if (!glowing) return;
    const t = setTimeout(() => setGlowing(null), GLOW_MS);
    return () => clearTimeout(t);
  }, [glowing]);

  const leave = useCallback(
    (e?: ReactMouseEvent) => {
      e?.stopPropagation();
      if (exitTimer.current) return;
      isTouchRef.current = false;
      cancelSequence();
      setHovered(null);
      setPuzzleSession(null);
      setTraveler(resetRoomTravelerPose);
      playDoorCreak();
      setLeaving(true);
      exitTimer.current = setTimeout(onBack, reduceMotion ? 0 : EXIT_FADE_MS);
    },
    [onBack, reduceMotion, cancelSequence],
  );

  /* Escape steps back out ONLY when no mini-game (`activePuzzle`) or modal dialog is open */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hasOpenDialog = Boolean(document.querySelector('[role="dialog"], .ows-mg-overlay, .ows-lift-overlay'));
      if (
        !shouldExitRoomOnEscape({
          key: e.key,
          repeat: e.repeat,
          hasActivePuzzle: puzzleSession !== null || puzzleActiveRef.current || puzzleJustClosedRef.current,
          hasOpenDialog,
        })
      ) {
        return;
      }
      leave();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leave, puzzleSession]);

  /* Gentle parallax: each layer drifts a few px against the pointer */
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reduceMotion || e.pointerType === 'touch') return;
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty('--room-px', ((e.clientX / viewW - 0.5) * 2).toFixed(3));
    el.style.setProperty('--room-py', ((e.clientY / viewH - 0.5) * 2).toFixed(3));
  };

  const openPuzzleNow = useCallback((hotspot: RoomHotspot) => {
    puzzleSeqRef.current += 1;
    pendingHotspotIdRef.current = null;
    puzzleActiveRef.current = true;
    setPuzzleSession({ hotspot, key: puzzleSeqRef.current });
  }, []);

  const performPoseThenOpen = useCallback(
    (hotspot: RoomHotspot, targetX: number, targetY: number, facingRight: boolean, brisk: boolean) => {
      travelerPosRef.current = { x: targetX, y: targetY };
      setTraveler({
        x: targetX,
        y: targetY,
        pose: hotspot.actionPose,
        facingRight,
        walkFrame: 0,
      });
      playPoseBeatSfx(hotspot.actionPose);
      poseTimerRef.current = setTimeout(
        () => {
          poseTimerRef.current = null;
          openPuzzleNow(hotspot);
        },
        brisk ? ACTION_REDUCED_BEAT_MS : ACTION_BEAT_MS,
      );
    },
    [openPuzzleNow],
  );

  const inspectHotspot = useCallback(
    (hotspot: RoomHotspot) => {
      if (leaving || puzzleSession) return;
      const key = roomPropKey(doorId, hotspot.id);
      if (searchedProps.includes(key)) {
        playClick();
        setGlowing({ id: hotspot.id, key: Date.now() });
        pushNotice({ icon: '✓', title: `${hotspot.label} — already searched.`, tone: 'build' });
        return;
      }
      if (failedPropsToday.includes(key)) {
        playLocked();
        setGlowing({ id: hotspot.id, key: Date.now() });
        pushNotice({ icon: '🔒', title: `${hotspot.label} — try again tomorrow.`, tone: 'build' });
        return;
      }

      const target = roomStandTarget(hotspot);
      /* Second click on the same furniture mid-walk (or Reduce Motion) skips briskly into the pose & puzzle */
      if (reduceMotion || pendingHotspotIdRef.current === hotspot.id) {
        cancelSequence();
        pendingHotspotIdRef.current = hotspot.id;
        performPoseThenOpen(hotspot, target.x, target.y, target.facingRight, true);
        return;
      }

      cancelSequence();
      pendingHotspotIdRef.current = hotspot.id;
      const startX = travelerPosRef.current.x;
      const startY = travelerPosRef.current.y;
      const dist = Math.hypot(target.x - startX, target.y - startY);
      if (dist < 0.015) {
        performPoseThenOpen(hotspot, target.x, target.y, target.facingRight, false);
        return;
      }

      const durationMs = Math.min(WALK_MAX_MS, Math.max(WALK_MIN_MS, (dist / WALK_SPEED) * 1000));
      const walkRight = target.x >= startX;
      const startTime = performance.now();
      let lastStepSound = startTime - FOOTSTEP_INTERVAL_MS * 0.65;

      const step = (now: number) => {
        if (pendingHotspotIdRef.current !== hotspot.id) return;
        const elapsed = Math.max(0, now - startTime);
        const t = Math.min(1, elapsed / durationMs);
        /* Smoothstep easing feels cozy without sluggish stop */
        const ease = t * t * (3 - 2 * t);
        const curX = startX + (target.x - startX) * ease;
        const curY = startY + (target.y - startY) * ease;
        travelerPosRef.current = { x: curX, y: curY };

        if (now - lastStepSound >= FOOTSTEP_INTERVAL_MS && t < 0.92) {
          lastStepSound = now;
          playFootstep();
        }
        const frame = Math.floor(elapsed / WALK_FRAME_MS) % 4;
        setTraveler({
          x: curX,
          y: curY,
          pose: 'walk',
          facingRight: walkRight,
          walkFrame: frame,
        });

        if (t < 1) {
          walkRafRef.current = requestAnimationFrame(step);
        } else {
          walkRafRef.current = null;
          performPoseThenOpen(hotspot, target.x, target.y, target.facingRight, false);
        }
      };

      walkRafRef.current = requestAnimationFrame(step);
    },
    [
      leaving,
      puzzleSession,
      doorId,
      searchedProps,
      failedPropsToday,
      reduceMotion,
      cancelSequence,
      performPoseThenOpen,
      pushNotice,
    ],
  );

  const spawnCallout = useCallback(
    (hotspot: RoomHotspot, text: string) => {
      if (!text) return;
      const id = ++calloutSeqRef.current;
      const cx = hotspot.x + hotspot.w / 2;
      const x = Math.min(82, Math.max(18, ((stage.x + cx * stage.width) / viewW) * 100));
      const y = Math.min(68, Math.max(18, ((stage.y + hotspot.y * stage.height) / viewH) * 100));
      setCallouts((curr) => [...curr, { id, text, tone: 'reward', x, y }]);
      setTimeout(() => {
        setCallouts((curr) => curr.filter((c) => c.id !== id));
      }, 1500);
    },
    [stage, viewW, viewH],
  );

  const markPuzzleClosingThisTick = useCallback(() => {
    puzzleJustClosedRef.current = true;
    if (puzzleCloseClearTimerRef.current) clearTimeout(puzzleCloseClearTimerRef.current);
    puzzleCloseClearTimerRef.current = setTimeout(() => {
      puzzleCloseClearTimerRef.current = null;
      puzzleJustClosedRef.current = false;
    }, 0);
  }, []);

  const closePuzzle = useCallback(() => {
    isTouchRef.current = false;
    cancelSequence();
    markPuzzleClosingThisTick();
    setPuzzleSession(null);
    setTraveler(resetRoomTravelerPose);
  }, [cancelSequence, markPuzzleClosingThisTick]);

  const onPuzzleComplete = useCallback(
    (result: MiniGameResult) => {
      isTouchRef.current = false;
      cancelSequence();
      markPuzzleClosingThisTick();
      const session = puzzleSession;
      setPuzzleSession(null);
      setTraveler(resetRoomTravelerPose);
      if (!session) return;
      const { hotspot } = session;
      const key = roomPropKey(doorId, hotspot.id);
      if (result.outcome === 'win') {
        if (searchedProps.includes(key)) return;
        setSearchedProps(markStoredRoomPropSearched(doorId, hotspot.id).searchedRoomProps);
        const store = useGameStore.getState();
        useGameStore.setState({ resources: addResources(store.resources, hotspot.reward) });
        store._save();
        const rewardLine = formatRewardCallout(hotspot.reward);
        spawnCallout(hotspot, rewardLine);
        const firstId = Object.keys(hotspot.reward)[0] as keyof typeof RESOURCE_MAP | undefined;
        pushNotice({
          icon: (firstId && RESOURCE_MAP[firstId]?.emoji) || '🔎',
          title: rewardLine ? `${hotspot.label} — ${rewardLine}` : `${hotspot.label} searched!`,
          tone: 'unlock',
        });
        return;
      }
      if (result.outcome === 'loss') {
        setFailedPropsToday(markStoredRoomPropFailedToday(doorId, hotspot.id).failedRoomPropsToday);
        pushNotice({ icon: '🔒', title: `${hotspot.label} — try again tomorrow.`, tone: 'build' });
      }
    },
    [cancelSequence, markPuzzleClosingThisTick, puzzleSession, doorId, searchedProps, spawnCallout, pushNotice],
  );

  const layerStyle = (depth: number): CSSProperties =>
    reduceMotion
      ? {}
      : { transform: `translate3d(calc(var(--room-px, 0) * ${-depth}px), calc(var(--room-py, 0) * ${-depth * 0.4}px), 0)` };

  const title = door ? `${door.label} · ${template.name}` : template.name;
  const hoveredHotspot = hovered ? hotspots.find((h) => h.id === hovered) : undefined;
  const hoveredKey = hoveredHotspot ? roomPropKey(doorId, hoveredHotspot.id) : '';
  const hoveredSearched = Boolean(hoveredHotspot && searchedProps.includes(hoveredKey));
  const hoveredFailed = Boolean(hoveredHotspot && !hoveredSearched && failedPropsToday.includes(hoveredKey));

  const travelerHeight = roomTravelerScale(traveler.y, traveler.pose);
  const travelerSrc =
    traveler.pose === 'walk' && !reduceMotion
      ? travelerWalkFrames(travelerGender)[traveler.walkFrame]
      : travelerSpriteSrc(travelerGender, traveler.pose);

  return (
    <div
      ref={rootRef}
      className={`ows-room ows-room--${dayPhase} ows-room--${weather} ows-room--window-${windowSide}${puzzleSession ? ' ows-scene--paused' : ''}`}
      style={{
        opacity: leaving ? 0 : 1,
        transition: reduceMotion ? undefined : `opacity ${EXIT_FADE_MS}ms ease`,
      }}
      onPointerMove={onPointerMove}
      onClick={() => {
        if (hovered) setHovered(null);
      }}
    >
      {showFill && (
        <img
          src={template.image}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="ows-room-fill"
          style={layout.mirrored ? { transform: 'scaleX(-1)' } : undefined}
        />
      )}

      {/* The 1376×768 room stage — painted room, hotspots, traveler and light share its coordinates */}
      <div
        className={`ows-room-stage ${ready ? 'ows-room-stage--ready' : ''} ${featherClass}`}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') isTouchRef.current = false;
        }}
        style={{
          left: `${stage.x}px`,
          top: `${stage.y}px`,
          width: `${stage.width}px`,
          height: `${stage.height}px`,
        }}
      >
        <div className="ows-room-layer ows-room-layer--shell" style={layerStyle(PARALLAX.shell)}>
          <img
            src={template.image}
            alt=""
            draggable={false}
            className="ows-room-shell"
            style={layout.mirrored ? { transform: 'scaleX(-1)' } : undefined}
          />
        </div>

        {/* Interactive furniture hotspots locked to the painted room layer */}
        <div className="ows-room-layer ows-room-layer--hotspots" style={layerStyle(PARALLAX.shell)}>
          {hotspots.map((h, idx) => {
            const key = roomPropKey(doorId, h.id);
            const isSearched = searchedProps.includes(key);
            const isFailed = !isSearched && failedPropsToday.includes(key);
            const isHovered = hovered === h.id;
            return (
              <button
                key={glowing?.id === h.id ? `${h.id}-${glowing.key}` : h.id}
                type="button"
                className={`ows-room-hotspot ${isHovered ? 'ows-room-hotspot--hovered' : ''} ${
                  glowing?.id === h.id ? 'ows-room-hotspot--glow' : ''
                } ${isSearched ? 'ows-room-hotspot--searched' : ''} ${
                  isFailed ? 'ows-room-hotspot--failed' : ''
                }`}
                aria-label={
                  isSearched ? `${h.label} (Searched)` : isFailed ? `${h.label} (Try again tomorrow)` : h.label
                }
                style={{
                  left: `${h.x * 100}%`,
                  top: `${h.y * 100}%`,
                  width: `${h.w * 100}%`,
                  height: `${h.h * 100}%`,
                }}
                onPointerDown={(e) => {
                  isTouchRef.current = e.pointerType === 'touch';
                }}
                onMouseEnter={() => {
                  playHover();
                  setHovered(h.id);
                }}
                onMouseLeave={() => setHovered((curr) => (curr === h.id ? null : curr))}
                onFocus={() => setHovered(h.id)}
                onBlur={() => setHovered((curr) => (curr === h.id ? null : curr))}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isTouchRef.current && hovered !== h.id) {
                    isTouchRef.current = false;
                    playHover();
                    setHovered(h.id);
                    return;
                  }
                  isTouchRef.current = false;
                  inspectHotspot(h);
                }}
              >
                <span
                  className="ows-room-hotspot__glow"
                  style={{ animationDelay: `${-(idx * 1.15)}s` }}
                  aria-hidden="true"
                />
                {!isSearched && !isFailed && (
                  <span className="ows-room-hotspot__motes" aria-hidden="true">
                    {HOTSPOT_MOTES.map((m, mi) => (
                      <span
                        key={mi}
                        className="ows-room-hotspot__mote"
                        style={
                          {
                            left: `${m.left}%`,
                            top: `${m.top}%`,
                            width: `${m.size}px`,
                            height: `${m.size}px`,
                            animationDelay: `${m.delay - idx * 0.8}s`,
                            animationDuration: `${m.duration}s`,
                            '--hm-dx': `${m.dx}px`,
                            '--hm-dy': `${m.dy}px`,
                          } as CSSProperties
                        }
                      />
                    ))}
                  </span>
                )}
                {isSearched && (
                  <span className="ows-room-hotspot__check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Grounded traveler on the clear front floor strip — non-blocking so furniture stays clickable */}
        <div className="ows-room-layer ows-room-layer--traveler" style={layerStyle(PARALLAX.traveler)}>
          <div
            key={traveler.pose}
            className={`ows-room-traveler ${traveler.facingRight ? '' : 'ows-room-traveler--flipped'}`}
            aria-hidden="true"
            style={{
              left: `${traveler.x * 100}%`,
              top: `${(traveler.y - travelerHeight) * 100}%`,
              height: `${travelerHeight * 100}%`,
              zIndex: Math.round(traveler.y * 1000),
            }}
          >
            <span className="ows-room-traveler__shadow-cast" />
            <span className="ows-room-traveler__shadow-contact" />
            <span className="ows-room-traveler__art">
              <img
                src={travelerSrc}
                alt=""
                draggable={false}
                decoding="sync"
                style={traveler.facingRight ? undefined : { transform: 'scaleX(-1)' }}
              />
              <span
                className="ows-room-traveler__lighting"
                style={{
                  maskImage: `url("${travelerSrc}")`,
                  WebkitMaskImage: `url("${travelerSrc}")`,
                  transform: traveler.facingRight ? undefined : 'scaleX(-1)',
                }}
              />
            </span>
          </div>
        </div>

        {/* Atmosphere over room & traveler: time-of-day wash, weather tint, angled sunbeams, dust motes & vignette */}
        <div className="ows-room-atmosphere" aria-hidden="true">
          <div className="ows-room-wash" />
          <div className="ows-room-weather" />
          <div className={`ows-room-sunbeams ows-room-sunbeams--${windowSide}`}>
            <span className="ows-room-beam ows-room-beam--1" />
            <span className="ows-room-beam ows-room-beam--2" />
            <span className="ows-room-beam ows-room-beam--3" />
          </div>
          <div className="ows-room-layer ows-room-layer--motes" style={layerStyle(PARALLAX.motes)}>
            <div
              className="ows-room-light"
              style={{
                left: `${light.x * 100}%`,
                top: `${light.y * 100}%`,
                width: `${light.w * 100}%`,
                height: `${light.h * 100}%`,
              }}
            >
              {motes.map((m, i) => (
                <span
                  key={i}
                  className="ows-room-mote"
                  style={
                    {
                      left: `${m.left}%`,
                      top: `${m.top}%`,
                      width: `${m.size}px`,
                      height: `${m.size}px`,
                      animationDelay: `${m.delay}s`,
                      animationDuration: `${m.duration}s`,
                      '--mote-dx': `${m.driftX}px`,
                      '--mote-dy': `${m.driftY}px`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          </div>
          <div className="ows-room-vignette" />
        </div>

        {hoveredHotspot && (
          <div className="ows-room-layer ows-room-layer--labels" style={layerStyle(PARALLAX.shell)} aria-hidden="true">
            <span
              className={`ows-room-tag ${hoveredHotspot.y < 0.15 ? 'ows-room-tag--below' : ''}`}
              style={{
                left: `${Math.min(88, Math.max(12, (hoveredHotspot.x + hoveredHotspot.w / 2) * 100))}%`,
                top: `${
                  (hoveredHotspot.y < 0.15
                    ? Math.min(0.84, hoveredHotspot.y + Math.min(0.08, hoveredHotspot.h * 0.22))
                    : hoveredHotspot.y) * 100
                }%`,
              }}
            >
              <span>{hoveredHotspot.label}</span>
              {hoveredSearched && <span className="ows-room-tag__check">✓ Searched</span>}
              {hoveredFailed && <span className="ows-room-tag__lock">· Tomorrow</span>}
            </span>
          </div>
        )}
      </div>

      <header className="ows-hud-header ows-room-header" data-hud-top="">
        <button type="button" className="ows-room-back" onMouseEnter={playHover} onClick={(e) => leave(e)}>
          {roomBackLabel(floor)}
        </button>
        <span className="ows-room-title">{title}</span>
      </header>

      <MaterialPouch variant="downstairs" />
      <FloatingRewards callouts={callouts} />

      {bannerVisible && (
        <div className="ows-room-banner" aria-hidden="true">
          <span className="ows-room-banner__title">{door ? door.label : template.name}</span>
          {door && (
            <>
              <span className="ows-room-banner__rule" />
              <span className="ows-room-banner__sub">{template.name}</span>
            </>
          )}
        </div>
      )}

      {puzzleSession?.hotspot.puzzle === 'connect-wires' && (
        <ConnectWiresGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'tic-tac-toe' && (
        <TicTacToeGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'dots-and-lines' && (
        <DotsAndBoxesGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'jigsaw' && (
        <JigsawGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'find-the-object' && (
        <FindTheObjectGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'safe-dial' && (
        <SafeDialGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
      {puzzleSession?.hotspot.puzzle === 'hit-the-nail' && (
        <HitTheNailGame
          key={`${puzzleSession.hotspot.id}-${puzzleSession.key}`}
          mode={selectedMode}
          title={puzzleSession.hotspot.label}
          allowRetryOnLoss={false}
          onComplete={onPuzzleComplete}
          onCancel={closePuzzle}
        />
      )}
    </div>
  );
}
