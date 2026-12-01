import {
  Application,
  Assets,
  Circle,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture,
  type Ticker,
} from 'pixi.js';
import type { DayPhase, ResourceId, SiteId, TimeOfDay, TravelerGender, Weather } from '../types/game.ts';
import type {
  AssignableStationId,
  BuildSlotConfig,
  HotspotConfig,
  SceneObstacle,
  ShelterSceneConfig,
  StationConfig,
  StationId,
  StationTierConfig,
} from '../data/scenes/types.ts';
import {
  BG_SHELTERS,
  SCENE_STAGES,
  TERRACE_STAGE_BACKDROPS,
  TRAVELER_POSES,
  terraceStageBackdrop,
  travelerSpriteSrc,
  travelerWalkFrames,
  type TerraceStage,
  type TravelerPose,
} from '../data/media.ts';
import { RESOURCE_MAP } from '../data/resources.ts';
import { getSceneConfig } from '../data/scenes/index.ts';
import {
  DEFAULT_SHELTER_SLOT_ID,
  DEFAULT_TERRACE_SPAWNS,
  depthScale,
  EMPTY_CRATE_NOTICE,
  shelterSpotConfig,
  shouldRenderGroundShadow,
  TERRACE_SHELTER_SPOTS,
  withTerraceSpawns,
  type ShelterSlotId,
} from '../data/scenes/terrace.ts';
import { MENDING_PERKS, RECIPES, type Recipe } from '../data/recipes.ts';
import {
  isOpenAirFirepit,
  loadTerraceState,
  saveTerraceState,
  stationTiersOf,
  STATION_TIER_KEY,
  weatherFireExtinguishNotice,
  type TerraceState,
} from '../engine/terraceState.ts';
import {
  AXE_CRAFT_COST,
  barrelCollect,
  countRemainingCardboard,
  countRemainingWeeds,
  CRATE_BREAKDOWN_REWARD,
  nextStationTier,
  nextTerraceStageCost,
  nextUnlockedStationTier,
  planterHarvest,
  sleepComfort,
  stationRequirementHint,
  stationTierConfig,
  type StationTiers,
} from '../engine/stations.ts';
import type { SleepComfort } from '../engine/dayCycle.ts';
import { repairTerraceSpawns, type RegrowOutcome } from '../engine/terraceSpawns.ts';
import { placeStationInSlot, type SlotAssignments } from '../engine/buildSlots.ts';
/* StageRect: the on-screen cover-fitted backdrop rect; all scene coords are normalized to it */
import { fitStage, stageLeavesGaps, uiTextScaleFor, type StagePoint, type StageRect } from '../engine/stageFit.ts';
import { mergeMaterials, windBoxBonus } from '../engine/weather.ts';
import { WeatherLayer, type WeatherFrame } from './weatherLayer.ts';

/** Hotspot type a slot takes on once a station is placed in it */
const STATION_HOTSPOT_TYPE: Partial<Record<StationId, HotspotConfig['type']>> = {
  planter: 'planter',
  barrel: 'barrel',
  grill: 'grill',
  sewing: 'sewing',
};

const BUILD_HERE_LABEL = 'Build here';
import {
  playFireLight,
  playFireDouse,
  setCampfireAudio,
  playLocked,
  playRummage,
  playWeedCut,
  playSleep as playSleepSfx,
  playRest as playRestSfx,
  playFootstep,
  playBuild,
  playClaim,
  playClothRustle,
  playAxeChop,
  playCook,
  playHarvest,
  playLogStack,
  playSew,
  playStoneSet,
  playWaterChime,
} from '../audio/soundEngine.ts';

/* ═══════════════════════════════════════════
   Public state contract
   ═══════════════════════════════════════════ */

export interface ShelterSceneState {
  siteId: SiteId | null;
  timeOfDay: TimeOfDay;
  dayPhase: DayPhase;
  built: readonly string[];
  lanternLit: boolean;
  cozyIndex: number;
  reduceMotion: boolean;
  gender: TravelerGender;
  /** Today's weather: live rain / wind visuals and the rooftop's weather perks */
  weather: Weather;
}

/** Where found materials came from (gathering costs Stamina; daily station yields don't) */
export type RewardSource = 'weeds' | 'searchable' | 'harvest';

/** Callback when a hotspot interaction awards resources */
export type RewardCallback = (reward: Record<string, number>, source?: RewardSource) => void;

/** Callback when the traveler rests by the shelter during day/dusk */
export type RestCallback = () => void;

/**
 * Callback when the traveler sleeps until morning during night (comfort from shelter
 * tier & perks). Returns the rooftop's overnight regrowth, if any, so it can pop in.
 */
export type SleepCallback = (comfort: SleepComfort) => RegrowOutcome<TerraceState> | null | void;

/** Pays for an in-scene build (materials + build stamina); returns false if the materials ran short */
export type BuildCallback = (cost: Partial<Record<ResourceId, number>>) => boolean;

/** Spends materials only (firewood, mending); returns false if short */
export type SpendCallback = (cost: Partial<Record<ResourceId, number>>) => boolean;

/** Eats a grill recipe; returns false if the ingredients ran short */
export type CookCallback = (recipe: Recipe) => boolean;

/** Station progress & daily readiness, mirrored to the React station menus and popovers */
export interface SceneStationState {
  tiers: StationTiers;
  pending: StationId | null;
  fireLit: boolean;
  perks: string[];
  planterReady: boolean;
  barrelReady: boolean;
  /** Which station stands in each flexible build slot */
  slots: SlotAssignments;
  /** Curated shelter corner currently chosen (`shelter-back-left` / `back-center` / `front-left`) */
  shelterSlotId: ShelterSlotId;
  /** Horizontal flip state of the shelter sprite */
  shelterFlipX: boolean;
  /** True while player is picking an alternate corner to move the built shelter */
  movingShelter: boolean;
  /** Current rooftop terrace restoration stage (1–5) */
  terraceStage: TerraceStage;
  /** Remaining uncleared rooftop weeds */
  remainingWeeds: number;
  /** Remaining rooftop cardboard boxes (unsearched or searched awaiting Clean) */
  remainingCardboard: number;
  /** Whether the one-time Axe has been crafted at the Stage 4 Workbench */
  hasAxe: boolean;
}
export type StationStateCallback = (state: SceneStationState) => void;

export interface ContainerMenuRequest {
  hotspotId: string;
  title: string;
  icon: string;
  action: 'search' | 'clean' | 'chop';
  actionLabel: string;
  anchor: StagePoint;
}
export type ContainerMenuCallback = (menu: ContainerMenuRequest) => void;

/*
 * Menu anchors are normalized stage points (0–1 across the painted backdrop), not pixels, so a
 * menu follows its prop when the stage is refitted on a live resize (convert with `stagePointToPx`).
 */

/** Open the Cooking / Mending popover anchored above a station */
export type StationOpenCallback = (station: 'grill' | 'sewing', anchor: StagePoint) => void;

/** Callback when a station (or empty blueprint) opens its contextual action menu */
export type StationMenuCallback = (stationId: StationId, anchor: StagePoint) => void;

/** Callback when an empty build slot opens its "what to build here" menu */
export type SlotMenuCallback = (slotId: string, anchor: StagePoint) => void;

/** Hover tooltip coordinates in canvas pixels */
export interface SceneHoverLabel {
  text: string;
  x: number;
  y: number;
  bottomY?: number;
}
export type HoverLabelCallback = (label: SceneHoverLabel | null) => void;

/** The fitted stage rect changed (screen px) — HUD framing and menu anchors follow it */
export type StageCallback = (stage: StageRect) => void;

export type StationMenuAction = 'primary' | 'sit' | 'extinguish' | 'upgrade' | 'flip' | 'move' | 'craft-axe';

export type StationActionResult = { ok: true } | { ok: false; message: string };

/** Gentle toast request (firewood hints, doors without a destination) */
export type NoticeCallback = (message: string, icon?: string) => void;

/** The traveler reached a door hotspot; return true if it leads somewhere (e.g. `stairwell-door`) */
export type DoorCallback = (doorId: string) => boolean;

/* ═══════════════════════════════════════════
   Lighting presets
   ═══════════════════════════════════════════ */

type RGB = [number, number, number];

interface Lighting {
  mul: RGB; mulAlpha: number;
  scr: RGB; scrAlpha: number;
  sun: RGB; sunAlpha: number; sunX: number; sunY: number;
  lantern: number; markerGlow: number;
  nightFactor: number;
  fireIntensity: number;
}

function hex(c: number): RGB {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

const LIGHTING_TWEEN_MS = 1400;

/* Rain: a cool, misty overcast blended into whatever the day phase is doing */
const OVERCAST_MUL: RGB = [180, 194, 207];
const OVERCAST_TINT_MIX = 0.45;
/** Weeds sway gently in the wind (rad), a touch more in each gust */
const WEED_SWAY = 0.045;

const PHASE_LIGHTING: Record<DayPhase, Lighting> = {
  day: {
    mul: hex(0xfff0d6), mulAlpha: 0.16,
    scr: hex(0xffd690), scrAlpha: 0.10,
    sun: hex(0xffe2a6), sunAlpha: 0.44, sunX: 0.22, sunY: 0.08,
    lantern: 0, markerGlow: 0.75,
    nightFactor: 0,
    fireIntensity: 0.36,
  },
  dusk: {
    mul: hex(0xf0a078), mulAlpha: 0.52,
    scr: hex(0xff9a5c), scrAlpha: 0.12,
    sun: hex(0xffa860), sunAlpha: 0.52, sunX: 0.84, sunY: 0.42,
    lantern: 0.72, markerGlow: 1.0,
    nightFactor: 0,
    fireIntensity: 0.58,
  },
  night: {
    mul: hex(0x3a4878), mulAlpha: 0.68,
    scr: hex(0x1a2240), scrAlpha: 0.05,
    sun: hex(0xdbe6ff), sunAlpha: 0.16, sunX: 0.78, sunY: 0.10,
    lantern: 1.0, markerGlow: 1.15,
    nightFactor: 1,
    fireIntensity: 0.76,
  },
};

/* ═══════════════════════════════════════════
   Fallback Walkable Area (for non-custom sites)
   ═══════════════════════════════════════════ */

const FALLBACK_WALK_AREA = { xMin: 0.12, xMax: 0.88, yMin: 0.60, yMax: 0.88 };
const FALLBACK_ENTRY = { x: -0.05, y: 0.78 };
const FALLBACK_IDLE = { x: 0.575, y: 0.715 };

/** Assumed backdrop aspect until the stage texture has loaded (painted stages are 1376×768) */
const DEFAULT_STAGE_ASPECT = 1376 / 768;

/** Warm neutral base shown only if a stage backdrop fails to load */
const NEUTRAL_BACKDROP = 0xf5efe4;
/** Soft fade of the whole scene once the backdrop is decoded */
const STAGE_REVEAL_MS = 220;

/** The painted stage for a shelter, or its selector background as a fallback */
export function sceneBackdropSrc(siteId: SiteId, terraceStage: TerraceStage = 1): string {
  if (siteId === 'terrace') {
    return TERRACE_STAGE_BACKDROPS[terraceStage] ?? terraceStageBackdrop(1);
  }
  return SCENE_STAGES[siteId] ?? BG_SHELTERS[siteId].src;
}

/** Warm the Pixi asset cache (e.g. during the arrival cutscene) so the scene reveals instantly */
export function preloadSceneBackdrop(siteId: SiteId, terraceStage: TerraceStage = 1): void {
  void Assets.load<Texture>(sceneBackdropSrc(siteId, terraceStage)).catch(() => {});
}


/* ═══════════════════════════════════════════
   Anatomical Per-Pose Proportions & Shadows
   ═══════════════════════════════════════════ */

const BASE_STANDING_HEIGHT_RATIO = 0.188;

const POSE_HEIGHT_SCALE: Record<TravelerPose, number> = {
  idle: 1.00,
  walk: 1.00,
  search: 0.72,
  sit: 0.68,
  sleep: 0.36,
  read: 0.58,
  /* Downstairs action poses (ready for the scavenging rooms) */
  reach: 1.00,
  fix: 1.00,
  peek: 0.60,
};

const POSE_SHADOW: Record<TravelerPose, { rx: number; ry: number; alpha: number }> = {
  idle: { rx: 0.23, ry: 0.052, alpha: 0.25 },
  walk: { rx: 0.23, ry: 0.052, alpha: 0.25 },
  search: { rx: 0.28, ry: 0.058, alpha: 0.24 },
  sit: { rx: 0.31, ry: 0.062, alpha: 0.24 },
  sleep: { rx: 0.44, ry: 0.068, alpha: 0.22 },
  read: { rx: 0.34, ry: 0.064, alpha: 0.25 },
  reach: { rx: 0.24, ry: 0.052, alpha: 0.25 },
  fix: { rx: 0.26, ry: 0.056, alpha: 0.24 },
  peek: { rx: 0.36, ry: 0.064, alpha: 0.22 },
};

/* 4-frame walk cycle: frames 1 & 3 (indices 0 & 2) are foot contacts */
const WALK_FRAME_MS = 160;
/** The calm stairwell entry stroll steps more slowly */
const STROLL_FRAME_MS = 240;
const WALK_BOB_PX = 3;

/* ═══════════════════════════════════════════
   Fire Pit Tiers — flame, embers, smoke & glow
   ═══════════════════════════════════════════ */

interface FireProfile {
  /** Flame height multiplier (Tier 1 = the original modest flame) */
  flame: number;
  /** Extra side flame tongues around the main flame */
  tongues: number;
  /** Ember spawn chance per frame */
  emberChance: number;
  /** Glow pool size & brightness multipliers */
  glowScale: number;
  glowBoost: number;
  /** Extra glow growth at night */
  nightGlow: number;
  glowTint: number;
  /** Pulsing coal bed at the base */
  coals: boolean;
  /** Translucent smoke wisp spawn chance per frame */
  smokeChance: number;
  /** Campfire crackle level (0–1) */
  crackle: number;
}

type FirepitTier = 1 | 2 | 3 | 4;

const FIRE_TIERS: Record<FirepitTier, FireProfile> = {
  1: { flame: 1, tongues: 0, emberChance: 0.16, glowScale: 1, glowBoost: 1, nightGlow: 0.1, glowTint: 0xff8030, coals: false, smokeChance: 0, crackle: 0.72 },
  2: { flame: 1.4, tongues: 2, emberChance: 0.32, glowScale: 1.35, glowBoost: 1.18, nightGlow: 0.12, glowTint: 0xff8a36, coals: false, smokeChance: 0, crackle: 0.86 },
  3: { flame: 1.65, tongues: 4, emberChance: 0.5, glowScale: 1.75, glowBoost: 1.36, nightGlow: 0.16, glowTint: 0xffa042, coals: true, smokeChance: 0.045, crackle: 1 },
  4: { flame: 1.78, tongues: 4, emberChance: 0.56, glowScale: 1.95, glowBoost: 1.45, nightGlow: 0.18, glowTint: 0xffaa4a, coals: true, smokeChance: 0.052, crackle: 1 },
};

/** Gentle stroll pace for the arrival walk out of the stairwell */
const ENTRY_STROLL_MS = 2000;
const ENTRY_PAUSE_MS = 280;

/* ═══════════════════════════════════════════
   Helpers
   ═══════════════════════════════════════════ */

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface StarNode {
  sprite: Graphics;
  nx: number;
  ny: number;
  phase: number;
  speed: number;
  baseAlpha: number;
}

interface FireflyNode {
  sprite: Graphics;
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
}

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function toHex([r, g, b]: RGB): number {
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

function cloneLighting(l: Lighting): Lighting {
  return { ...l, mul: [...l.mul] as RGB, scr: [...l.scr] as RGB, sun: [...l.sun] as RGB };
}

function createRadialTexture(): Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

/** Smooth single radial Gaussian-feathered warm-sepia ground shadow texture (zero concentric rings) */
function createSoftShadowTexture(): Texture {
  const w = 192;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (g) {
    g.save();
    g.translate(w / 2, h / 2);
    g.scale(w / 2, h / 2);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(38, 22, 10, 0.92)');
    grad.addColorStop(0.28, 'rgba(38, 22, 10, 0.62)');
    grad.addColorStop(0.55, 'rgba(38, 22, 10, 0.24)');
    grad.addColorStop(0.8, 'rgba(38, 22, 10, 0.06)');
    grad.addColorStop(1, 'rgba(38, 22, 10, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  return Texture.from(canvas);
}

const SOFT_FILL_W = 344;
const SOFT_FILL_H = 192;
const SOFT_FILL_PAD = 140;

/**
 * Draw an edge-only blurred blend overlay (center transparent, outer 8% smoothly ramping
 * to the blurred edge fill along whichever sides stop short of the viewport). Keeping this as a
 * fixed-size Sprite over an unmasked `bgSprite` avoids PixiJS v8 AlphaMask/MaskFilter bugs.
 */
function drawEdgeFeatherOverlayCanvas(
  canvas: HTMLCanvasElement,
  fillCanvas: HTMLCanvasElement,
  left: boolean,
  right: boolean,
  top: boolean,
  bottom: boolean,
): void {
  const w = SOFT_FILL_W;
  const h = SOFT_FILL_H;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, w, h);
  g.drawImage(fillCanvas, SOFT_FILL_PAD, SOFT_FILL_PAD, w, h, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const padX = 0.08;
  const padY = 0.085;
  const smooth = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const ayL = top ? smooth(v / padY) : 1;
    const ayR = bottom ? smooth((1 - v) / padY) : 1;
    const ay = Math.min(ayL, ayR);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const axL = left ? smooth(u / padX) : 1;
      const axR = right ? smooth((1 - u) / padX) : 1;
      const innerAlpha = Math.min(axL, axR) * ay;
      const overlayAlpha = 1 - innerAlpha;
      const idx = (y * w + x) * 4;
      d[idx + 3] = Math.round(d[idx + 3] * overlayAlpha);
    }
  }
  g.putImageData(img, 0, 0);
}

/**
 * Builds an edge-clamped blurred fill texture whose center matches the painted stage frame and whose
 * outer padding extends top sky / bottom ground / side strips seamlessly so taller/wider viewports
 * never show a mismatched horizon step behind `bgSprite`'s soft borders.
 */
function buildSoftEdgeFillTexture(texture: Texture): {
  texture: Texture;
  fillCanvas: HTMLCanvasElement | null;
  owned: boolean;
} {
  const src = texture.source?.resource as CanvasImageSource | undefined;
  const canDraw =
    src &&
    ((typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) ||
      (typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement) ||
      (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap));
  if (!canDraw) return { texture, fillCanvas: null, owned: false };

  const w = SOFT_FILL_W;
  const h = SOFT_FILL_H;
  const pad = SOFT_FILL_PAD;
  const blurPad = 48;
  const tmp = document.createElement('canvas');
  tmp.width = w + (pad + blurPad) * 2;
  tmp.height = h + (pad + blurPad) * 2;
  const tg = tmp.getContext('2d');
  if (!tg) return { texture, fillCanvas: null, owned: false };

  const ox = pad + blurPad;
  const oy = pad + blurPad;
  tg.drawImage(src, ox, oy, w, h);
  /* Clamp perimeter strips outward so extended borders match the painting's exact top/bottom/side edges */
  tg.drawImage(tmp, ox, oy, w, 1, ox, 0, w, oy);
  tg.drawImage(tmp, ox, oy + h - 1, w, 1, ox, oy + h, w, oy);
  tg.drawImage(tmp, ox, 0, 1, tmp.height, 0, 0, ox, tmp.height);
  tg.drawImage(tmp, ox + w - 1, 0, 1, tmp.height, ox + w, 0, ox, tmp.height);

  const out = document.createElement('canvas');
  out.width = w + pad * 2;
  out.height = h + pad * 2;
  const og = out.getContext('2d');
  if (!og) return { texture, fillCanvas: null, owned: false };
  og.filter = 'blur(14px)';
  og.drawImage(tmp, -blurPad, -blurPad);
  return { texture: Texture.from(out), fillCanvas: out, owned: true };
}

/** "+2 🪵  +1 🧵" style material line */
function formatMaterials(materials: Record<string, number | undefined>, sign = ''): string {
  return Object.entries(materials)
    .filter(([, v]) => v)
    .map(([k, v]) => `${sign}${v} ${RESOURCE_MAP[k]?.emoji ?? k}`)
    .join('  ');
}

/** Rummaged boxes without a dedicated "cleared" sprite get a soft, dusty tint */
const SEARCHED_TINT = 0xcfc5b8;
const SHELTER_FLIP_MS = 180;

const MOTE_OFFSETS = [
  { rx: -0.34, ry: -0.34, dx: 7, dy: 14, speed: 0.21 },
  { rx: 0.08, ry: -0.78, dx: -5, dy: 17, speed: 0.17 },
  { rx: 0.34, ry: -0.54, dx: 6, dy: 13, speed: 0.24 },
] as const;

function hashHotspotSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/* ═══════════════════════════════════════════
   Hotspot & Particle Types
   ═══════════════════════════════════════════ */

interface AffordanceMote {
  sprite: Graphics;
  phase: number;
  speed: number;
  dx: number;
  dy: number;
  rx: number;
  ry: number;
  baseX: number;
  baseY: number;
}

interface FlipAnim {
  startMs: number;
  durationMs: number;
  fromSign: number;
  toSign: number;
}

interface HotspotNode {
  config: HotspotConfig;
  root: Container;
  propShadow: Sprite | null;
  propSprite: Sprite | null;
  /** Soft golden interactive affordance halo behind active rooftop containers & weeds */
  affordanceGlow: Sprite | null;
  /** Subtle sunlit dust motes drifting near active rooftop containers & weeds */
  affordanceMotes: AffordanceMote[];
  /** Unscaled size of the affordance halo `(w, h)` set in `layout` */
  affordanceBaseSize: { w: number; h: number };
  /** Seeded phase offset so neighboring props pulse asynchronously */
  seedPhase: number;
  /** Active horizontal scale-ease when flipping the Shelter */
  flipAnim: FlipAnim | null;
  /** The sprite URL this node should currently show (guards late texture loads) */
  spriteSrc: string;
  labelText: string;
  hovered: boolean;
  interacted: boolean;
  /** Station hotspots: floor blueprint shown while the station is still unbuilt (tier 0) */
  blueprint: Graphics | null;
  /** Fire pit T4 Sheltered Hearth overhead stone/slate rain hood */
  fireHood: Graphics | null;
  /** Station hotspots: warm window / lantern glows for the current tier */
  glows: { sprite: Sprite; anchor: { x: number; y: number; size: number } }[];
  /** Flexible build slots: the slot this hotspot is (empty, or hosting a placed station) */
  slot?: BuildSlotConfig;
}

interface SceneParticle {
  sprite: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  /** Smoke: soft fade in/out at this peak alpha and expand as it rises */
  smoke?: { peakAlpha: number; grow: number };
}

/* ═══════════════════════════════════════════
   ShelterScene — Interactive point-and-click
   ═══════════════════════════════════════════ */

export class ShelterScene {
  private readonly app: Application;
  private readonly radial: Texture;
  private readonly softShadow: Texture;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  /* Layers: bg (+ floorHit) → lighting → worldLayer (Y-sorted props & traveler) → warmth/fx → labels */
  private readonly bgLayer = new Container();
  private readonly floorHit = new Graphics();
  private bgSprite: Sprite | null = null;
  private bgFill: Sprite | null = null;
  private bgFillCanvas: HTMLCanvasElement | null = null;
  private bgFillOwnedTexture: Texture | null = null;
  private bgFeather: Sprite | null = null;
  private bgFeatherCanvas: HTMLCanvasElement | null = null;
  private bgFeatherOwnedTexture: Texture | null = null;
  private bgFeatherKey = '';
  private bgFallback: Graphics | null = null;
  private bgToken = 0;

  private readonly mulWash: Sprite;
  private readonly scrWash: Sprite;
  private readonly sunGlow: Sprite;
  private readonly warmth: Sprite;

  /* Y-sorted world layer (props + traveler share this container) */
  private readonly worldLayer = new Container();

  /* Traveler */
  private readonly travelerNode = new Container();
  private travelerSprite: Sprite | null = null;
  private travelerShadow: Sprite;
  private travelerCrossfading = false;
  private currentPose: TravelerPose = 'idle';
  /* Walk-cycle textures for the current traveler (empty until loaded) */
  private walkFrames: Texture[] = [];
  private walkFramesGender: TravelerGender | null = null;
  private walkFrameIndex = 0;
  private walkFrameElapsed = 0;
  private poseToken = 0;
  private poseScaleMultiplier = 1;
  private targetX = 0.575;
  private targetY = 0.715;
  private travelerFlipped = false;
  private walkingTo: { x: number; y: number } | null = null;
  /** Normalized units per ms for the current walk (null = normal pace) */
  private walkSpeed: number | null = null;
  private breathPhase = 0;
  private footstepAccum = 0;

  /* Hotspots */
  private readonly labelLayer = new Container();
  private hotspots: HotspotNode[] = [];
  private focusedHotspotId: string | null = null;
  private sceneConfig: ShelterSceneConfig | null = null;

  /* Multi-tier stations */
  private pendingStation: StationId | null = null;
  private onBuild: BuildCallback | null = null;
  private onSpend: SpendCallback | null = null;
  private onCook: CookCallback | null = null;
  private onStationState: StationStateCallback | null = null;
  private onStationOpen: StationOpenCallback | null = null;
  private onStationMenu: StationMenuCallback | null = null;
  private onSlotMenu: SlotMenuCallback | null = null;
  private onContainerMenu: ContainerMenuCallback | null = null;
  private onNotice: NoticeCallback | null = null;
  private onDoor: DoorCallback | null = null;
  private onReady: (() => void) | null = null;
  private onStage: StageCallback | null = null;
  private emittedStage: StageRect | null = null;
  private onHoverLabel: HoverLabelCallback | null = null;
  private emittedHover: SceneHoverLabel | null = null;
  /** The HUD's --ui-scale (top-row clearance) and its readable text scale (hover labels, reward lines) */
  private uiScale = 1;
  private textScale = 1;
  private readonly handleCanvasPointerLeave = (): void => {
    this.clearHotspotHover();
  };

  /* Fire, Stars, Fireflies & Burst Particles */
  private readonly starLayer = new Container();
  private readonly fireflyLayer = new Container();
  private readonly fxLayer = new Container();
  private stars: StarNode[] = [];
  private fireflies: FireflyNode[] = [];
  private fireLit = false;
  private fireFlames: Graphics | null = null;
  private fireGlow: Sprite | null = null;
  private particles: SceneParticle[] = [];
  /* Live rain / wind (above the props & traveler, below the labels) */
  private readonly weatherLayer: WeatherLayer;
  /** Reused every frame (no per-frame allocation) */
  private readonly weatherFrame: WeatherFrame = {
    dtMs: 0,
    elapsedSec: 0,
    width: 1,
    height: 1,
    stage: { x: 0, y: 0, width: 1, height: 1 },
    nightFactor: 0,
    floor: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
  };

  /* Interaction & Sleep State */
  private interactionLock = false;
  private actionPlaying = false;
  private pendingQueuedAction: (() => void) | null = null;
  private pendingCallback: (() => void) | null = null;
  private sleepMode = false;
  /** True while resting (reading) on Ground Tarp or beside the shelter during day/dusk */
  private restingOnShelter = false;
  /** True while choosing an alternate curated corner spot to relocate a built shelter */
  private movingShelter = false;
  /** Set when sleeping inside a shelter tier whose texture swaps to a sleeping variant (hides Traveler sprite) */
  private sleepingInShelter: { node: HotspotNode; baseSprite: string } | null = null;
  /** Hides the live Pixi Traveler while the timelapse restoration cutscene plays on top */
  private hideLiveTraveler = false;
  /** While asleep, sort just above the shelter so the traveler lies on its bedding */
  private sleepZ: number | null = null;
  private onRest: RestCallback | null = null;
  private onSleep: SleepCallback | null = null;

  /* State */
  private state: ShelterSceneState;
  private current: Lighting;
  private lightFrom: Lighting;
  private target: Lighting;
  private lightTweenMS = LIGHTING_TWEEN_MS;
  private warmthCurrent = 0;
  private elapsed = 0;
  private width: number;
  private height: number;
  private entryDone = false;
  private entryStarted = false;
  /** Backdrop texture resolved (or failed) — the stage veil may lift */
  private backdropReady = false;
  private terrace: TerraceState;
  private disposed = false;
  /** Cover-fitted backdrop rect — props, colliders and walk bounds are anchored to it */
  private stage: StageRect = { x: 0, y: 0, width: 1, height: 1 };

  /* Reward callback */
  private onReward: RewardCallback | null = null;

  constructor(app: Application, initial: ShelterSceneState) {
    this.app = app;
    this.radial = createRadialTexture();
    this.softShadow = createSoftShadowTexture();
    this.state = initial;
    const initLighting = PHASE_LIGHTING[initial.dayPhase];
    this.current = cloneLighting(initLighting);
    this.lightFrom = cloneLighting(initLighting);
    this.target = initLighting;
    this.warmthCurrent = this.warmthTarget();
    this.width = app.screen.width;
    this.height = app.screen.height;
    this.updateStageRect();
    this.terrace = loadTerraceState();

    /* Floor click catcher at base of bgLayer (no stage.hitArea so child hotspots receive hits) */
    this.floorHit.eventMode = 'static';
    this.floorHit.cursor = 'crosshair';
    this.floorHit.on('pointerdown', this.handleFloorPointerDown, this);
    this.bgLayer.addChild(this.floorHit);

    /* Lighting washes (non-interactive) */
    this.mulWash = new Sprite(Texture.WHITE);
    this.mulWash.blendMode = 'multiply';
    this.mulWash.eventMode = 'none';
    this.scrWash = new Sprite(Texture.WHITE);
    this.scrWash.blendMode = 'screen';
    this.scrWash.eventMode = 'none';
    this.sunGlow = new Sprite(this.radial);
    this.sunGlow.anchor.set(0.5);
    this.sunGlow.blendMode = 'screen';
    this.sunGlow.eventMode = 'none';
    this.warmth = new Sprite(this.radial);
    this.warmth.anchor.set(0.5);
    this.warmth.blendMode = 'add';
    this.warmth.tint = 0xffb060;
    this.warmth.eventMode = 'none';

    /* Y-sorted world layer */
    this.worldLayer.sortableChildren = true;

    /* Traveler container & soft feathered contact shadow (passive/none so props underneath stay clickable) */
    this.travelerNode.eventMode = 'none';
    this.travelerShadow = new Sprite(this.softShadow);
    this.travelerShadow.anchor.set(0.5, 0.5);
    this.travelerNode.addChild(this.travelerShadow);
    this.worldLayer.addChild(this.travelerNode);

    /* Non-interactive FX, night sky & label overlays */
    this.starLayer.eventMode = 'none';
    this.fireflyLayer.eventMode = 'none';
    this.fxLayer.eventMode = 'none';
    this.labelLayer.eventMode = 'none';
    this.weatherLayer = new WeatherLayer(this.radial);
    this.weatherLayer.setWeather(this.sceneWeather(initial), initial.reduceMotion);

    /* Stage layer order (`warmth` sits beneath `worldLayer` so additive glow never washes out props or Traveler) */
    app.stage.addChild(
      this.bgLayer,
      this.mulWash,
      this.scrWash,
      this.sunGlow,
      this.starLayer,
      this.warmth,
      this.worldLayer,
      this.fxLayer,
      this.weatherLayer.container,
      this.fireflyLayer,
      this.labelLayer,
    );

    this.sceneConfig = this.resolveSceneConfig(initial.siteId);
    this.preloadTravelerPoses(initial.gender);
    this.buildNightEffects();
    this.buildHotspots();
    this.loadTraveler(initial.gender, 'idle');
    this.restoreTerraceState();
    this.layout();
    this.applyLighting();
    /* Stage stays veiled until the backdrop is ready; the reveal then starts the entry walk */
    app.stage.alpha = 0;
    this.loadBackground(initial.siteId, initial.siteId === 'terrace' ? this.terrace.terraceStage : 1);

    this.app.canvas.addEventListener('pointerleave', this.handleCanvasPointerLeave);
    app.ticker.add(this.update, this);
  }

  /* ── Public API ── */

  setState(next: ShelterSceneState): void {
    const prev = this.state;
    this.state = next;
    if (next.siteId !== prev.siteId) {
      this.sceneConfig = this.resolveSceneConfig(next.siteId);
      this.loadBackground(next.siteId, next.siteId === 'terrace' ? this.terrace.terraceStage : 1);
      this.buildHotspots();
      this.restoreTerraceState();
      this.emitStationState();
    }
    if (next.gender !== prev.gender) {
      this.preloadTravelerPoses(next.gender);
      this.loadTraveler(next.gender, this.currentPose);
      if (this.sleepingInShelter) {
        const swapSrc = this.shelterSleepSwapSrc(this.sleepingInShelter.node);
        if (swapSrc) this.setHotspotSprite(this.sleepingInShelter.node, swapSrc);
      }
    }
    if (next.dayPhase !== prev.dayPhase || next.siteId !== prev.siteId || next.weather !== prev.weather) {
      this.refreshStationLabels();
    }
    const nextWeather = this.sceneWeather(next);
    this.weatherLayer.setWeather(nextWeather, next.reduceMotion);
    if (next.siteId === 'terrace' && this.fireLit && isOpenAirFirepit(this.fireTier()) && (nextWeather === 'rain' || nextWeather === 'wind')) {
      this.extinguishFireFromWeather(nextWeather, true);
    }
    const desired = this.sleepMode ? PHASE_LIGHTING.night : PHASE_LIGHTING[next.dayPhase];
    if (desired !== this.target || next.reduceMotion !== prev.reduceMotion) {
      this.startLightingTween(desired);
    }
    if (next.reduceMotion) {
      this.current = cloneLighting(this.target);
      this.lightFrom = cloneLighting(this.target);
      this.lightTweenMS = LIGHTING_TWEEN_MS;
      this.warmthCurrent = this.warmthTarget();
    }
    this.layout();
    this.applyLighting();
  }

  private startLightingTween(nextTarget: Lighting): void {
    this.lightFrom = cloneLighting(this.current);
    this.target = nextTarget;
    this.lightTweenMS = this.state.reduceMotion ? LIGHTING_TWEEN_MS : 0;
  }

  /** Live weather plays on the open-air Terrace only */
  private sceneWeather(state: ShelterSceneState): Weather {
    return state.siteId === 'terrace' ? state.weather : 'clear';
  }

  setRewardCallback(cb: RewardCallback): void {
    this.onReward = cb;
  }

  setRestCallback(cb: RestCallback): void {
    this.onRest = cb;
  }

  setSleepCallback(cb: SleepCallback): void {
    this.onSleep = cb;
  }

  setBuildCallback(cb: BuildCallback): void {
    this.onBuild = cb;
  }

  setSpendCallback(cb: SpendCallback): void {
    this.onSpend = cb;
  }

  setCookCallback(cb: CookCallback): void {
    this.onCook = cb;
  }

  setStationOpenCallback(cb: StationOpenCallback): void {
    this.onStationOpen = cb;
  }

  setStationMenuCallback(cb: StationMenuCallback): void {
    this.onStationMenu = cb;
  }

  setSlotMenuCallback(cb: SlotMenuCallback): void {
    this.onSlotMenu = cb;
  }

  setContainerMenuCallback(cb: ContainerMenuCallback): void {
    this.onContainerMenu = cb;
  }

  /** Keeps a rooftop box or crate's warm affordance highlighted while its action menu is open */
  setFocusedHotspot(hotspotId: string | null): void {
    const next = hotspotId ?? null;
    if (next === this.focusedHotspotId) return;
    this.focusedHotspotId = next;
    this.updateHotspotAffordances();
  }

  setCanAffordCallback(_cb: (cost: Partial<Record<ResourceId, number>>) => boolean): void {}

  setStationStateCallback(cb: StationStateCallback): void {
    this.onStationState = cb;
    this.emitStationState();
  }

  setNoticeCallback(cb: NoticeCallback): void {
    this.onNotice = cb;
  }

  setDoorCallback(cb: DoorCallback | null): void {
    this.onDoor = cb;
  }

  /** Fires with the fitted stage now and after every refit (resize, backdrop load) */
  setStageCallback(cb: StageCallback | null): void {
    this.onStage = cb;
    this.emittedStage = { ...this.stage };
    cb?.({ ...this.stage });
  }

  /** Fires whenever a hotspot tooltip appears, moves, changes text, or clears */
  setHoverLabelCallback(cb: HoverLabelCallback | null): void {
    this.onHoverLabel = cb;
    this.emittedHover = null;
    this.emitHoverLabel();
  }

  /** Match the DOM HUD's proportional scale (labels and floating reward text) */
  setUiScale(scale: number): void {
    if (!(scale > 0) || scale === this.uiScale) return;
    this.uiScale = scale;
    this.textScale = uiTextScaleFor(scale);
    this.layout();
  }

  /** Fires once the stage backdrop is decoded and the scene starts fading in */
  setReadyCallback(cb: () => void): void {
    this.onReady = cb;
    if (this.backdropReady) cb();
  }

  private stageForBackdrop(): TerraceStage {
    return this.state.siteId === 'terrace' ? this.terrace.terraceStage : 1;
  }

  private repairSpawnsAfterStationChange(): void {
    if (this.state.siteId !== 'terrace' || !this.terrace.spawns) return;
    const repaired = repairTerraceSpawns(
      this.terrace.spawns,
      Math.random,
      this.stageForBackdrop(),
      this.terrace,
    );
    if (repaired === this.terrace.spawns) return;
    this.terrace.spawns = repaired;
    this.sceneConfig = this.resolveSceneConfig(this.state.siteId);
    for (const hs of this.hotspots) {
      const updated = repaired[hs.config.id];
      if (!updated) continue;
      const nextCfg = this.sceneConfig?.hotspots.find((h) => h.id === hs.config.id);
      if (nextCfg) hs.config = nextCfg;
      else hs.config = { ...hs.config, position: { x: updated.x, y: updated.y } };
    }
  }

  /**
   * Spend materials & advance the rooftop terrace restoration stage (e.g. Stage 1 → 2 or 2 → 3),
   * swapping the backdrop smoothly beneath built structures and unlocking stage stations.
   */
  restoreTerraceStage(nextStage: TerraceStage = 2): boolean {
    if (this.disposed || this.state.siteId !== 'terrace') return false;
    if (this.terrace.terraceStage >= nextStage) return false;
    const cost = nextTerraceStageCost((nextStage - 1) as TerraceStage);
    if (cost && !(this.onSpend?.(cost) ?? false)) return false;

    this.terrace.terraceStage = nextStage;
    this.repairSpawnsAfterStationChange();
    saveTerraceState(this.terrace);
    this.loadBackground('terrace', nextStage);
    for (const hs of this.hotspots) {
      if (hs.slot) this.applySlot(hs, false);
    }
    for (const station of this.sceneConfig?.stations ?? []) {
      if (station.assignableId) continue;
      const hs = this.stationHotspot(station);
      if (hs) this.applyStationTier(hs, station, false);
    }
    this.syncShelterSpots();
    this.refreshStationLabels();
    this.emitStationState();
    this.layout();
    this.applyLighting();
    return true;
  }

  private refreshTravelerVisibility(): void {
    this.travelerNode.visible = !this.sleepingInShelter && !this.hideLiveTraveler;
  }

  /** Hide or reveal the live Pixi Traveler during a full-screen restoration timelapse cutscene */
  setTravelerHiddenForCutscene(hidden: boolean): void {
    this.hideLiveTraveler = hidden;
    if (this.disposed) return;
    this.refreshTravelerVisibility();
  }

  /** Settle the Traveler peacefully reading right beside the Fire Pit after restoring the terrace */
  settleByFirepitReading(): void {
    if (this.disposed || this.state.siteId !== 'terrace') return;
    const fp = this.firepitNode();
    const base = fp?.config.position ?? { x: 0.497, y: 0.765 };
    const stand = fp?.config.standOffset ?? { dx: -0.056, dy: 0.014 };
    const pos = this.clampFloorTarget(base.x + stand.dx, base.y + stand.dy);
    this.walkingTo = null;
    this.walkSpeed = null;
    this.pendingCallback = null;
    if (this.sleepingInShelter) {
      this.setHotspotSprite(this.sleepingInShelter.node, this.sleepingInShelter.baseSprite);
      this.sleepingInShelter = null;
    }
    this.sleepMode = false;
    this.restingOnShelter = false;
    this.sleepZ = null;
    this.actionPlaying = false;
    this.pendingQueuedAction = null;
    this.cancelActiveWalk();
    this.targetX = pos.x;
    this.targetY = pos.y;
    this.travelerFlipped = false;
    this.setPose('read');
    this.layoutTraveler();
    this.refreshTravelerVisibility();
  }

  private cancelActiveWalk(): void {
    this.walkingTo = null;
    this.walkSpeed = null;
    this.pendingCallback = null;
    this.interactionLock = false;
  }

  private unlockInteraction(): void {
    this.interactionLock = false;
    this.actionPlaying = false;
    const queued = this.pendingQueuedAction;
    this.pendingQueuedAction = null;
    if (queued && !this.disposed) queued();
  }

  private canProceedOrQueue(queuedRun: () => void): 'run' | 'queued' | 'blocked' {
    if (this.disposed || this.sleepMode) return 'blocked';
    if (!this.entryDone || this.actionPlaying || this.pendingStation !== null) {
      this.pendingQueuedAction = queuedRun;
      return 'queued';
    }
    if (this.interactionLock) this.cancelActiveWalk();
    return 'run';
  }

  /**
   * Walk over and build a station's next tier. Returns false if the scene is busy,
   * the station is locked for the current terrace stage, or unknown/maxed; materials
   * are paid on arrival.
   */
  requestBuild(stationId: string): boolean {
    if (this.disposed) return false;
    const station = this.sceneConfig?.stations?.find((s) => s.id === stationId);
    const hs = station && this.stationHotspot(station);
    if (!station || !hs) return false;
    const next = nextUnlockedStationTier(station, this.tierOf(station.id), this.stageForBackdrop());
    if (!next) return false;
    const gate = this.canProceedOrQueue(() => {
      void this.requestBuild(stationId);
    });
    if (gate === 'blocked') return false;
    if (gate === 'queued') return true;
    this.walkAndBuild(station, hs, next, station.buildStandOffset ?? hs.config.standOffset ?? { dx: 0, dy: 0.045 });
    return true;
  }

  /**
   * Walk to an empty build slot and place a not-yet-built station there (Tier 1).
   * Returns false if Stage 1 slots are still deferred, the slot is taken, or the station is built.
   */
  requestBuildInSlot(slotId: string, stationId: AssignableStationId): boolean {
    if (this.disposed || this.stageForBackdrop() < 2) return false;
    const hs = this.hotspots.find((h) => h.slot?.id === slotId);
    const station = this.sceneConfig?.stations?.find((s) => s.assignableId === stationId);
    if (!hs?.slot || !station || hs.config.type !== 'slot' || this.tierOf(station.id) !== 0) return false;
    if (!placeStationInSlot(this.terrace.slotAssignments, slotId, stationId)) return false;
    const next = nextUnlockedStationTier(station, 0, this.stageForBackdrop());
    if (!next) return false;
    const gate = this.canProceedOrQueue(() => {
      void this.requestBuildInSlot(slotId, stationId);
    });
    if (gate === 'blocked') return false;
    if (gate === 'queued') return true;
    this.walkAndBuild(station, hs, next, hs.slot.standOffset, slotId);
    return true;
  }

  private walkAndBuild(
    station: StationConfig,
    hs: HotspotNode,
    next: StationTierConfig,
    standOffset: { dx: number; dy: number },
    slotId?: string,
  ): void {
    if (
      this.sleepMode ||
      this.restingOnShelter ||
      this.sleepingInShelter ||
      this.currentPose === 'sleep' ||
      this.currentPose === 'read'
    ) {
      this.wakeUp();
    }
    for (const h of this.hotspots) if (h.hovered) this.onHotspotHover(h, false);

    this.interactionLock = true;
    this.pendingStation = station.id;
    this.emitStationState();

    const pos = hs.config.position;
    const stand = this.clampFloorTarget(pos.x + standOffset.dx, pos.y + standOffset.dy);
    const arrive = () => {
      if (Math.abs(pos.x - this.targetX) > 0.005) {
        this.travelerFlipped = pos.x < this.targetX;
        this.layoutTraveler();
      }
      this.performBuild(station, hs, next, slotId);
    };
    if (Math.hypot(stand.x - this.targetX, stand.y - this.targetY) < 0.015) {
      arrive();
    } else {
      this.walkTo(stand.x, stand.y, arrive);
    }
  }

  /** Run a station action chosen from the in-world PropActionMenu */
  performStationAction(stationId: string, action: StationMenuAction): boolean {
    if (this.disposed) return false;
    if (action === 'upgrade') return this.requestBuild(stationId);
    if (action === 'craft-axe' && stationId === 'workbench') {
      return this.requestCraftAxe();
    }
    if (action === 'flip' && stationId === 'shelter') {
      return this.flipShelter();
    }
    if (action === 'move' && stationId === 'shelter') {
      return this.beginMoveShelter();
    }

    const station = this.sceneConfig?.stations?.find((s) => s.id === stationId);
    const hs = station && this.stationHotspot(station);
    if (!station || !hs || this.tierOf(station.id) === 0) return false;

    if (hs.config.type === 'planter' && !this.terrace.planterReady) {
      this.showFloatingText(this.stationTop(hs, 0.6), 'Growing — ready tomorrow');
      return false;
    }
    if (hs.config.type === 'barrel' && !this.terrace.barrelReady) {
      this.showFloatingText(this.stationTop(hs, 0.6), 'Filling — ready tomorrow');
      return false;
    }

    if (action === 'sit' && hs.config.type === 'firepit') {
      if (!this.fireLit) return false;
      const gate = this.canProceedOrQueue(() => {
        void this.performStationAction(stationId, action);
      });
      if (gate === 'blocked') return false;
      if (gate === 'queued') return true;
      this.walkToHotspotAndRun(hs, false, () => {
        this.actionPlaying = true;
        this.setPose('sit');
        this.after(200, () => {
          this.unlockInteraction();
        });
      });
      return true;
    }

    if (action === 'primary' && hs.config.type === 'firepit' && !this.fireLit && this.sceneWeather(this.state) === 'rain' && isOpenAirFirepit(this.fireTier())) {
      this.refuseWetFireLighting(hs);
      return false;
    }

    if (action === 'extinguish' && hs.config.type === 'firepit') {
      if (!this.fireLit) return false;
      const gate = this.canProceedOrQueue(() => {
        void this.performStationAction(stationId, action);
      });
      if (gate === 'blocked') return false;
      if (gate === 'queued') return true;
      this.walkToHotspotAndRun(hs, false, () => this.interactFirepit(hs));
      return true;
    }

    const gate = this.canProceedOrQueue(() => {
      void this.performStationAction(stationId, action);
    });
    if (gate === 'blocked') return false;
    if (gate === 'queued') return true;

    const isRestTurn = hs.config.type === 'sleep' && this.state.dayPhase !== 'night';
    const tier = station.id === 'shelter' ? this.tierOf('shelter') : 0;
    const useRestSpot = isRestTurn && tier >= 2;
    this.walkToHotspotAndRun(hs, useRestSpot, () => {
      if (isRestTurn) this.interactRest(hs);
      else this.executeInteraction(hs);
    });
    return true;
  }

  /** Flip the Shelter horizontally with a smooth 180ms scale-ease & subtle dust puff (instant under Reduce Motion) */
  flipShelter(): boolean {
    if (this.disposed || this.state.siteId !== 'terrace' || this.tierOf('shelter') === 0) return false;
    const prevFlip = this.terrace.shelterFlipX;
    this.terrace.shelterFlipX = !prevFlip;
    saveTerraceState(this.terrace);
    const shelter = this.sceneConfig?.stations?.find((s) => s.id === 'shelter');
    const hs = shelter && this.stationHotspot(shelter);
    if (hs) {
      const prevSign = hs.flipAnim ? this.flipAnimSign(hs.flipAnim, performance.now()) : (prevFlip ? -1 : 1);
      hs.config.flipX = this.terrace.shelterFlipX;
      const nextSign = hs.config.flipX ? -1 : 1;
      if (this.state.reduceMotion) {
        hs.flipAnim = null;
      } else {
        hs.flipAnim = {
          startMs: performance.now(),
          durationMs: SHELTER_FLIP_MS,
          fromSign: prevSign,
          toSign: nextSign,
        };
        this.spawnFlipDust(hs.config.position, this.hotspotPropHeight(hs));
      }
      this.applyHotspotSpriteScale(hs);
      this.layoutStationGlows(hs);
    }
    playClothRustle();
    this.emitStationState();
    return true;
  }

  /** Reveal the 2 alternate curated Shelter spots so the player can relocate their camp */
  beginMoveShelter(): boolean {
    if (this.disposed || this.state.siteId !== 'terrace' || this.tierOf('shelter') === 0) return false;
    this.movingShelter = true;
    this.syncShelterSpots();
    this.onNotice?.('Pick another corner marker to move your shelter', '📍');
    this.emitStationState();
    this.layout();
    return true;
  }

  /** Cancel Shelter move mode if active */
  cancelMoveShelter(): void {
    if (!this.movingShelter) return;
    this.movingShelter = false;
    this.syncShelterSpots();
    this.emitStationState();
  }

  /** Relocate the built Shelter (or pre-build corner) to another curated spot */
  private moveShelterToSpot(slotId: ShelterSlotId): boolean {
    if (this.disposed || this.state.siteId !== 'terrace') return false;
    const spot = shelterSpotConfig(slotId, this.stageForBackdrop());
    const shelter = this.sceneConfig?.stations?.find((s) => s.id === 'shelter');
    const hs = shelter && this.stationHotspot(shelter);
    if (!shelter || !hs) return false;

    this.terrace.shelterSlotId = spot.id;
    this.movingShelter = false;
    this.repairSpawnsAfterStationChange();
    saveTerraceState(this.terrace);
    this.applyStationTier(hs, shelter, this.tierOf('shelter') > 0);
    this.syncShelterSpots();
    this.refreshStationLabels();
    this.emitStationState();
    if (this.tierOf('shelter') > 0) playBuild();
    return true;
  }

  /** Walk to the built Crafting Workbench and craft the one-time Axe */
  private requestCraftAxe(): boolean {
    if (this.disposed || this.state.siteId !== 'terrace') return false;
    if (this.tierOf('workbench') < 1 || this.terrace.hasAxe) return false;
    const workbench = this.sceneConfig?.stations?.find((s) => s.id === 'workbench');
    const hs = workbench && this.stationHotspot(workbench);
    if (!workbench || !hs) return false;

    const gate = this.canProceedOrQueue(() => {
      void this.requestCraftAxe();
    });
    if (gate === 'blocked') return false;
    if (gate === 'queued') return true;

    this.walkToHotspotAndRun(hs, false, () => {
      this.actionPlaying = true;
      this.setPose('search');
      playBuild();
      this.after(850, () => {
        if (!this.terrace.hasAxe && (this.onSpend?.(AXE_CRAFT_COST) ?? false)) {
          this.terrace.hasAxe = true;
          saveTerraceState(this.terrace);
          playClaim();
          playAxeChop();
          const lift = this.stationTop(hs, 0.72);
          this.spawnSparkles(lift, [0xffd89a, 0xfff1c8, 0xc98a52]);
          this.showFloatingText(lift, '🪓 Crafted Axe!');
          this.refreshSearchedCratesForAxe();
          this.refreshStationLabels();
        } else {
          this.showFloatingText(this.stationTop(hs, 0.6), 'Need more materials');
        }
        this.setPose('idle');
        this.unlockInteraction();
        this.emitStationState();
      });
    });
    return true;
  }

  /** Walk to a rooftop cardboard box / wooden crate and run Search, Clean, or Break Down */
  performContainerAction(hotspotId: string, action: 'search' | 'clean' | 'chop'): boolean {
    if (this.disposed) return false;
    const hs = this.hotspots.find((h) => h.config.id === hotspotId);
    if (!hs || hs.config.type !== 'searchable') return false;
    if (action === 'search' && hs.interacted) return false;
    if (action === 'clean' && (!hs.interacted || !hs.config.cleanableWhenSearched)) return false;
    if (action === 'chop' && (!this.isEmptiedCrate(hs) || !this.terrace.hasAxe)) return false;

    const gate = this.canProceedOrQueue(() => {
      void this.performContainerAction(hotspotId, action);
    });
    if (gate === 'blocked') return false;
    if (gate === 'queued') return true;

    if (action === 'search') {
      this.walkToHotspotAndRun(hs, false, () => this.interactSearch(hs));
      return true;
    }
    if (action === 'chop') {
      this.walkToHotspotAndRun(hs, false, () => this.interactChopCrate(hs));
      return true;
    }
    this.walkToHotspotAndRun(hs, false, () => this.interactCleanBox(hs));
    return true;
  }

  /** Cook a grill recipe (called from the Cooking popover while standing at the grill) */
  cook(recipeId: string): StationActionResult {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe || this.disposed) return { ok: false, message: 'Unknown recipe' };
    if (this.terrace.grillTier < recipe.minTier) return { ok: false, message: stationRequirementHint('grill', recipe.minTier) };
    if (recipe.needsFire && !this.fireLit) return { ok: false, message: 'Light the fire pit first' };
    if (!(this.onCook?.(recipe) ?? false)) return { ok: false, message: 'Not enough ingredients' };

    playCook();
    const hs = this.hotspots.find((h) => h.config.type === 'grill');
    if (hs) {
      const lift = this.stationTop(hs, 0.85);
      this.spawnSteam(lift);
      const gains = [recipe.stamina ? `+${recipe.stamina} ⚡` : '', recipe.strength ? `+${recipe.strength} ❤️` : '']
        .filter(Boolean)
        .join('  ');
      this.showFloatingText(lift, `${recipe.icon} ${gains}`);
    }
    return { ok: true };
  }

  /** Craft a permanent mending perk (called from the Mending popover) */
  craftPerk(perkId: string): StationActionResult {
    const perk = MENDING_PERKS.find((p) => p.id === perkId);
    if (!perk || this.disposed) return { ok: false, message: 'Unknown craft' };
    if (this.terrace.craftedPerks.includes(perk.id)) return { ok: false, message: 'Already crafted' };
    if (this.terrace.sewingTier < perk.minTier) return { ok: false, message: stationRequirementHint('sewing', perk.minTier) };
    if (!(this.onSpend?.(perk.cost) ?? false)) return { ok: false, message: 'Not enough materials' };

    this.terrace.craftedPerks.push(perk.id);
    saveTerraceState(this.terrace);
    playSew();
    const hs = this.hotspots.find((h) => h.config.type === 'sewing');
    if (hs) {
      const lift = this.stationTop(hs, 0.8);
      this.spawnSparkles(lift, [0xf3c7a8, 0xfff1dc, 0xd99a7a]);
      this.showFloatingText(lift, `${perk.icon} ${perk.name}`);
    }
    this.emitStationState();
    return { ok: true };
  }

  /**
   * Fit the renderer to its container. `resolution` (device pixel ratio, capped by the caller)
   * changes when the window moves between a laptop screen and an external monitor; the renderer
   * re-rasterizes at it while every sprite keeps its CSS-px size, and hit-testing follows.
   */
  resize(width: number, height: number, resolution?: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const res = resolution && resolution > 0 ? resolution : this.app.renderer.resolution;
    if (w === this.width && h === this.height && res === this.app.renderer.resolution) return;
    this.width = w;
    this.height = h;
    this.app.renderer.resize(w, h, res);
    this.layout();
    this.applyLighting();
  }

  destroy(): void {
    this.disposed = true;
    this.actionPlaying = false;
    this.pendingQueuedAction = null;
    this.bgToken++;
    this.poseToken++;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    setCampfireAudio(false);
    this.app.canvas.removeEventListener('pointerleave', this.handleCanvasPointerLeave);
    this.app.ticker.remove(this.update, this);
    this.floorHit.off('pointerdown', this.handleFloorPointerDown, this);
    this.onHoverLabel?.(null);
    this.onHoverLabel = null;
    this.hotspots = [];
    this.bgFill?.destroy();
    this.bgFillOwnedTexture?.destroy(true);
    this.bgFillOwnedTexture = null;
    this.bgFillCanvas = null;
    this.bgFeather?.destroy();
    this.bgFeatherOwnedTexture?.destroy(true);
    this.bgFeatherOwnedTexture = null;
    this.bgFeatherCanvas = null;
    this.particles = [];
    this.weatherLayer.destroy();
    this.app.destroy({ removeView: true }, { children: true, texture: false, textureSource: false });
    this.radial.destroy(true);
    this.softShadow.destroy(true);
  }

  private after(ms: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
  }

  /* ── Stage space (cover-fitted backdrop) ── */

  /** Recompute where the backdrop is drawn: cover framing that always keeps the scene's safe area on screen */
  private updateStageRect(): void {
    const { width: W, height: H } = this;
    const tex = this.bgSprite?.texture;
    const texW = tex?.width || DEFAULT_STAGE_ASPECT;
    const texH = tex?.height || 1;
    this.stage = fitStage(W, H, texW, texH, this.sceneConfig?.safeArea);
  }

  /** Normalized stage coords → screen pixels */
  private toPx(nx: number, ny: number): { x: number; y: number } {
    const s = this.stage;
    return { x: s.x + nx * s.width, y: s.y + ny * s.height };
  }

  /** Screen pixels → normalized stage coords */
  private toNorm(px: number, py: number): { x: number; y: number } {
    const s = this.stage;
    return { x: (px - s.x) / s.width, y: (py - s.y) / s.height };
  }

  /* ── Background ── */

  private loadBackground(siteId: SiteId | null, terraceStage: TerraceStage = 1): void {
    const token = ++this.bgToken;
    this.drawFallback();
    if (!siteId) {
      this.revealStage();
      return;
    }

    Assets.load<Texture>(sceneBackdropSrc(siteId, terraceStage))
      .then((texture) => {
        if (this.disposed || token !== this.bgToken || !texture) return;
        if (this.bgSprite) {
          this.bgSprite.destroy();
          this.bgSprite = null;
        }
        this.bgFill?.destroy();
        this.bgFillOwnedTexture?.destroy(true);
        this.bgFillOwnedTexture = null;
        this.bgFillCanvas = null;
        this.bgFeather?.destroy();
        this.bgFeather = null;
        this.bgFeatherOwnedTexture?.destroy(true);
        this.bgFeatherOwnedTexture = null;
        this.bgFeatherCanvas = null;
        this.bgFeatherKey = '';
        /* Soft edge-clamped match-tone copy behind the painting — no dark halo at viewport borders */
        const fillBuilt = buildSoftEdgeFillTexture(texture);
        if (fillBuilt.owned) this.bgFillOwnedTexture = fillBuilt.texture;
        this.bgFillCanvas = fillBuilt.fillCanvas;
        const fill = new Sprite(fillBuilt.texture);
        fill.anchor.set(0.5);
        fill.eventMode = 'none';
        fill.tint = 0xffffff;
        fill.visible = false;
        this.bgFill = fill;

        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        sprite.eventMode = 'none';
        this.bgSprite = sprite;

        const base = this.bgFallback ? 1 : 0;
        this.bgLayer.addChildAt(fill, base);
        this.bgLayer.addChildAt(sprite, base + 1);

        if (fillBuilt.fillCanvas) {
          const featherCanvas = document.createElement('canvas');
          featherCanvas.width = SOFT_FILL_W;
          featherCanvas.height = SOFT_FILL_H;
          const featherTex = Texture.from(featherCanvas);
          this.bgFeatherCanvas = featherCanvas;
          this.bgFeatherOwnedTexture = featherTex;
          const feather = new Sprite(featherTex);
          feather.anchor.set(0.5);
          feather.eventMode = 'none';
          feather.visible = false;
          this.bgFeather = feather;
          this.bgLayer.addChildAt(feather, base + 2);
        }

        this.layout();
        this.revealStage();
        if (siteId === 'terrace' && terraceStage === 1) {
          void Assets.load<Texture>(terraceStageBackdrop(2)).catch(() => {});
        }
      })
      .catch(() => {
        /* Keep the neutral backdrop rather than veiling the scene forever */
        if (!this.disposed && token === this.bgToken) this.revealStage();
      });
  }

  /** Soft neutral base under the backdrop (only visible if the stage art fails to load) */
  private drawFallback(): void {
    if (!this.bgFallback) {
      this.bgFallback = new Graphics();
      this.bgFallback.eventMode = 'none';
      this.bgLayer.addChildAt(this.bgFallback, 0);
    }
    this.bgFallback.clear();
    this.bgFallback.rect(0, 0, this.width, this.height).fill(NEUTRAL_BACKDROP);
  }

  /** Lift the veil once the backdrop is ready, and only then let the traveler arrive */
  private revealStage(): void {
    this.backdropReady = true;
    this.app.stage.alpha = 1;
    this.onReady?.();
    if (!this.entryStarted) {
      this.entryStarted = true;
      this.startEntryAnimation();
    }
  }

  /* ── Traveler ── */

  private preloadTravelerPoses(gender: TravelerGender): void {
    for (const p of TRAVELER_POSES) {
      void Assets.load<Texture>(travelerSpriteSrc(gender, p)).catch(() => {});
    }
    Promise.all(travelerWalkFrames(gender).map((src) => Assets.load<Texture>(src)))
      .then((frames) => {
        /* Ignore a late load for a traveler who has since been swapped */
        if (this.disposed || this.state.gender !== gender || frames.some((f) => !f)) return;
        this.walkFrames = frames;
        this.walkFramesGender = gender;
      })
      .catch(() => { /* fall back to the single walk pose */ });
  }

  /** Animate the 4-frame walk cycle (otherwise the single still stride is used) */
  private walkCycleReady(): boolean {
    return !this.state.reduceMotion && this.walkFrames.length === 4 && this.walkFramesGender === this.state.gender;
  }

  private loadTraveler(gender: TravelerGender, pose: TravelerPose): void {
    const token = ++this.poseToken;
    const prevPose = this.currentPose;
    const animatedWalk = pose === 'walk' && this.walkCycleReady();
    const src = animatedWalk ? travelerWalkFrames(gender)[0] : travelerSpriteSrc(gender, pose);
    this.currentPose = pose;
    if (pose === 'walk') {
      this.walkFrameIndex = 0;
      this.walkFrameElapsed = 0;
    }

    Assets.load<Texture>(src)
      .then((texture) => {
        if (this.disposed || token !== this.poseToken || !texture) return;
        const old = this.travelerSprite;
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 1);
        sprite.alpha = old && !this.state.reduceMotion ? 0 : 1;
        sprite.tint = this.computeAmbientTint(this.weatherLayer.overcast);
        this.travelerSprite = sprite;
        this.travelerNode.addChild(sprite);

        const shouldCrossfade =
          Boolean(old && !this.state.reduceMotion && POSE_HEIGHT_SCALE[prevPose] === POSE_HEIGHT_SCALE[pose]);
        if (shouldCrossfade && old) {
          this.travelerCrossfading = true;
          this.poseScaleMultiplier = 0.96;
          this.layoutTraveler(0, prevPose);
          const fadeDuration = 210;
          const start = performance.now();
          const crossfade = () => {
            if (this.disposed || this.travelerSprite !== sprite) {
              if (!old.destroyed) old.destroy();
              return;
            }
            const progress = this.state.reduceMotion ? 1 : Math.min(1, (performance.now() - start) / fadeDuration);
            sprite.alpha = Math.min(1, progress * 1.45);
            old.alpha = Math.max(0, 1 - progress * 1.1);
            this.poseScaleMultiplier = 0.96 + 0.04 * progress;
            this.layoutTraveler(progress, prevPose);
            if (progress < 1) {
              requestAnimationFrame(crossfade);
            } else {
              this.travelerCrossfading = false;
              sprite.alpha = 1;
              this.poseScaleMultiplier = 1;
              if (!old.destroyed) old.destroy();
              this.layoutTraveler(1, pose);
            }
          };
          requestAnimationFrame(crossfade);
        } else {
          /* Pose transitions across standing/kneeling/reading swap atomically on one frame so no standing afterimage flashes */
          this.travelerCrossfading = false;
          this.poseScaleMultiplier = 1;
          sprite.alpha = 1;
          if (old && !old.destroyed) old.destroy();
          this.layoutTraveler(1, pose);
        }
      })
      .catch(() => { /* keep current sprite */ });
  }

  private travelerDepthScale(): number {
    return this.state.siteId === 'terrace' ? depthScale(this.targetY) : 1;
  }

  private layoutTraveler(shadowBlend = 1, fromPose: TravelerPose = this.currentPose): void {
    const { x: px, y: py } = this.toPx(this.targetX, this.targetY);
    this.travelerNode.position.set(px, py);
    this.refreshTravelerVisibility();
    if (this.entryDone) this.travelerNode.alpha = 1;
    this.travelerNode.zIndex =
      (this.sleepMode || this.restingOnShelter) && this.sleepZ !== null ? this.sleepZ : Math.round(py);

    const dScale = this.travelerDepthScale();
    const baseStandingHeight = this.stage.height * BASE_STANDING_HEIGHT_RATIO * dScale;
    const targetHeight = baseStandingHeight * POSE_HEIGHT_SCALE[this.currentPose];
    if (this.travelerSprite) {
      if (!this.travelerCrossfading) this.travelerSprite.alpha = 1;
      const tex = this.travelerSprite.texture;
      const scale = (targetHeight / (tex.height || 1)) * this.poseScaleMultiplier;
      this.travelerSprite.scale.set(
        scale * (this.travelerFlipped ? -1 : 1),
        scale,
      );
      this.travelerSprite.position.set(0, 0);
    }

    /* Single feathered radial warm-sepia contact shadow tucked under the Traveler */
    const fromSh = POSE_SHADOW[fromPose];
    const toSh = POSE_SHADOW[this.currentPose];
    const rx = baseStandingHeight * lerp(fromSh.rx, toSh.rx, shadowBlend);
    const ry = baseStandingHeight * lerp(fromSh.ry, toSh.ry, shadowBlend);
    const alpha = lerp(fromSh.alpha, toSh.alpha, shadowBlend);
    const shW = rx * 2.15;
    const shH = ry * 2.25;
    this.travelerShadow.width = shW;
    this.travelerShadow.height = shH;
    this.travelerShadow.alpha = Math.min(0.3, Math.max(0.22, alpha));
    this.travelerShadow.position.set(0, -Math.max(1, shH * 0.08));
  }

  private setPose(pose: TravelerPose): void {
    if (pose === this.currentPose) return;
    this.loadTraveler(this.state.gender, pose);
  }

  /* ── Hotspots ── */

  private buildHotspots(): void {
    for (const hs of this.hotspots) {
      for (const g of hs.glows) g.sprite.destroy();
      hs.root.destroy({ children: true });
    }
    this.hotspots = [];
    this.fireFlames = null;

    if (!this.sceneConfig) return;

    for (const cfg of this.sceneConfig.hotspots) {
      this.hotspots.push(this.createHotspotNode(cfg));
    }
    this.emitHoverLabel();
  }

  private createHotspotNode(cfg: HotspotConfig, onSpriteReady?: () => void): HotspotNode {
    const root = new Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new Circle(0, -20, 42);

    const slot = cfg.type === 'slot' ? this.sceneConfig?.buildSlots?.find((s) => s.id === cfg.id) : undefined;

    /* Stations, build slots & Shelter spots get a compact floor marker while empty */
    let blueprint: Graphics | null = null;
    if (cfg.station || slot || cfg.type === 'shelter-spot') {
      blueprint = new Graphics();
      blueprint.eventMode = 'none';
      blueprint.visible = false;
      root.addChild(blueprint);
    }

    let propShadow: Sprite | null = null;
    let propSprite: Sprite | null = null;
    let fireHood: Graphics | null = null;
    let affordanceGlow: Sprite | null = null;
    const affordanceMotes: AffordanceMote[] = [];
    const wantsAffordance = cfg.type === 'weeds' || cfg.type === 'searchable';
    const seed = hashHotspotSeed(cfg.id);

    if (cfg.propSprite || cfg.station || slot) {
      if (wantsAffordance) {
        affordanceGlow = new Sprite(this.radial);
        affordanceGlow.anchor.set(0.5, 0.5);
        affordanceGlow.blendMode = 'add';
        affordanceGlow.tint = 0xffd27e;
        affordanceGlow.eventMode = 'none';
        affordanceGlow.visible = false;
        affordanceGlow.alpha = 0;
        root.addChild(affordanceGlow);
      }
      propShadow = new Sprite(this.softShadow);
      propShadow.anchor.set(0.5, 0.5);
      propShadow.eventMode = 'none';
      propShadow.visible = false;
      root.addChild(propShadow);
      propSprite = Sprite.from(Texture.EMPTY);
      propSprite.anchor.set(0.5, 1);
      propSprite.eventMode = 'none';
      root.addChild(propSprite);

      if (cfg.id === 'firepit') {
        fireHood = new Graphics();
        fireHood.eventMode = 'none';
        fireHood.visible = false;
        root.addChild(fireHood);
      }

      if (wantsAffordance) {
        for (let i = 0; i < MOTE_OFFSETS.length; i++) {
          const layoutCfg = MOTE_OFFSETS[i];
          const g = new Graphics();
          g.circle(0, 0, 3.2).fill({ color: 0xffda86, alpha: 0.28 });
          g.circle(0, 0, 1.3).fill({ color: 0xfff5d4, alpha: 0.92 });
          g.eventMode = 'none';
          g.visible = false;
          g.alpha = 0;
          root.addChild(g);
          affordanceMotes.push({
            sprite: g,
            phase: (seed + i * 0.34) % 1,
            speed: layoutCfg.speed,
            dx: layoutCfg.dx,
            dy: layoutCfg.dy,
            rx: layoutCfg.rx,
            ry: layoutCfg.ry,
            baseX: 0,
            baseY: 0,
          });
        }
      }
    }

    const node: HotspotNode = {
      config: cfg,
      root,
      propShadow,
      propSprite,
      affordanceGlow,
      affordanceMotes,
      affordanceBaseSize: { w: 54, h: 42 },
      seedPhase: seed * Math.PI * 2,
      flipAnim: null,
      spriteSrc: cfg.propSprite,
      labelText: cfg.label,
      hovered: false,
      interacted: false,
      blueprint,
      fireHood,
      glows: [],
      slot,
    };
    if (cfg.propSprite) this.setHotspotSprite(node, cfg.propSprite, onSpriteReady);

    root.on('pointerenter', () => this.onHotspotHover(node, true));
    root.on('pointerleave', () => this.onHotspotHover(node, false));
    root.on('pointerdown', (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      this.onHotspotClick(node);
    });

    this.worldLayer.addChild(root);
    return node;
  }

  private destroyHotspotNode(hs: HotspotNode): void {
    for (const g of hs.glows) g.sprite.destroy();
    hs.root.destroy({ children: true });
    if (hs.hovered) {
      hs.hovered = false;
      this.emitHoverLabel();
    }
  }

  /**
   * Morning after sleep: adopt the store's overnight rooftop & downstairs resets,
   * and swap in any weeds / cartons that sprouted or blew in overnight.
   */
  private applyOvernightRegrowth(outcome: RegrowOutcome<TerraceState>): void {
    if (this.state.siteId !== 'terrace') return;
    /* Keep floor & room puzzle resets and cleared failures in sync before interactSleep saves `this.terrace` */
    this.terrace.repairedSpots = [...outcome.state.repairedSpots];
    this.terrace.failedTodaySpots = [...outcome.state.failedTodaySpots];
    this.terrace.searchedRoomProps = [...outcome.state.searchedRoomProps];
    this.terrace.failedRoomPropsToday = [...outcome.state.failedRoomPropsToday];
    this.terrace.roomLayouts = { ...outcome.state.roomLayouts };

    if (this.fireLit && !outcome.state.fireLit) {
      this.fireLit = false;
      this.terrace.fireLit = false;
      setCampfireAudio(false);
      playFireDouse();
      this.fadeOutFireVisuals();
      this.refreshStationLabels();
      this.emitStationState();
    }

    const ids = [...outcome.regrownWeeds, ...outcome.refreshedBoxes];
    if (ids.length === 0) return;
    this.terrace.spawns = outcome.state.spawns;
    this.terrace.clearedWeeds = [...outcome.state.clearedWeeds];
    this.terrace.searchedBoxes = [...outcome.state.searchedBoxes];
    this.sceneConfig = this.resolveSceneConfig(this.state.siteId);

    for (const id of ids) {
      const cfg = this.sceneConfig?.hotspots.find((h) => h.id === id);
      if (!cfg) continue;
      const index = this.hotspots.findIndex((h) => h.config.id === id);
      /* Weeds reuse their node; a wind-blown carton may land in an id with no node yet */
      if (index >= 0) this.destroyHotspotNode(this.hotspots[index]);
      let node: HotspotNode | null = null;
      node = this.createHotspotNode(cfg, () => {
        if (node && !node.root.destroyed) this.popIn(node.root);
      });
      node.root.alpha = 0;
      if (index >= 0) this.hotspots[index] = node;
      else this.hotspots.push(node);
    }
    this.layout();
  }

  /** Swap a hotspot's prop art; late loads for a superseded sprite are ignored */
  private setHotspotSprite(node: HotspotNode, src: string, onReady?: () => void): void {
    node.spriteSrc = src;
    Assets.load<Texture>(src)
      .then((tex) => {
        const sprite = node.propSprite;
        if (this.disposed || !tex || !sprite || sprite.destroyed || node.spriteSrc !== src) return;
        sprite.texture = tex;
        this.layout();
        onReady?.();
      })
      .catch(() => { /* keep current art */ });
  }

  /** Context-aware hover text for every station (tier, phase, fire & daily readiness) */
  private refreshStationLabels(): void {
    for (const hs of this.hotspots) {
      const station = this.stationOf(hs);
      if (station) this.setHotspotLabel(hs, this.stationLabel(station, hs));
      else if (hs.config.type === 'slot') this.setHotspotLabel(hs, BUILD_HERE_LABEL);
    }
  }

  private stationLabel(station: StationConfig, hs: HotspotNode): string {
    const tier = this.tierOf(station.id);
    const cfg = stationTierConfig(station, tier);
    if (!cfg) {
      const first = nextStationTier(station, 0);
      return first ? `Craft ${first.name} (${formatMaterials(first.cost)})` : hs.config.label;
    }
    switch (station.id) {
      case 'shelter':
        return this.state.dayPhase === 'night' ? 'Sleep until morning' : 'Rest & read';
      case 'firepit':
        /* Opens a menu (light / sit / extinguish / upgrade), so just name the spot */
        return 'Fire pit';
      case 'planter':
        return this.terrace.planterReady
          ? `Harvest ${cfg.name} · ${formatMaterials(planterHarvest(tier), '+')}`
          : 'Growing — ready tomorrow';
      case 'barrel': {
        if (!this.terrace.barrelReady) return 'Filling — ready tomorrow';
        const water = formatMaterials(barrelCollect(tier, this.state.weather), '+');
        return this.state.weather === 'rain' ? `Rain-filled — Collect · ${water}` : `Collect rainwater · ${water}`;
      }
      case 'grill':
        return `Cook at the ${cfg.name}`;
      case 'sewing':
        return `Mend at the ${cfg.name}`;
      case 'workbench':
        return this.terrace.hasAxe ? cfg.name : `${cfg.name} · Craft Axe`;
    }
  }

  private buildNightEffects(): void {
    this.starLayer.removeChildren();
    this.fireflyLayer.removeChildren();
    this.stars = [];
    this.fireflies = [];

    /* Softly twinkling upper-sky stars */
    for (let i = 0; i < 34; i++) {
      const star = new Graphics();
      const r = 0.8 + (i % 4) * 0.45;
      star.circle(0, 0, r).fill({ color: i % 5 === 0 ? 0xfff3c8 : 0xf4f7ff });
      this.starLayer.addChild(star);
      this.stars.push({
        sprite: star,
        nx: 0.04 + ((i * 0.6180339) % 1) * 0.92,
        ny: 0.03 + ((i * 0.381966 + 0.17) % 1) * 0.34,
        phase: i * 1.37,
        speed: 1.4 + (i % 5) * 0.45,
        baseAlpha: 0.45 + (i % 3) * 0.22,
      });
    }

    /* Warm drifting rooftop fireflies */
    for (let i = 0; i < 14; i++) {
      const fly = new Graphics();
      fly.circle(0, 0, 5.2).fill({ color: 0xffd870, alpha: 0.22 });
      fly.circle(0, 0, 1.9).fill({ color: 0xfff5b8, alpha: 0.95 });
      this.fireflyLayer.addChild(fly);
      this.fireflies.push({
        sprite: fly,
        nx: 0.16 + ((i * 0.754877) % 1) * 0.66,
        ny: 0.46 + ((i * 0.56984 + 0.2) % 1) * 0.34,
        vx: (i % 2 === 0 ? 1 : -1) * (0.004 + (i % 3) * 0.002),
        vy: (i % 3 === 0 ? 1 : -1) * 0.003,
        phase: i * 1.9,
        speed: 1.8 + (i % 4) * 0.5,
      });
    }
  }

  private isHotspotInteractive(node: HotspotNode): boolean {
    const t = node.config.type;
    if (t === 'searchable' && node.interacted && (node.config.cleanableWhenSearched || this.terrace.hasAxe)) return true;
    return !node.interacted || !!node.config.station || t === 'slot' || t === 'shelter-spot' || t === 'sleep' || t === 'firepit' || t === 'door';
  }

  private setHotspotLabel(node: HotspotNode, text: string): void {
    node.labelText = text;
    if (node.hovered) this.emitHoverLabel();
  }

  private clearHotspotHover(): void {
    let changed = false;
    for (const h of this.hotspots) {
      if (h.hovered) {
        this.onHotspotHover(h, false);
        changed = true;
      }
    }
    if (!changed) this.emitHoverLabel();
  }

  private onHotspotHover(node: HotspotNode, enter: boolean): void {
    /* Opened crates without an Axe are informational only: show label, no warm tint or lift */
    if (this.isEmptiedCrate(node) && !this.terrace.hasAxe) {
      node.hovered = enter;
      this.emitHoverLabel();
      return;
    }
    if (!this.isHotspotInteractive(node)) {
      node.hovered = false;
      if (node.propSprite) {
        this.applyHotspotSpriteScale(node);
      }
      this.emitHoverLabel();
      this.applyLighting();
      return;
    }
    if (enter) {
      for (const h of this.hotspots) {
        if (h !== node && h.hovered) h.hovered = false;
      }
    }
    node.hovered = enter;
    if (node.propSprite) {
      this.applyHotspotSpriteScale(node);
    }
    if (node.blueprint?.visible) {
      this.drawBlueprint(node);
    }
    this.emitHoverLabel();
    this.updateHotspotAffordances();
    this.applyLighting();
  }

  private hotspotPropHeight(node: HotspotNode): number {
    const base = this.stage.height * (node.config.propScale ?? 0);
    if (this.state.siteId === 'terrace' && (node.config.type === 'weeds' || node.config.type === 'searchable')) {
      return base * depthScale(node.config.position.y);
    }
    return base;
  }

  private computeHoverLabel(node: HotspotNode): SceneHoverLabel {
    const SH = this.stage.height;
    const cfg = node.config;
    const { x, y: anchorY } = this.toPx(cfg.position.x, cfg.position.y);
    if (cfg.hitRect) {
      const topY = anchorY + SH * cfg.hitRect.dy + 14;
      return { text: node.labelText, x, y: topY, bottomY: anchorY + 14 };
    }
    const propH = this.hotspotPropHeight(node) || 44;
    return { text: node.labelText, x, y: anchorY - Math.max(44, propH + 10), bottomY: anchorY + 14 };
  }

  private emitHoverLabel(): void {
    const hoveredNode = this.hotspots.find((h) => h.hovered && h.labelText);
    const next = hoveredNode ? this.computeHoverLabel(hoveredNode) : null;
    const prev = this.emittedHover;
    if (
      (prev === null && next === null) ||
      (prev && next && prev.text === next.text && prev.x === next.x && prev.y === next.y && prev.bottomY === next.bottomY)
    ) {
      return;
    }
    this.emittedHover = next;
    this.onHoverLabel?.(next);
  }

  private flipAnimSign(anim: FlipAnim, nowMs: number): number {
    const raw = Math.min(1, Math.max(0, (nowMs - anim.startMs) / anim.durationMs));
    return lerp(anim.fromSign, anim.toSign, easeInOutCubic(raw));
  }

  private applyHotspotSpriteScale(node: HotspotNode): void {
    const sprite = node.propSprite;
    if (!sprite || !node.config.propScale || sprite.texture === Texture.EMPTY) return;
    const pH = this.hotspotPropHeight(node);
    const baseScale = pH / (sprite.texture.height || 100);
    const hoverScale = node.hovered && !this.state.reduceMotion ? 1.03 : 1;
    const signX = node.flipAnim
      ? this.flipAnimSign(node.flipAnim, performance.now())
      : (node.config.flipX ? -1 : 1);
    sprite.scale.set(baseScale * hoverScale * signX, baseScale * hoverScale);
  }

  private drawBlueprint(node: HotspotNode): number {
    if (!node.blueprint) return 18;
    const { width: SW, height: SH } = this.stage;
    const scale = Math.max(0.75, Math.min(1.15, Math.min(SW / 1376, SH / 768)));
    const rx = Math.round(17 * scale);
    const ry = Math.round(8.5 * scale);
    const active = node.hovered;
    node.blueprint.clear();
    node.blueprint
      .ellipse(0, 0, rx, ry)
      .fill({ color: 0xfbf0d8, alpha: active ? 0.24 : 0.14 });

    /* Compact warm dashed ring instead of a large heavy solid outline */
    const dashes = 10;
    const dashSpan = (Math.PI * 2) / dashes;
    for (let i = 0; i < dashes; i++) {
      const a0 = i * dashSpan + 0.08;
      const a1 = a0 + dashSpan * 0.56;
      const steps = 4;
      node.blueprint.moveTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
      for (let s = 1; s <= steps; s++) {
        const a = a0 + ((a1 - a0) * s) / steps;
        node.blueprint.lineTo(Math.cos(a) * rx, Math.sin(a) * ry);
      }
    }
    node.blueprint.stroke({ color: 0xfff3d4, width: active ? 1.9 : 1.5, alpha: active ? 0.96 : 0.7 });

    /* Subtle center `+` glyph */
    node.blueprint.rect(-5, -1, 10, 2).fill({ color: 0xfffcf4, alpha: active ? 1 : 0.88 });
    node.blueprint.rect(-1, -5, 2, 10).fill({ color: 0xfffcf4, alpha: active ? 1 : 0.88 });
    return rx + 4;
  }

  private emitStationMenu(stationId: StationId, hs: HotspotNode): void {
    this.onHotspotHover(hs, false);
    const tier = this.tierOf(stationId);
    const top = tier === 0
      ? { x: hs.config.position.x, y: hs.config.position.y - 0.04 }
      : this.stationTop(hs, 1);
    this.onStationMenu?.(stationId, { x: top.x, y: top.y });
  }

  private emitContainerMenu(hs: HotspotNode, action: 'search' | 'clean' | 'chop'): void {
    this.onHotspotHover(hs, false);
    const isCardboard = Boolean(hs.config.cleanableWhenSearched);
    const top = this.stationTop(hs, 1);
    const title = action === 'chop'
      ? 'Empty Wooden Crate'
      : isCardboard
        ? (action === 'clean' ? 'Empty Cardboard Box' : 'Cardboard Box')
        : 'Broken Wooden Crate';
    const icon = action === 'chop' ? '🪓' : isCardboard ? '📦' : '🪵';
    const actionLabel = action === 'chop' ? 'Break Down' : action === 'clean' ? 'Clean' : 'Search';
    this.onContainerMenu?.({
      hotspotId: hs.config.id,
      title,
      icon,
      action,
      actionLabel,
      anchor: { x: top.x, y: top.y },
    });
  }

  private emitSlotMenu(hs: HotspotNode): void {
    if (!hs.slot) return;
    this.onHotspotHover(hs, false);
    this.onSlotMenu?.(hs.slot.id, { x: hs.config.position.x, y: hs.config.position.y - 0.04 });
  }

  private walkToHotspotAndRun(
    node: HotspotNode,
    useRestSpot: boolean,
    onArrive: () => void,
  ): void {
    if (
      (this.sleepMode || this.restingOnShelter || this.sleepingInShelter || this.currentPose === 'read') &&
      (node.config.type !== 'sleep' || this.currentPose === 'read')
    ) {
      this.wakeUp();
    }

    const cfg = node.config;
    const isSleepTurn = cfg.type === 'sleep' && !useRestSpot;
    const shelterTier = cfg.station === 'shelter' ? this.tierOf('shelter') : 0;
    /* Ground Tarp Day Rest & Night Sleep sit directly on top of the tarp center */
    const tarpCenterRest = cfg.type === 'sleep' && shelterTier === 1 && !useRestSpot;
    const offset = tarpCenterRest
      ? { dx: 0, dy: -0.008 }
      : useRestSpot
        ? (cfg.restOffset ?? { dx: 0.088, dy: 0.036 })
        : cfg.standOffset;
    const rawX = cfg.position.x + (offset?.dx ?? 0);
    const rawY = cfg.position.y + (offset?.dy ?? 0.04);
    /* Only actual sleeping / tarp reading enters the shelter's collider; lean-to/hut rest sits beside it */
    const standPos = this.clampFloorTarget(rawX, rawY, isSleepTurn ? node : undefined);

    this.onHotspotHover(node, false);
    this.interactionLock = true;

    const finishArrival = () => {
      if (useRestSpot) {
        this.travelerFlipped = false;
        this.layoutTraveler();
      } else if (Math.abs(cfg.position.x - this.targetX) > 0.005) {
        this.travelerFlipped = cfg.position.x < this.targetX;
        this.layoutTraveler();
      }
      onArrive();
    };

    const dx = standPos.x - this.targetX;
    const dy = standPos.y - this.targetY;
    if (Math.hypot(dx, dy) < 0.015) {
      finishArrival();
      return;
    }

    this.walkTo(standPos.x, standPos.y, finishArrival);
  }

  private onHotspotClick(node: HotspotNode): void {
    const gate = this.canProceedOrQueue(() => this.onHotspotClick(node));
    if (gate !== 'run') return;
    if ((this.sleepMode || this.restingOnShelter || this.sleepingInShelter || this.currentPose === 'read') && node.config.type !== 'sleep') {
      this.wakeUp();
      this.setPose('idle');
    }
    /* An opened wooden crate either offers Axe breakdown or reminds the player it needs an Axe */
    if (this.isEmptiedCrate(node)) {
      if (this.terrace.hasAxe) {
        this.emitContainerMenu(node, 'chop');
        return;
      }
      playLocked();
      this.onNotice?.(EMPTY_CRATE_NOTICE, '🪓');
      return;
    }
    if (!this.isHotspotInteractive(node)) return;

    /* Curated Shelter placement / relocation corners */
    if (node.config.type === 'shelter-spot') {
      const targetSpot = node.config.id as ShelterSlotId;
      if (this.tierOf('shelter') === 0) {
        this.moveShelterToSpot(targetSpot);
        const shelterHs = this.hotspots.find((h) => h.config.station === 'shelter');
        if (shelterHs) this.emitStationMenu('shelter', shelterHs);
      } else if (this.movingShelter) {
        this.moveShelterToSpot(targetSpot);
      }
      return;
    }

    if (this.movingShelter) {
      this.movingShelter = false;
      this.syncShelterSpots();
      this.emitStationState();
    }

    /* Empty build slot: choose which station goes here */
    if (node.config.type === 'slot') {
      this.emitSlotMenu(node);
      return;
    }

    /* Searchable containers offer `Search` first; searched cardboard offers `Clean` */
    if (node.config.type === 'searchable') {
      if (!node.interacted) {
        this.emitContainerMenu(node, 'search');
        return;
      }
      if (node.config.cleanableWhenSearched) {
        this.emitContainerMenu(node, 'clean');
        return;
      }
    }

    const station = this.stationOf(node);
    if (station) {
      const tier = this.tierOf(station.id);
      if (tier === 0) {
        this.emitStationMenu(station.id, node);
        return;
      }

      const hasUpgrade = nextUnlockedStationTier(station, tier, this.stageForBackdrop()) !== null;
      const hasStageLockedUpgrade = nextStationTier(station, tier) !== null && !hasUpgrade;
      const hasMultipleFireActions = station.id === 'firepit' && this.fireLit;
      const alwaysShowMenu = station.id === 'shelter' || station.id === 'workbench';
      if (alwaysShowMenu || hasUpgrade || hasStageLockedUpgrade || hasMultipleFireActions) {
        this.emitStationMenu(station.id, node);
        return;
      }
    }

    /* Already harvested / collected today: a calm note instead of a walk */
    if (
      (node.config.type === 'planter' && !this.terrace.planterReady) ||
      (node.config.type === 'barrel' && !this.terrace.barrelReady)
    ) {
      this.showFloatingText(
        this.stationTop(node, 0.6),
        node.config.type === 'planter' ? 'Growing — ready tomorrow' : 'Filling — ready tomorrow',
      );
      return;
    }

    const isRestTurn = node.config.type === 'sleep' && this.state.dayPhase !== 'night';
    const useRestSpot = isRestTurn && this.tierOf('shelter') >= 2;
    this.walkToHotspotAndRun(node, useRestSpot, () => {
      if (isRestTurn) this.interactRest(node);
      else this.executeInteraction(node);
    });
  }

  private executeInteraction(node: HotspotNode): void {
    const cfg = node.config;
    switch (cfg.type) {
      case 'firepit':
        this.interactFirepit(node);
        break;
      case 'searchable':
        this.interactSearch(node);
        break;
      case 'weeds':
        this.interactWeeds(node);
        break;
      case 'sleep':
        this.interactSleep(node);
        break;
      case 'door':
        this.interactDoor(node);
        break;
      case 'planter':
        this.interactHarvest(node);
        break;
      case 'barrel':
        this.interactCollect(node);
        break;
      case 'grill':
      case 'sewing':
        this.interactOpenStation(node);
        break;
    }
  }

  /* ── Daily station yields & station popovers ── */

  private interactHarvest(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playHarvest();
    this.after(800, () => {
      const gains = planterHarvest(this.terrace.planterTier);
      this.terrace.planterReady = false;
      saveTerraceState(this.terrace);
      this.onReward?.(gains, 'harvest');
      this.spawnLeafParticles(node.config.position);
      this.showFloatingText(this.stationTop(node, 0.55), formatMaterials(gains, '+'));
      this.refreshStationLabels();
      this.emitStationState();
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  private interactCollect(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playWaterChime();
    this.after(800, () => {
      const gains = barrelCollect(this.terrace.barrelTier, this.state.weather);
      this.terrace.barrelReady = false;
      saveTerraceState(this.terrace);
      this.onReward?.(gains, 'harvest');
      const lift = this.stationTop(node, 0.55);
      this.spawnSparkles(lift, [0x9fd3f0, 0xc8e8fa, 0xffffff]);
      this.showFloatingText(lift, formatMaterials(gains, '+'));
      this.refreshStationLabels();
      this.emitStationState();
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  /** Grill & sewing kit open their cozy popover once the traveler arrives */
  private interactOpenStation(node: HotspotNode): void {
    this.setPose('idle');
    this.unlockInteraction();
    const top = this.stationTop(node, 1);
    this.onStationOpen?.(node.config.type === 'grill' ? 'grill' : 'sewing', { x: top.x, y: top.y });
  }

  private disableHotspotInteraction(node: HotspotNode): void {
    node.interacted = true;
    node.hovered = false;
    node.root.cursor = 'default';
    node.root.eventMode = 'none';
    this.hideHotspotAffordance(node);
    if (node.propSprite) {
      this.applyHotspotSpriteScale(node);
    }
    this.emitHoverLabel();
    this.updateHotspotAffordances();
    this.applyLighting();
  }

  private refuseWetFireLighting(node: HotspotNode): void {
    playLocked();
    this.onNotice?.("It's too wet to light an open fire right now.", '🌧️');
    this.showFloatingText(this.stationTop(node, 0.6), 'Too wet to light');
  }

  private fadeOutFireVisuals(): void {
    const flames = this.fireFlames;
    const glow = this.fireGlow;
    if (this.state.reduceMotion) {
      if (flames) {
        flames.alpha = 0;
        flames.clear();
      }
      if (glow) {
        glow.alpha = 0;
        glow.visible = false;
      }
      return;
    }
    const startGlowAlpha = glow ? glow.alpha : 0;
    const start = performance.now();
    const fadeOut = () => {
      if (this.disposed || this.fireLit) return;
      const p = Math.min(1, (performance.now() - start) / 360);
      if (flames && !flames.destroyed) flames.alpha = 1 - p;
      if (glow && !glow.destroyed) glow.alpha = startGlowAlpha * (1 - p);
      if (p < 1) {
        requestAnimationFrame(fadeOut);
      } else {
        if (flames && !flames.destroyed) flames.clear();
        if (glow && !glow.destroyed) glow.visible = false;
      }
    };
    requestAnimationFrame(fadeOut);
  }

  private extinguishFireFromWeather(weather: Weather, notify = true): void {
    if (!this.fireLit || !isOpenAirFirepit(this.fireTier()) || (weather !== 'rain' && weather !== 'wind')) return;
    this.fireLit = false;
    this.terrace.fireLit = false;
    saveTerraceState(this.terrace);
    setCampfireAudio(false);
    playFireDouse();
    this.fadeOutFireVisuals();
    if (this.currentPose === 'sit' && !this.interactionLock) {
      this.setPose('idle');
    }
    this.refreshStationLabels();
    this.emitStationState();
    if (notify) {
      const msg = weatherFireExtinguishNotice(weather);
      if (msg) {
        this.onNotice?.(msg, weather === 'rain' ? '🌧️' : '🍃');
        const fp = this.firepitNode();
        if (fp) {
          this.showFloatingText(
            this.stationTop(fp, 0.7),
            weather === 'rain' ? 'Rain doused fire' : 'Gusts blew out fire',
          );
        }
      }
    }
  }

  private interactFirepit(node: HotspotNode): void {
    this.actionPlaying = true;
    if (!this.fireLit) {
      if (this.sceneWeather(this.state) === 'rain' && isOpenAirFirepit(this.fireTier())) {
        this.refuseWetFireLighting(node);
        this.setPose('idle');
        this.after(200, () => {
          this.unlockInteraction();
        });
        return;
      }
      /* Lighting the fire burns a piece of firewood */
      if (!(this.onSpend?.({ timber: 1 }) ?? true)) {
        this.onNotice?.('Need 1 Timber to light the fire', '🪵');
        this.setPose('idle');
        this.after(250, () => {
          this.unlockInteraction();
        });
        return;
      }
      playFireLight();
      this.fireLit = true;
      this.terrace.fireLit = true;
      saveTerraceState(this.terrace);
      setCampfireAudio(true, this.fireProfile().crackle);

      this.ensureFireEffects(node);
      if (this.fireFlames) this.fireFlames.alpha = 1;
      if (this.fireGlow) this.fireGlow.visible = true;
      this.refreshStationLabels();
      this.emitStationState();
      this.showFloatingText(this.stationTop(node, 0.6), '−1 🪵');
      this.layout();

      this.after(600, () => {
        this.setPose('sit');
        this.unlockInteraction();
      });
      return;
    }

    /* Extinguish lit fire pit (saves fuel) */
    playFireDouse();
    setCampfireAudio(false);
    this.fireLit = false;
    this.terrace.fireLit = false;
    saveTerraceState(this.terrace);
    this.refreshStationLabels();
    this.emitStationState();
    this.setPose('idle');
    this.fadeOutFireVisuals();

    this.after(360, () => {
      this.unlockInteraction();
    });
  }

  private ensureFireEffects(fireNode?: HotspotNode): void {
    if (!this.fireGlow) {
      this.fireGlow = new Sprite(this.radial);
      this.fireGlow.anchor.set(0.5);
      this.fireGlow.blendMode = 'add';
      this.fireGlow.tint = 0xff8030;
      this.fireGlow.eventMode = 'none';
      this.fxLayer.addChild(this.fireGlow);
    }
    this.fireGlow.visible = true;
    const targetNode = fireNode ?? this.hotspots.find((h) => h.config.id === 'firepit');
    if (!this.fireFlames && targetNode) {
      this.fireFlames = new Graphics();
      this.fireFlames.eventMode = 'none';
      targetNode.root.addChild(this.fireFlames);
    }
    if (this.fireFlames) this.fireFlames.alpha = 1;
  }

  private interactSearch(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playRummage();

    this.after(1000, () => {
      const id = node.config.id;
      if (node.config.clearsWhenSearched) {
        this.disableHotspotInteraction(node);
        this.fadeOutProp(node);
        const spawns = this.terrace.spawns ?? structuredClone(DEFAULT_TERRACE_SPAWNS);
        delete spawns[id];
        this.terrace.spawns = spawns;
        this.terrace.searchedBoxes = this.terrace.searchedBoxes.filter((b) => b !== id);
      } else {
        /* Wooden crates stay permanently on the roof; cardboard boxes stay visible awaiting Clean */
        this.markCrateEmptied(node);
        this.showSearchedBox(node);
        if (!this.terrace.searchedBoxes.includes(id)) this.terrace.searchedBoxes.push(id);
      }
      saveTerraceState(this.terrace);
      this.emitStationState();

      const reward = node.config.reward;
      if (reward) {
        /* Windy days blow a little extra into every box */
        const bonus = windBoxBonus(reward, this.state.weather);
        this.onReward?.(mergeMaterials(reward, bonus), 'searchable');
        const bonusText = formatMaterials(bonus, '+');
        const base = formatMaterials(reward, '+');
        this.showFloatingText(node.config.position, bonusText ? `${base}  🍃 ${bonusText}` : base);
      }
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  /** Clean a searched cardboard box off the rooftop */
  private interactCleanBox(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playWeedCut();

    this.after(350, () => {
      this.spawnLeafParticles(node.config.position);
    });

    this.after(750, () => {
      const id = node.config.id;
      this.disableHotspotInteraction(node);
      this.fadeOutProp(node);
      const spawns = this.terrace.spawns ?? structuredClone(DEFAULT_TERRACE_SPAWNS);
      delete spawns[id];
      this.terrace.spawns = spawns;
      this.terrace.searchedBoxes = this.terrace.searchedBoxes.filter((b) => b !== id);
      saveTerraceState(this.terrace);
      this.emitStationState();
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  /** Break down a searched wooden crate using the crafted Axe */
  private interactChopCrate(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playAxeChop();

    this.after(350, () => {
      this.spawnWoodParticles(node.config.position);
    });

    this.after(780, () => {
      const id = node.config.id;
      this.disableHotspotInteraction(node);
      this.fadeOutProp(node);
      const spawns = this.terrace.spawns ?? structuredClone(DEFAULT_TERRACE_SPAWNS);
      delete spawns[id];
      this.terrace.spawns = spawns;
      this.terrace.searchedBoxes = this.terrace.searchedBoxes.filter((b) => b !== id);
      saveTerraceState(this.terrace);
      this.onReward?.(CRATE_BREAKDOWN_REWARD, 'searchable');
      this.showFloatingText(node.config.position, formatMaterials(CRATE_BREAKDOWN_REWARD, '+'));
      this.emitStationState();
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  /** Update searched wooden crate cursors, labels & glow once an Axe is crafted */
  private refreshSearchedCratesForAxe(): void {
    for (const hs of this.hotspots) {
      if (this.isEmptiedCrate(hs)) this.markCrateEmptied(hs);
    }
  }

  /** An opened wooden crate or searched cardboard box: stays visible on the floor */
  private markCrateEmptied(node: HotspotNode): void {
    node.interacted = true;
    node.hovered = false;
    const choppable = !node.config.cleanableWhenSearched && this.terrace.hasAxe;
    node.root.cursor = node.config.cleanableWhenSearched || choppable ? 'pointer' : 'default';
    if (choppable) node.labelText = 'Empty Wooden Crate — Break Down';
    else if (node.config.searchedLabel) node.labelText = node.config.searchedLabel;
    if (!this.isAffordanceActive(node)) this.hideHotspotAffordance(node);
    if (node.propSprite) {
      this.applyHotspotSpriteScale(node);
    }
    this.emitHoverLabel();
    this.updateHotspotAffordances();
    this.applyLighting();
  }

  private isEmptiedCrate(node: HotspotNode): boolean {
    return (
      node.config.type === 'searchable' &&
      node.interacted &&
      !node.config.clearsWhenSearched &&
      !node.config.cleanableWhenSearched
    );
  }

  /** Fade a prop's art and shadow away (instant under Reduce Motion) */
  private fadeOutProp(node: HotspotNode): void {
    const sprite = node.propSprite;
    if (!sprite) return;
    if (this.state.reduceMotion) {
      sprite.alpha = 0;
      if (node.propShadow) node.propShadow.visible = false;
      return;
    }
    const start = performance.now();
    const fade = () => {
      if (this.disposed || sprite.destroyed) return;
      const p = Math.min(1, (performance.now() - start) / 400);
      sprite.alpha = 1 - p;
      if (node.propShadow) node.propShadow.alpha = 1 - p;
      if (p < 1) {
        requestAnimationFrame(fade);
      } else if (node.propShadow) {
        node.propShadow.visible = false;
      }
    };
    requestAnimationFrame(fade);
  }

  private showSearchedBox(node: HotspotNode): void {
    if (node.config.propSpriteAfter) {
      this.setHotspotSprite(node, node.config.propSpriteAfter);
    } else if (node.propSprite) {
      node.propSprite.tint = SEARCHED_TINT;
    }
  }

  private interactWeeds(node: HotspotNode): void {
    this.actionPlaying = true;
    this.setPose('search');
    playWeedCut();

    this.after(350, () => {
      this.spawnLeafParticles(node.config.position);
    });

    this.after(800, () => {
      this.disableHotspotInteraction(node);
      if (!this.terrace.clearedWeeds.includes(node.config.id)) {
        this.terrace.clearedWeeds.push(node.config.id);
      }
      saveTerraceState(this.terrace);
      this.fadeOutProp(node);
      this.emitStationState();

      if (node.config.reward && this.onReward) {
        this.onReward(node.config.reward, 'weeds');
      }
      if (node.config.reward) {
        this.showFloatingText(node.config.position, formatMaterials(node.config.reward, '+'));
      }
      this.setPose('idle');
      this.unlockInteraction();
    });
  }

  private shelterSleepSwapSrc(node: HotspotNode): string | null {
    if (node.config.station !== 'shelter') return null;
    const shelter = this.sceneConfig?.stations?.find((s) => s.id === 'shelter');
    if (!shelter) return null;
    const cfg = stationTierConfig(shelter, this.tierOf('shelter'));
    return cfg?.sleepSprite?.[this.state.gender] ?? null;
  }

  private enterShelterSleepVisual(node: HotspotNode): void {
    const swapSrc = this.shelterSleepSwapSrc(node);
    if (swapSrc) {
      this.sleepingInShelter = { node, baseSprite: node.config.propSprite };
      this.refreshTravelerVisibility();
      this.setHotspotSprite(node, swapSrc);
      return;
    }
    this.sleepingInShelter = null;
    this.refreshTravelerVisibility();
    this.travelerFlipped = true;
    this.layoutTraveler();
    this.setPose('sleep');
  }

  /** Daytime / Dusk Rest at the Shelter: sit cross-legged reading beside or on the tarp (never sleep pose) */
  private interactRest(node: HotspotNode): void {
    this.actionPlaying = true;
    this.restingOnShelter = true;
    this.sleepingInShelter = null;
    this.refreshTravelerVisibility();
    this.sleepZ = this.tierOf('shelter') === 1 ? node.root.zIndex + 1 : null;
    this.travelerFlipped = this.tierOf('shelter') === 1 ? this.terrace.shelterFlipX : false;
    this.layoutTraveler();
    this.setPose('read');
    playRestSfx();
    this.onRest?.();

    this.after(450, () => {
      this.unlockInteraction();
    });
  }

  private interactSleep(node: HotspotNode): void {
    this.actionPlaying = true;
    this.sleepMode = true;
    this.restingOnShelter = false;
    this.sleepZ = node.root.zIndex + 1;
    this.startLightingTween(PHASE_LIGHTING.night);
    this.enterShelterSleepVisual(node);
    playSleepSfx();

    /* Hold briefly in starry twilight, then roll into Day N+1 morning */
    this.after(1600, () => {
      const regrowth = this.onSleep?.(sleepComfort(this.terrace.shelterTier, this.terrace.craftedPerks));
      if (regrowth) this.applyOvernightRegrowth(regrowth);
      /* A new morning: the farm has grown and the barrel has filled */
      this.terrace.planterReady = this.terrace.planterTier >= 1;
      this.terrace.barrelReady = this.terrace.barrelTier >= 1;
      saveTerraceState(this.terrace);
      if (this.sleepingInShelter) {
        this.setHotspotSprite(this.sleepingInShelter.node, this.sleepingInShelter.baseSprite);
        this.sleepingInShelter = null;
      }
      this.refreshTravelerVisibility();
      this.refreshStationLabels();
      this.emitStationState();
      this.sleepMode = false;
      this.sleepZ = null;
      this.startLightingTween(PHASE_LIGHTING.day);
      const rest = node.config.restOffset ?? { dx: 0.085, dy: 0.035 };
      const wakePos = this.clampFloorTarget(node.config.position.x + rest.dx, node.config.position.y + rest.dy);
      this.targetX = wakePos.x;
      this.targetY = wakePos.y;
      this.travelerFlipped = false;
      this.setPose('idle');
      this.layoutTraveler();
      this.unlockInteraction();
    });
  }

  private wakeUp(): void {
    const isReadingPose = this.currentPose === 'read';
    if (!this.sleepMode && !this.restingOnShelter && !this.sleepingInShelter && !isReadingPose) return;
    if (this.sleepingInShelter) {
      this.setHotspotSprite(this.sleepingInShelter.node, this.sleepingInShelter.baseSprite);
      this.sleepingInShelter = null;
    }
    this.refreshTravelerVisibility();
    this.sleepMode = false;
    this.restingOnShelter = false;
    this.sleepZ = null;
    if (isReadingPose) {
      this.setPose('idle');
    }
    this.startLightingTween(PHASE_LIGHTING[this.state.dayPhase]);
    this.layoutTraveler();
  }

  private interactDoor(node: HotspotNode): void {
    this.actionPlaying = true;
    this.travelerFlipped = false;
    this.layoutTraveler();
    this.setPose('idle');
    playFootstep();
    this.after(350, () => {
      /* Doors with a destination hand off to the app (e.g. the stairwell → ride down) */
      if (this.onDoor?.(node.config.id)) {
        this.actionPlaying = false;
        return;
      }
      if (node.config.message) this.onNotice?.(node.config.message, '🚪');
      this.unlockInteraction();
    });
  }

  /* ── Multi-tier Stations ── */

  /** Base config for a site, with the Terrace's per-run box & weed layout applied */
  private resolveSceneConfig(siteId: SiteId | null): ShelterSceneConfig | null {
    const base = getSceneConfig(siteId);
    if (base && siteId === 'terrace' && this.terrace.spawns) {
      return withTerraceSpawns(base, this.terrace.spawns);
    }
    return base;
  }

  private stationOf(hs: HotspotNode): StationConfig | undefined {
    return hs.config.station ? this.sceneConfig?.stations?.find((s) => s.id === hs.config.station) : undefined;
  }

  /** The hotspot a station currently lives on (prefer fixed `hotspotId` when present, otherwise build slot) */
  private stationHotspot(station: StationConfig): HotspotNode | undefined {
    if (station.hotspotId) {
      const fixed = this.hotspots.find((h) => h.config.id === station.hotspotId);
      if (fixed) return fixed;
    }
    return this.hotspots.find((h) => h.config.station === station.id);
  }

  private tierOf(id: StationId): number {
    return this.terrace[STATION_TIER_KEY[id]] as number;
  }

  /** Normalized point above a station's sprite (fraction 0–1 of its height) */
  private stationTop(hs: HotspotNode, fraction: number): { x: number; y: number } {
    const hPx = this.hotspotPropHeight(hs);
    const scale = hPx > 0 && this.stage.height > 0 ? hPx / this.stage.height : (hs.config.propScale ?? 0.05);
    return { x: hs.config.position.x, y: hs.config.position.y - scale * fraction };
  }

  private emitStationState(): void {
    this.onStationState?.({
      tiers: stationTiersOf(this.terrace),
      pending: this.pendingStation,
      fireLit: this.fireLit,
      perks: [...this.terrace.craftedPerks],
      planterReady: this.terrace.planterReady,
      barrelReady: this.terrace.barrelReady,
      slots: { ...this.terrace.slotAssignments },
      shelterSlotId: this.terrace.shelterSlotId,
      shelterFlipX: this.terrace.shelterFlipX,
      movingShelter: this.movingShelter,
      terraceStage: this.terrace.terraceStage,
      remainingWeeds: countRemainingWeeds(this.terrace.spawns, this.terrace.clearedWeeds),
      remainingCardboard: countRemainingCardboard(this.terrace.spawns),
      hasAxe: this.terrace.hasAxe,
    });
  }

  /** Sync visibility & labels of Shelter spots for the active restoration stage */
  private syncShelterSpots(): void {
    if (this.state.siteId !== 'terrace') return;
    const stage = this.terrace.terraceStage;
    const shelterTier = this.tierOf('shelter');
    if (shelterTier === 0 && stage === 1 && this.terrace.shelterSlotId !== DEFAULT_SHELTER_SLOT_ID) {
      this.terrace.shelterSlotId = DEFAULT_SHELTER_SLOT_ID;
      saveTerraceState(this.terrace);
    }
    const showAllUnbuilt = shelterTier === 0;
    const showRelocate = shelterTier > 0 && this.movingShelter;

    for (const spot of TERRACE_SHELTER_SPOTS) {
      const node = this.hotspots.find((h) => h.config.id === spot.id);
      if (!node) continue;
      const spotCfg = shelterSpotConfig(spot.id, stage);
      node.config = {
        ...node.config,
        position: spotCfg.position,
        standOffset: spotCfg.standOffset,
        restOffset: spotCfg.restOffset,
      };
      const unlocked = (spotCfg.minStage ?? 1) <= stage;
      const visible = unlocked && (showAllUnbuilt || (showRelocate && spotCfg.id !== this.terrace.shelterSlotId));
      node.root.visible = visible;
      node.root.eventMode = visible ? 'static' : 'none';
      if (node.blueprint) node.blueprint.visible = visible;
      node.labelText = showRelocate ? `Move shelter here — ${spotCfg.label}` : `Build Ground Tarp — ${spotCfg.label}`;
    }

    const shelterHs = this.hotspots.find((h) => h.config.station === 'shelter');
    if (shelterHs) {
      const builtVisible = shelterTier > 0;
      shelterHs.root.visible = builtVisible;
      shelterHs.root.eventMode = builtVisible ? 'static' : 'none';
      if (shelterHs.blueprint) shelterHs.blueprint.visible = false;
    }
  }

  /**
   * Show a station at its current tier: sprite, collider, stand spot & glows
   * (or a floor blueprint while unbuilt). `animate` pops freshly built art in.
   */
  private applyStationTier(hs: HotspotNode, station: StationConfig, animate: boolean): void {
    const cfg = stationTierConfig(station, this.tierOf(station.id));
    for (const g of hs.glows) g.sprite.destroy();
    hs.glows = [];

    const shelterSpot = station.id === 'shelter'
      ? shelterSpotConfig(this.terrace.shelterSlotId, this.stageForBackdrop())
      : null;
    const position = shelterSpot ? shelterSpot.position : hs.config.position;
    const flipX = station.id === 'shelter' ? this.terrace.shelterFlipX : hs.config.flipX;

    if (!cfg) {
      const stageUnlocked = this.stageForBackdrop() >= (station.minStage ?? 1);
      hs.config = {
        ...hs.config,
        position,
        flipX,
        propSprite: '',
        propScale: undefined,
        collider: undefined,
        standOffset: shelterSpot ? shelterSpot.standOffset : (station.buildStandOffset ?? hs.config.standOffset),
        restOffset: shelterSpot ? shelterSpot.restOffset : hs.config.restOffset,
      };
      hs.spriteSrc = '';
      hs.root.visible = station.id === 'shelter' ? hs.root.visible : stageUnlocked;
      hs.root.eventMode = station.id === 'shelter' ? hs.root.eventMode : (stageUnlocked ? 'static' : 'none');
      if (hs.propSprite) hs.propSprite.visible = false;
      if (hs.propShadow) hs.propShadow.visible = false;
      if (hs.blueprint) hs.blueprint.visible = station.id !== 'shelter' && stageUnlocked;
    } else {
      hs.config = {
        ...hs.config,
        position,
        flipX,
        propSprite: cfg.sprite,
        propScale: cfg.propScale,
        collider: cfg.collider,
        /* A build slot keeps its own stand spot; Shelter spots tailor stand/rest sides to their wall */
        standOffset: hs.slot
          ? hs.slot.standOffset
          : shelterSpot
            ? shelterSpot.standOffset
            : (cfg.standOffset ?? hs.config.standOffset),
        restOffset: shelterSpot ? shelterSpot.restOffset : (cfg.restOffset ?? hs.config.restOffset),
      };
      hs.root.visible = true;
      hs.root.eventMode = 'static';
      if (hs.blueprint) hs.blueprint.visible = false;
      if (hs.propSprite) hs.propSprite.visible = true;
      this.setHotspotSprite(hs, cfg.sprite, () => {
        if (animate) this.popIn(hs.root);
      });
      if (cfg.sleepSprite) {
        for (const sleepSrc of Object.values(cfg.sleepSprite)) {
          if (sleepSrc) void Assets.load<Texture>(sleepSrc).catch(() => {});
        }
      }
      for (const anchor of cfg.glows ?? []) {
        const sprite = new Sprite(this.radial);
        sprite.anchor.set(0.5);
        sprite.blendMode = 'add';
        sprite.tint = 0xffb860;
        sprite.alpha = 0;
        sprite.eventMode = 'none';
        this.fxLayer.addChild(sprite);
        hs.glows.push({ sprite, anchor });
      }
    }

    if (station.id === 'shelter') this.syncShelterSpots();

    /* A bigger fire pit crackles fuller right away if it's already lit */
    if (station.id === 'firepit' && this.fireLit) {
      setCampfireAudio(true, this.fireProfile().crackle);
    }
    this.layout();
  }

  /**
   * Show a build slot as whatever stands there: the placed station at its tier
   * (taking on that station's type, art, collider & interactions), or an empty,
   * walkable "Build here" blueprint.
   */
  private applySlot(hs: HotspotNode, animate: boolean): void {
    const slot = hs.slot;
    if (!slot) return;
    const placed = this.terrace.slotAssignments[slot.id] ?? null;
    const station = placed ? this.sceneConfig?.stations?.find((s) => s.assignableId === placed) : undefined;
    const type = station && STATION_HOTSPOT_TYPE[station.id];

    if (station && type && this.tierOf(station.id) > 0) {
      hs.root.visible = true;
      hs.root.eventMode = 'static';
      hs.config = { ...hs.config, type, station: station.id };
      this.applyStationTier(hs, station, animate);
      return;
    }

    for (const g of hs.glows) g.sprite.destroy();
    hs.glows = [];
    hs.config = {
      id: slot.id,
      type: 'slot',
      position: slot.position,
      propSprite: '',
      label: BUILD_HERE_LABEL,
      standOffset: slot.standOffset,
    };
    hs.spriteSrc = '';
    if (hs.propSprite) hs.propSprite.visible = false;
    if (hs.propShadow) hs.propShadow.visible = false;
    const stage = this.stageForBackdrop();
    const unlocked = (this.sceneConfig?.stations ?? []).some(
      (s) => Boolean(s.assignableId) && stage >= (s.minStage ?? 1),
    );
    hs.root.visible = unlocked;
    hs.root.eventMode = unlocked ? 'static' : 'none';
    if (hs.blueprint) hs.blueprint.visible = unlocked;
    this.setHotspotLabel(hs, BUILD_HERE_LABEL);
    this.layout();
  }

  private performBuild(station: StationConfig, hs: HotspotNode, next: StationTierConfig, slotId?: string): void {
    this.actionPlaying = true;
    this.setPose('search');
    playBuild();

    this.after(950, () => {
      const slots = slotId ? placeStationInSlot(this.terrace.slotAssignments, slotId, station.assignableId!) : null;
      /* The slot (or station) may have been claimed meanwhile — never pay for a build that can't land */
      const placeable = !slotId || slots !== null;
      const paid = placeable && (this.onBuild?.(next.cost) ?? false);
      const lift = { x: hs.config.position.x, y: hs.config.position.y - next.propScale * 0.55 };
      if (paid) {
        if (slots) this.terrace.slotAssignments = slots;
        (this.terrace[STATION_TIER_KEY[station.id]] as number) = next.tier;
        /* A brand-new farm or barrel starts ready to use */
        if (next.tier === 1 && station.id === 'planter') this.terrace.planterReady = true;
        if (next.tier === 1 && station.id === 'barrel') this.terrace.barrelReady = true;
        this.repairSpawnsAfterStationChange();
        saveTerraceState(this.terrace);
        if (slotId) this.applySlot(hs, true);
        else this.applyStationTier(hs, station, true);
        this.refreshStationLabels();
        playClaim();
        this.showFloatingText(lift, formatMaterials(next.cost, '−'));
        this.playBuildFlourish(next, hs, lift);
      } else {
        this.showFloatingText(lift, placeable ? 'Need more materials' : 'This spot is taken');
      }
      this.pendingStation = null;
      this.setPose('idle');
      this.unlockInteraction();
      this.emitStationState();
    });
  }

  private playBuildFlourish(cfg: StationTierConfig, hs: HotspotNode, lift: { x: number; y: number }): void {
    switch (cfg.effect) {
      case 'leaves':
        this.spawnLeafParticles(hs.config.position);
        this.spawnSparkles(lift, [0xfff1b0, 0xd8f0a8, 0xffffff]);
        break;
      case 'water':
        playWaterChime();
        this.spawnSparkles(lift, [0x9fd3f0, 0xc8e8fa, 0xffffff]);
        break;
      case 'logs':
        playLogStack();
        this.spawnSparkles(lift, [0xffb35c, 0xffd38a, 0xc98a52]);
        break;
      case 'stones':
        playStoneSet();
        this.spawnSparkles(lift, [0xffc56a, 0xfff0c8, 0xd9cfc2]);
        break;
      case 'fabric':
        playSew();
        this.spawnSparkles(lift, [0xf3c7a8, 0xfff1dc, 0xd99a7a]);
        break;
      default:
        this.spawnSparkles(lift, [0xffd89a, 0xfff1c8, 0xffb860]);
    }
  }

  /** Gentle overshoot scale-in for freshly built props */
  private popIn(target: Container): void {
    if (this.state.reduceMotion) {
      target.scale.set(1);
      target.alpha = 1;
      return;
    }
    const start = performance.now();
    const duration = 520;
    target.scale.set(0.55);
    target.alpha = 0;
    const step = () => {
      if (this.disposed || target.destroyed) return;
      const p = Math.min(1, (performance.now() - start) / duration);
      const c1 = 1.70158;
      const eased = 1 + (c1 + 1) * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      target.scale.set(0.55 + 0.45 * eased);
      target.alpha = Math.min(1, p * 2.5);
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        target.scale.set(1);
      }
    };
    requestAnimationFrame(step);
  }

  /** Soft rising steam wisps above the grill after cooking */
  private spawnSteam(pos: { x: number; y: number }): void {
    if (this.state.reduceMotion) return;
    const base = this.toPx(pos.x, pos.y);
    for (let i = 0; i < 6; i++) {
      const wisp = new Graphics();
      wisp.circle(0, 0, 4 + Math.random() * 3).fill({ color: 0xf6f2ec });
      wisp.position.set(base.x + (Math.random() - 0.5) * 18, base.y + Math.random() * 6);
      this.fxLayer.addChild(wisp);
      this.particles.push({
        sprite: wisp,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -(0.35 + Math.random() * 0.3),
        gravity: -0.002,
        life: -i * 90,
        maxLife: 1500 + Math.random() * 600,
        smoke: { peakAlpha: 0.3, grow: 1.8 },
      });
    }
  }

  /* ── Collision Clamping ── */

  private isColliderActive(hs: HotspotNode): boolean {
    if (!hs.config.collider) return false;
    /* Cleared weed patches and carried-off or cleaned cartons free up their floor space */
    if ((hs.config.type === 'weeds' || hs.config.clearsWhenSearched) && hs.interacted) return false;
    if (hs.config.cleanableWhenSearched && !(this.terrace.spawns ?? DEFAULT_TERRACE_SPAWNS)[hs.config.id]) return false;
    return true;
  }

  /**
   * Clamps a normalized (x, y) point into the walkable floor area and pushes it
   * outside prop colliders, built upgrades and painted obstacles so the traveler
   * never stands inside scenery. `ignore` exempts one hotspot (e.g. the sleep spot).
   */
  private clampFloorTarget(nx: number, ny: number, ignore?: HotspotNode): { x: number; y: number } {
    const area = this.sceneConfig?.walkableArea ?? FALLBACK_WALK_AREA;
    const inArea = (px: number, py: number) =>
      px >= area.xMin && px <= area.xMax && py >= area.yMin && py <= area.yMax;
    let x = Math.max(area.xMin, Math.min(area.xMax, nx));
    let y = Math.max(area.yMin, Math.min(area.yMax, ny));

    const ellipses: { x: number; y: number; rx: number; ry: number }[] = [];
    const rects: Extract<SceneObstacle, { shape: 'rect' }>[] = [];
    for (const hs of this.hotspots) {
      if (hs === ignore || !this.isColliderActive(hs)) continue;
      ellipses.push({ ...hs.config.position, ...hs.config.collider! });
    }
    for (const ob of this.sceneConfig?.obstacles ?? []) {
      if (ob.shape === 'ellipse') ellipses.push(ob);
      else rects.push(ob);
    }

    for (let pass = 0; pass < 3; pass++) {
      for (const col of ellipses) {
        const dx = (x - col.x) / col.rx;
        const dy = (y - col.y) / col.ry;
        const distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          if (distSq < 1e-6) {
            y = col.y + col.ry * 1.06;
          } else {
            const dist = Math.sqrt(distSq);
            x = col.x + (dx / dist) * col.rx * 1.06;
            y = col.y + (dy / dist) * col.ry * 1.06;
          }
          x = Math.max(area.xMin, Math.min(area.xMax, x));
          y = Math.max(area.yMin, Math.min(area.yMax, y));
        }
      }
      for (const r of rects) {
        if (x <= r.xMin || x >= r.xMax || y <= r.yMin || y >= r.yMax) continue;
        const eps = 0.006;
        const exits = [
          { x: r.xMin - eps, y },
          { x: r.xMax + eps, y },
          { x, y: r.yMin - eps },
          { x, y: r.yMax + eps },
        ].filter((p) => inArea(p.x, p.y));
        if (exits.length === 0) continue;
        const best = exits.reduce((a, b) =>
          Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b,
        );
        x = best.x;
        y = best.y;
      }
    }

    return { x, y };
  }

  /* ── Particles & Floating Reward Text ── */

  private spawnWoodParticles(pos: { x: number; y: number }): void {
    if (this.state.reduceMotion) return;
    const base = this.toPx(pos.x, pos.y);
    const baseX = base.x;
    const baseY = base.y - 12;
    const colors = [0x9c7248, 0xb88b5a, 0x735233, 0xcfae82];

    for (let i = 0; i < 11; i++) {
      const chip = new Graphics();
      const color = colors[i % colors.length];
      chip.rect(-3, -1.3, 6, 2.6).fill(color);
      chip.rotation = Math.random() * Math.PI;
      chip.position.set(baseX + (Math.random() - 0.5) * 24, baseY + (Math.random() - 0.5) * 14);
      this.fxLayer.addChild(chip);
      this.particles.push({
        sprite: chip,
        vx: (Math.random() - 0.5) * 1.9,
        vy: -(1.0 + Math.random() * 1.2),
        gravity: 0.045,
        life: 0,
        maxLife: 560 + Math.random() * 340,
      });
    }
  }

  private spawnLeafParticles(pos: { x: number; y: number }): void {
    if (this.state.reduceMotion) return;
    const base = this.toPx(pos.x, pos.y);
    const baseX = base.x;
    const baseY = base.y - 14;
    const colors = [0x6e9458, 0x8aad7a, 0xa8c698, 0x5b7d4e];

    for (let i = 0; i < 10; i++) {
      const leaf = new Graphics();
      const color = colors[i % colors.length];
      leaf.ellipse(0, 0, 4.5, 2.2).fill(color);
      leaf.rotation = Math.random() * Math.PI;
      leaf.position.set(baseX + (Math.random() - 0.5) * 26, baseY + (Math.random() - 0.5) * 14);
      this.fxLayer.addChild(leaf);
      this.particles.push({
        sprite: leaf,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -(0.7 + Math.random() * 1.1),
        gravity: 0.035,
        life: 0,
        maxLife: 650 + Math.random() * 450,
      });
    }
  }

  /** Subtle warm-cream dust puffs kicked gently around the Shelter base when flipped */
  private spawnFlipDust(pos: { x: number; y: number }, propH: number): void {
    if (this.state.reduceMotion) return;
    const base = this.toPx(pos.x, pos.y);
    const colors = [0xe8dac2, 0xd8c6aa, 0xf2e6d4];
    for (let i = 0; i < 6; i++) {
      const dust = new Graphics();
      dust.circle(0, 0, 2.2 + (i % 3) * 0.7).fill({ color: colors[i % colors.length] });
      const dir = i % 2 === 0 ? -1 : 1;
      dust.position.set(
        base.x + dir * (10 + Math.random() * Math.max(18, propH * 0.28)),
        base.y - 3 - Math.random() * 10,
      );
      this.fxLayer.addChild(dust);
      this.particles.push({
        sprite: dust,
        vx: dir * (0.28 + Math.random() * 0.35),
        vy: -(0.14 + Math.random() * 0.22),
        gravity: -0.002,
        life: 0,
        maxLife: 380 + Math.random() * 140,
        smoke: { peakAlpha: 0.28, grow: 0.7 },
      });
    }
  }

  private spawnSparkles(pos: { x: number; y: number }, colors: number[]): void {
    if (this.state.reduceMotion) return;
    const base = this.toPx(pos.x, pos.y);
    for (let i = 0; i < 14; i++) {
      const dot = new Graphics();
      dot.circle(0, 0, 1.4 + Math.random() * 2.2).fill(colors[i % colors.length]);
      dot.position.set(base.x + (Math.random() - 0.5) * 60, base.y + (Math.random() - 0.5) * 34);
      this.fxLayer.addChild(dot);
      this.particles.push({
        sprite: dot,
        vx: (Math.random() - 0.5) * 0.9,
        vy: -(0.4 + Math.random() * 0.9),
        gravity: 0.012,
        life: 0,
        maxLife: 700 + Math.random() * 600,
      });
    }
  }

  private showFloatingText(pos: { x: number; y: number }, text: string): void {
    if (!text) return;
    const anchor = this.toPx(pos.x, pos.y);
    const txt = new Text({
      text,
      style: new TextStyle({
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 15,
        fontWeight: '700',
        fill: 0xfffcf6,
        stroke: { color: 0x3d3832, width: 3 },
        dropShadow: { alpha: 0.35, blur: 4, distance: 1 },
      }),
    });
    txt.anchor.set(0.5, 1);
    txt.scale.set(this.textScale);
    txt.position.set(anchor.x, anchor.y - 34);
    this.labelLayer.addChild(txt);

    const start = performance.now();
    /* Reduce Motion: the reward line fades in place instead of drifting upward */
    const rise = this.state.reduceMotion ? 0 : 44;
    const animate = () => {
      if (this.disposed || txt.destroyed) return;
      const p = (performance.now() - start) / 1300;
      txt.y = anchor.y - 34 - p * rise;
      txt.alpha = Math.max(0, 1 - Math.max(0, p - 0.25) / 0.75);
      if (p < 1) {
        requestAnimationFrame(animate);
      } else {
        txt.destroy();
      }
    };
    requestAnimationFrame(animate);
  }

  /* ── Walking ── */

  /** `durationMs` walks at a calm fixed pace that covers the distance in that time */
  private walkTo(x: number, y: number, onArrive?: () => void, durationMs?: number): void {
    this.travelerFlipped = x < this.targetX;
    this.walkingTo = { x, y };
    this.walkSpeed = durationMs ? Math.hypot(x - this.targetX, y - this.targetY) / durationMs : null;
    this.pendingCallback = onArrive ?? null;
    this.footstepAccum = 0;
    this.setPose('walk');
  }

  /**
   * Advance the 4-frame walk cycle (0 → 1 → 2 → 3 → 0) and play a footstep on each
   * foot-contact frame. Returns false when the still single-pose walk is in use.
   */
  private stepWalkCycle(dt: number): boolean {
    const sprite = this.travelerSprite;
    if (!this.walkCycleReady() || this.currentPose !== 'walk' || !sprite) return false;
    /* Wait until the walk sprite itself has loaded (never retexture the outgoing pose) */
    if (!this.walkFrames.includes(sprite.texture)) return true;

    const frameMs = this.walkSpeed ? STROLL_FRAME_MS : WALK_FRAME_MS;
    this.walkFrameElapsed += dt;
    while (this.walkFrameElapsed >= frameMs) {
      this.walkFrameElapsed -= frameMs;
      this.walkFrameIndex = (this.walkFrameIndex + 1) % this.walkFrames.length;
      if (this.walkFrameIndex % 2 === 0) playFootstep();
    }
    sprite.texture = this.walkFrames[this.walkFrameIndex];
    return true;
  }

  private handleFloorPointerDown = (event: { global: { x: number; y: number } }): void => {
    if (!this.entryDone || this.actionPlaying || this.pendingStation !== null || this.sleepMode) return;
    if (this.movingShelter) {
      this.movingShelter = false;
      this.syncShelterSpots();
      this.emitStationState();
    }
    const { x: nx, y: ny } = this.toNorm(event.global.x, event.global.y);

    const area = this.sceneConfig?.walkableArea ?? FALLBACK_WALK_AREA;
    if (nx < area.xMin || nx > area.xMax || ny < area.yMin || ny > area.yMax) return;

    if (this.interactionLock) this.cancelActiveWalk();
    this.pendingQueuedAction = null;

    if (this.sleepMode || this.restingOnShelter || this.sleepingInShelter || this.currentPose === 'sleep' || this.currentPose === 'read') {
      this.wakeUp();
      this.setPose('idle');
    }

    const clamped = this.clampFloorTarget(nx, ny);
    playFootstep();
    this.walkTo(clamped.x, clamped.y, () => {
      this.setPose('idle');
    });
  };

  /* ── Entry animation ── */

  private startEntryAnimation(): void {
    const entry = this.sceneConfig?.entryPoint ?? FALLBACK_ENTRY;
    const idle = this.sceneConfig?.idlePoint ?? FALLBACK_IDLE;

    this.targetX = entry.x;
    this.targetY = entry.y;

    if (this.state.reduceMotion) {
      this.targetX = idle.x;
      this.targetY = idle.y;
      this.travelerNode.alpha = 1;
      this.setPose('idle');
      this.entryDone = true;
      return;
    }

    /* Appear at the threshold, pause a breath as the scene fades in, then stroll onto the roof */
    this.travelerNode.alpha = 0;
    this.travelerFlipped = idle.x < entry.x;
    this.setPose('idle');
    this.layoutTraveler();
    this.interactionLock = true;

    const startAt = STAGE_REVEAL_MS + ENTRY_PAUSE_MS;
    /* Footsteps come from the walk cycle's foot-contact frames (at the slower stroll pace) */
    this.after(startAt, () => {
      this.walkTo(
        idle.x,
        idle.y,
        () => {
          this.setPose('idle');
          this.entryDone = true;
          this.unlockInteraction();
        },
        ENTRY_STROLL_MS,
      );
    });
  }

  /* ── Restore terrace state on Continue ── */

  private restoreTerraceState(): void {
    if (this.state.siteId !== 'terrace') {
      this.fireLit = false;
      setCampfireAudio(false);
      return;
    }
    const ts = this.terrace;
    const weatherNow = this.sceneWeather(this.state);

    if (ts.fireLit && isOpenAirFirepit(this.fireTier()) && (weatherNow === 'rain' || weatherNow === 'wind')) {
      ts.fireLit = false;
      saveTerraceState(ts);
      this.fireLit = false;
      setCampfireAudio(false);
    } else if (ts.fireLit) {
      this.fireLit = true;
      setCampfireAudio(true, this.fireProfile().crackle);
      const fp = this.hotspots.find((h) => h.config.id === 'firepit');
      if (fp) this.ensureFireEffects(fp);
    }

    for (const boxId of ts.searchedBoxes) {
      const box = this.hotspots.find((h) => h.config.id === boxId);
      if (box) {
        this.markCrateEmptied(box);
        this.showSearchedBox(box);
      }
    }

    for (const weedId of ts.clearedWeeds) {
      const weed = this.hotspots.find((h) => h.config.id === weedId);
      if (weed) {
        this.disableHotspotInteraction(weed);
        if (weed.propSprite) weed.propSprite.alpha = 0;
      }
    }

    /* Build slots show whatever the player placed there (or an empty "Build here" spot) */
    for (const hs of this.hotspots) {
      if (hs.slot) this.applySlot(hs, false);
    }
    /* Fixed stations at their saved tier */
    for (const station of this.sceneConfig?.stations ?? []) {
      if (station.assignableId) continue;
      const hs = this.stationHotspot(station);
      if (hs) this.applyStationTier(hs, station, false);
    }
    this.refreshStationLabels();
    this.syncShelterSpots();
  }

  /* ── Layout ── */

  private layout(): void {
    const { width: W, height: H } = this;
    this.updateStageRect();
    const { width: SW, height: SH } = this.stage;

    this.floorHit.clear();
    this.floorHit.rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.001 });
    this.floorHit.hitArea = new Rectangle(0, 0, W, H);

    const hasGaps = stageLeavesGaps(this.stage, W, H);
    if (this.bgSprite) {
      this.bgSprite.scale.set(SW / (this.bgSprite.texture.width || 1));
      this.bgSprite.position.set(this.stage.x + SW / 2, this.stage.y + SH / 2);
      if (this.bgFeather && this.bgFeatherCanvas && this.bgFillCanvas) {
        if (hasGaps) {
          const gapL = this.stage.x > 0.5;
          const gapR = this.stage.x + SW < W - 0.5;
          const gapT = this.stage.y > 0.5;
          const gapB = this.stage.y + SH < H - 0.5;
          const key = `${gapL}-${gapR}-${gapT}-${gapB}`;
          if (key !== this.bgFeatherKey) {
            this.bgFeatherKey = key;
            drawEdgeFeatherOverlayCanvas(this.bgFeatherCanvas, this.bgFillCanvas, gapL, gapR, gapT, gapB);
            this.bgFeather.texture.source.update();
          }
          this.bgFeather.visible = true;
          this.bgFeather.position.copyFrom(this.bgSprite.position);
          this.bgFeather.width = SW;
          this.bgFeather.height = SH;
        } else {
          this.bgFeather.visible = false;
        }
      }
    }
    if (this.bgFill) {
      const tex = this.bgFill.texture;
      this.bgFill.visible = hasGaps;
      if (this.bgFillOwnedTexture && tex === this.bgFillOwnedTexture) {
        const totalW = SOFT_FILL_W + SOFT_FILL_PAD * 2;
        const totalH = SOFT_FILL_H + SOFT_FILL_PAD * 2;
        const needLeft = Math.max(0, this.stage.x);
        const needRight = Math.max(0, W - (this.stage.x + SW));
        const needTop = Math.max(0, this.stage.y);
        const needBottom = Math.max(0, H - (this.stage.y + SH));
        const scaleX = Math.max(SW / SOFT_FILL_W, needLeft / SOFT_FILL_PAD, needRight / SOFT_FILL_PAD, W / totalW);
        const scaleY = Math.max(SH / SOFT_FILL_H, needTop / SOFT_FILL_PAD, needBottom / SOFT_FILL_PAD, H / totalH);
        this.bgFill.scale.set(scaleX, scaleY);
        this.bgFill.position.set(this.stage.x + SW / 2, this.stage.y + SH / 2);
      } else {
        this.bgFill.scale.set(Math.max(W / (tex.width || 1), H / (tex.height || 1)) * 1.02);
        this.bgFill.position.set(W / 2, H / 2);
      }
    }
    this.drawFallback();

    this.mulWash.width = W;
    this.mulWash.height = H;
    this.scrWash.width = W;
    this.scrWash.height = H;
    const glowSize = Math.max(W, H) * 0.7;
    this.sunGlow.width = glowSize;
    this.sunGlow.height = glowSize;
    this.warmth.position.set(W * 0.5, H * 0.82);
    this.warmth.width = W * 1.1;
    this.warmth.height = H * 0.9;

    for (const hs of this.hotspots) {
      const { x: px, y: py } = this.toPx(hs.config.position.x, hs.config.position.y);
      hs.root.position.set(px, py);
      /* Sprite-less spots (stairwell door) sit flat beneath everything; unbuilt station blueprints are floor decals */
      const isBlueprint = !!hs.blueprint?.visible;
      hs.root.zIndex = isBlueprint ? 1 : hs.propSprite ? Math.round(py) : 0;

      const hr = hs.config.hitRect;
      if (hr) {
        hs.root.hitArea = new Rectangle(hr.dx * SW, hr.dy * SH, hr.w * SW, hr.h * SH);
      } else if (isBlueprint && hs.blueprint) {
        const rx = this.drawBlueprint(hs);
        hs.root.hitArea = new Circle(0, 0, Math.max(24, rx));
        if (hs.propShadow) hs.propShadow.visible = false;
      } else if (hs.propSprite && hs.config.propScale && hs.propSprite.texture !== Texture.EMPTY) {
        const pH = this.hotspotPropHeight(hs);
        const pScale = pH / (hs.propSprite.texture.height || 100);
        this.applyHotspotSpriteScale(hs);

        const pW = hs.propSprite.texture.width * pScale;
        this.layoutHotspotShadow(hs, pW);
        this.layoutHotspotAffordance(hs, pW, pH);
        if (hs.fireHood) {
          if (this.tierOf('firepit') >= 4 && hs.propSprite.visible) {
            this.drawFirepitShelterHood(hs.fireHood, pW, pH);
            hs.fireHood.visible = true;
          } else {
            hs.fireHood.visible = false;
          }
        }
        const hitRadius = Math.max(28, Math.max(pW, pH) * 0.52);
        hs.root.hitArea = new Circle(0, -pH * 0.48, hitRadius);
      } else {
        if (hs.propShadow) hs.propShadow.visible = false;
        if (hs.fireHood) hs.fireHood.visible = false;
        this.hideHotspotAffordance(hs);
      }
      if (hs.glows.length) this.layoutStationGlows(hs);
    }

    if (this.fireGlow && this.sceneConfig) {
      const fp = this.sceneConfig.hotspots.find((h) => h.id === 'firepit');
      if (fp) {
        const p = this.toPx(fp.position.x, fp.position.y);
        this.fireGlow.position.set(p.x, p.y - SH * 0.03);
        const fgSize = this.fireGlowSize();
        this.fireGlow.width = fgSize;
        this.fireGlow.height = fgSize;
      }
    }

    for (const s of this.stars) {
      s.sprite.position.set(W * s.nx, H * s.ny);
    }

    this.layoutTraveler();
    this.updateHotspotAffordances();
    this.emitStage();
    this.emitHoverLabel();
  }

  /** Report the fitted stage when it actually moved (layout also runs on sprite loads and builds) */
  private emitStage(): void {
    const s = this.stage;
    const prev = this.emittedStage;
    if (prev && prev.x === s.x && prev.y === s.y && prev.width === s.width && prev.height === s.height) return;
    this.emittedStage = { ...s };
    this.onStage?.({ ...s });
  }

  private warmthTarget(): number {
    return 0.03 + (Math.min(100, this.state.cozyIndex) / 100) * 0.22;
  }

  /** Place each station glow on the window/lantern painted in its current tier sprite */
  private layoutStationGlows(hs: HotspotNode): void {
    const tex = hs.propSprite?.texture;
    const ready = !!tex && tex !== Texture.EMPTY && hs.spriteSrc === hs.config.propSprite;
    for (const g of hs.glows) {
      g.sprite.visible = ready;
      if (!ready || !tex) continue;
      const SH = this.stage.height;
      const pH = SH * (hs.config.propScale ?? 0.1);
      const pW = tex.width * (pH / (tex.height || 1));
      const sign = hs.config.flipX ? -1 : 1;
      const base = this.toPx(hs.config.position.x, hs.config.position.y);
      g.sprite.position.set(base.x + (g.anchor.x - 0.5) * pW * sign, base.y - (1 - g.anchor.y) * pH);
      g.sprite.width = SH * g.anchor.size;
      g.sprite.height = SH * g.anchor.size;
    }
  }

  /* ── Frame update ── */

  private update(ticker: Ticker): void {
    const dt = ticker.deltaMS;
    this.elapsed += dt / 1000;

    if (this.lightTweenMS < LIGHTING_TWEEN_MS) {
      this.lightTweenMS = Math.min(LIGHTING_TWEEN_MS, this.lightTweenMS + dt);
    }
    const rawT = this.state.reduceMotion ? 1 : this.lightTweenMS / LIGHTING_TWEEN_MS;
    const ease = easeInOutCubic(rawT);

    const from = this.lightFrom;
    const c = this.current;
    const t = this.target;
    for (let i = 0; i < 3; i++) {
      c.mul[i] = lerp(from.mul[i], t.mul[i], ease);
      c.scr[i] = lerp(from.scr[i], t.scr[i], ease);
      c.sun[i] = lerp(from.sun[i], t.sun[i], ease);
    }
    c.mulAlpha = lerp(from.mulAlpha, t.mulAlpha, ease);
    c.scrAlpha = lerp(from.scrAlpha, t.scrAlpha, ease);
    c.sunAlpha = lerp(from.sunAlpha, t.sunAlpha, ease);
    c.sunX = lerp(from.sunX, t.sunX, ease);
    c.sunY = lerp(from.sunY, t.sunY, ease);
    c.lantern = lerp(from.lantern, t.lantern, ease);
    c.markerGlow = lerp(from.markerGlow, t.markerGlow, ease);
    c.nightFactor = lerp(from.nightFactor, t.nightFactor, ease);
    c.fireIntensity = lerp(from.fireIntensity, t.fireIntensity, ease);
    const k = this.state.reduceMotion ? 1 : 1 - Math.exp(-dt / 380);
    this.warmthCurrent = lerp(this.warmthCurrent, this.warmthTarget(), k);

    if (this.backdropReady && this.app.stage.alpha < 1) {
      this.app.stage.alpha = this.state.reduceMotion ? 1 : Math.min(1, this.app.stage.alpha + dt / STAGE_REVEAL_MS);
    }

    if (this.travelerNode.alpha < 1) {
      this.travelerNode.alpha = this.state.reduceMotion ? 1 : Math.min(1, this.travelerNode.alpha + dt / 520);
    }

    const nowMs = performance.now();
    for (const hs of this.hotspots) {
      if (hs.flipAnim) {
        if (this.state.reduceMotion || nowMs - hs.flipAnim.startMs >= hs.flipAnim.durationMs) {
          hs.flipAnim = null;
        }
        this.applyHotspotSpriteScale(hs);
      }
      if (!hs.blueprint?.visible) continue;
      hs.blueprint.alpha = hs.hovered
        ? 1
        : this.state.reduceMotion
          ? 0.8
          : 0.62 + 0.25 * Math.sin(this.elapsed * 2.2);
    }
    this.updateHotspotAffordances();

    /* Station window & lantern glows warm up at dusk and night */
    const flicker = this.state.reduceMotion
      ? 1
      : 0.88 + 0.08 * Math.sin(this.elapsed * 5.3) + 0.04 * Math.sin(this.elapsed * 11.1);
    for (const hs of this.hotspots) {
      for (const g of hs.glows) g.sprite.alpha = 0.78 * this.current.lantern * flicker;
    }

    /* Night stars & rooftop fireflies */
    const nf = this.current.nightFactor;
    this.starLayer.visible = nf > 0.01;
    this.fireflyLayer.visible = nf > 0.01;
    if (nf > 0.01) {
      for (const s of this.stars) {
        const twinkle = this.state.reduceMotion
          ? 1
          : 0.55 + 0.45 * Math.sin(this.elapsed * s.speed + s.phase);
        s.sprite.alpha = nf * s.baseAlpha * twinkle;
      }
      const stepSec = dt / 1000;
      for (const f of this.fireflies) {
        if (!this.state.reduceMotion) {
          f.nx += (f.vx + Math.sin(this.elapsed * 0.9 + f.phase) * 0.004) * stepSec;
          f.ny += (f.vy + Math.cos(this.elapsed * 1.1 + f.phase) * 0.003) * stepSec;
          if (f.nx < 0.14 || f.nx > 0.84) f.vx *= -1;
          if (f.ny < 0.44 || f.ny > 0.82) f.vy *= -1;
        }
        const fp = this.toPx(f.nx, f.ny);
        f.sprite.position.set(fp.x, fp.y);
        const pulse = this.state.reduceMotion
          ? 0.8
          : 0.35 + 0.65 * Math.max(0, Math.sin(this.elapsed * f.speed + f.phase));
        f.sprite.alpha = nf * pulse;
      }
    }

    /* Walking */
    if (this.walkingTo) {
      const pace = this.walkSpeed ?? (this.state.reduceMotion ? 0.0012 : 0.00055);
      const speed = pace * dt;
      const dx = this.walkingTo.x - this.targetX;
      const dy = this.walkingTo.y - this.targetY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.008) {
        this.targetX = this.walkingTo.x;
        this.targetY = this.walkingTo.y;
        this.walkingTo = null;
        this.walkSpeed = null;
        this.layoutTraveler();
        if (this.pendingCallback) {
          const cb = this.pendingCallback;
          this.pendingCallback = null;
          cb();
        }
      } else {
        this.targetX += (dx / dist) * Math.min(speed, dist);
        this.targetY += (dy / dist) * Math.min(speed, dist);
        this.travelerFlipped = dx < 0;
        if (!this.stepWalkCycle(dt)) {
          /* Single still stride (Reduce Motion / frames not loaded): steady footsteps */
          this.footstepAccum += dt;
          if (this.footstepAccum >= 380) {
            this.footstepAccum = 0;
            playFootstep();
          }
        }
        this.layoutTraveler();
      }
    }

    /* Breathing idle */
    if (this.currentPose === 'idle' && this.travelerSprite && !this.state.reduceMotion) {
      this.breathPhase += dt / 1000;
      const breathScale = 1 + 0.015 * Math.sin(this.breathPhase * 1.7);
      const targetH = this.stage.height * BASE_STANDING_HEIGHT_RATIO * this.travelerDepthScale() * POSE_HEIGHT_SCALE.idle;
      const tex = this.travelerSprite.texture;
      const baseScale = (targetH / (tex.height || 1)) * this.poseScaleMultiplier;
      this.travelerSprite.scale.y = baseScale * breathScale;
    }

    /* Walking bob (relative to travelerNode feet): lowest at each foot contact, highest mid-stride */
    if (this.currentPose === 'walk' && this.travelerSprite && !this.state.reduceMotion) {
      if (this.walkFrames.includes(this.travelerSprite.texture)) {
        const frameMs = this.walkSpeed ? STROLL_FRAME_MS : WALK_FRAME_MS;
        const stride = ((this.walkFrameIndex % 2) + Math.min(1, this.walkFrameElapsed / frameMs)) / 2;
        const amplitude = this.walkSpeed ? WALK_BOB_PX * 0.8 : WALK_BOB_PX;
        this.travelerSprite.y = this.walkingTo ? -amplitude * Math.sin(Math.PI * stride) : 0;
      } else {
        const cadence = this.walkSpeed ? 0.55 : 1;
        this.travelerSprite.y = -WALK_BOB_PX * Math.abs(Math.sin(this.elapsed * 8.5 * cadence));
      }
    }

    /* Fire flames & particles */
    if (this.fireLit) {
      this.drawFlames();
      this.spawnFireEmbers();
    }
    this.updateParticles(dt);
    this.updateWeather(dt);

    if (this.fireGlow && this.fireLit) {
      const prof = this.fireProfile();
      const flicker = this.state.reduceMotion
        ? 0.78
        : 0.72 + 0.18 * Math.sin(this.elapsed * 7.2) + 0.1 * Math.sin(this.elapsed * 13.7);
      this.fireGlow.alpha = Math.min(1, this.current.fireIntensity * flicker * prof.glowBoost);
      this.fireGlow.tint = prof.glowTint;
      const fgSize = this.fireGlowSize();
      this.fireGlow.width = fgSize;
      this.fireGlow.height = fgSize;
    }

    this.applyLighting();
  }

  private fireTier(): FirepitTier {
    if (this.state.siteId !== 'terrace') return 3;
    return Math.max(1, Math.min(4, this.terrace.firepitTier)) as FirepitTier;
  }

  private fireProfile(): FireProfile {
    return FIRE_TIERS[this.fireTier()];
  }

  /** Warm radial pool size: wider per tier, and wider still at dusk/night */
  private fireGlowSize(): number {
    const prof = this.fireProfile();
    return this.stage.height * (0.34 + this.current.nightFactor * prof.nightGlow) * prof.glowScale;
  }

  private firepitNode(): HotspotNode | undefined {
    return this.hotspots.find((h) => h.config.id === 'firepit');
  }

  private drawFlames(): void {
    const node = this.firepitNode();
    if (!this.fireFlames || !node) return;
    const prof = this.fireProfile();
    const SH = this.stage.height;
    const propH = SH * (node.config.propScale ?? 0.085);
    /* Local to firepit root (bottom-center of the fire pit sprite) */
    const cy = -propH * 0.45;
    /* Sized against the original ring so Tier 1 keeps the familiar modest flame */
    const base = Math.max(0.7, (SH * 0.085) / 58);
    const unit = base * prof.flame;
    const wide = base * (1 + (prof.flame - 1) * 0.6);
    const still = this.state.reduceMotion;
    const t = this.elapsed;
    const sway = still ? 0 : Math.sin(t * 9) * 2.4 * unit;
    const hScale = still ? 1 : 0.9 + 0.18 * Math.sin(t * 12.4);

    const g = this.fireFlames;
    g.clear();

    /* Tier 3: warm glowing coal bed pulsing beneath the flames */
    if (prof.coals) {
      const pulse = still ? 0.6 : 0.5 + 0.22 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 5.1);
      g.ellipse(0, cy + 3 * base, 15 * wide, 4.2 * base).fill({ color: 0xc2410c, alpha: 0.55 * pulse + 0.2 });
      g.ellipse(0, cy + 2.6 * base, 9.5 * wide, 2.8 * base).fill({ color: 0xff7a24, alpha: 0.7 * pulse + 0.15 });
      g.ellipse(0, cy + 2.2 * base, 5 * wide, 1.6 * base).fill({ color: 0xffc860, alpha: 0.8 * pulse + 0.1 });
    }

    /* Side tongues (Tier 2+): smaller licks swaying on their own rhythm */
    for (let i = 1; i <= prof.tongues; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const ring = Math.ceil(i / 2);
      const phase = i * 1.7;
      const lick = still ? 1 : 0.82 + 0.26 * Math.sin(t * (10 + i * 1.3) + phase);
      const tSway = still ? 0 : Math.sin(t * (7.5 + i) + phase) * 1.8 * unit;
      const ox = side * (4.5 + 3.2 * ring) * wide + tSway * 0.6;
      const h = (0.72 - ring * 0.1) * lick;
      g.ellipse(ox, cy - 7 * unit * h, 5.2 * wide, 10 * unit * h).fill({ color: 0xe8551a, alpha: 0.72 });
      g.ellipse(ox * 0.95, cy - 5.6 * unit * h, 3.1 * wide, 6.6 * unit * h).fill({ color: 0xffb53a, alpha: 0.85 });
    }

    /* Main flame: deep amber outer, golden middle, bright core */
    g.ellipse(sway * 0.5, cy - 9 * unit * hScale, 9 * wide, 13 * unit * hScale).fill({ color: 0xff6a1a, alpha: 0.78 });
    g.ellipse(-sway * 0.4, cy - 7 * unit * hScale, 6 * wide, 9.5 * unit * hScale).fill({ color: 0xffa832, alpha: 0.88 });
    g.ellipse(sway * 0.2, cy - 5 * unit * hScale, 3.2 * wide, 5.5 * unit * hScale).fill({ color: 0xffe488, alpha: 0.95 });

    /* Tier 3: an extra flickering tip licking above the main flame */
    if (prof.tongues >= 4 && !still) {
      const tip = 0.6 + 0.4 * Math.max(0, Math.sin(t * 6.7));
      g.ellipse(sway * 0.8, cy - 21 * unit * hScale, 3.4 * wide, 6 * unit * tip).fill({ color: 0xff8a2a, alpha: 0.55 * tip });
    }
  }

  private spawnFireEmbers(): void {
    const node = this.firepitNode();
    if (this.state.reduceMotion || !node) return;
    const prof = this.fireProfile();
    const SH = this.stage.height;
    const propH = SH * (node.config.propScale ?? 0.085);
    const base = this.toPx(node.config.position.x, node.config.position.y);
    const baseX = base.x;
    const baseY = base.y - propH * 0.48;
    const spread = 14 * (1 + (prof.flame - 1) * 0.8);

    if (Math.random() < prof.emberChance) {
      const ember = new Graphics();
      const size = 1.4 + Math.random() * 2.0;
      const isHot = Math.random() < 0.4;
      ember.circle(0, 0, size).fill(isHot ? 0xffd268 : 0xff6b24);
      ember.position.set(baseX + (Math.random() - 0.5) * spread, baseY);
      this.fxLayer.addChild(ember);
      /* Bigger fires loft their embers higher and steadier */
      const lift = 0.85 + (prof.flame - 1) * 0.6;
      this.particles.push({
        sprite: ember,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -(0.55 + Math.random() * 0.8) * lift,
        gravity: -0.008,
        life: 0,
        maxLife: (650 + Math.random() * 750) * lift,
      });
    }

    /* Tier 3: soft, curling translucent smoke wisps */
    if (prof.smokeChance > 0 && Math.random() < prof.smokeChance) {
      const wisp = new Graphics();
      wisp.circle(0, 0, 5 + Math.random() * 3).fill({ color: 0xd9d0c6 });
      wisp.position.set(baseX + (Math.random() - 0.5) * 8, baseY - 26 * Math.max(0.7, (SH * 0.085) / 58) * prof.flame);
      this.fxLayer.addChild(wisp);
      this.particles.push({
        sprite: wisp,
        vx: (Math.random() - 0.5) * 0.35 + 0.12,
        vy: -(0.32 + Math.random() * 0.2),
        gravity: -0.002,
        life: 0,
        maxLife: 2000 + Math.random() * 900,
        smoke: { peakAlpha: 0.16 + Math.random() * 0.08, grow: 2.2 },
      });
    }
  }

  private updateParticles(dt: number): void {
    const step = dt / 16.67;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += p.gravity * step;
      p.sprite.x += p.vx * step;
      p.sprite.y += p.vy * step;
      const ratio = p.life / p.maxLife;
        if (p.smoke) {
          p.sprite.alpha = Math.max(0, p.smoke.peakAlpha * Math.sin(Math.PI * Math.min(1, ratio)));
          p.sprite.scale.set(1 + ratio * p.smoke.grow);
        } else {
          p.sprite.alpha = Math.max(0, 1 - ratio);
          p.sprite.scale.set(Math.max(0.25, 1 - ratio * 0.65));
        }
      if (p.life >= p.maxLife) {
        p.sprite.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  private updateWeather(dt: number): void {
    const walk = this.sceneConfig?.walkableArea ?? FALLBACK_WALK_AREA;
    const f = this.weatherFrame;
    f.dtMs = dt;
    f.elapsedSec = this.elapsed;
    f.width = this.width;
    f.height = this.height;
    f.stage = this.stage;
    f.nightFactor = this.current.nightFactor;
    f.floor.xMin = walk.xMin + 0.04;
    f.floor.xMax = walk.xMax - 0.06;
    f.floor.yMin = walk.yMin + 0.03;
    f.floor.yMax = walk.yMax;
    this.weatherLayer.update(f);

    /* Uncut weeds lean with the wind (rooted at their base), a little more in each gust */
    const gust = this.weatherLayer.gust;
    const swaying = this.sceneWeather(this.state) === 'wind' && !this.state.reduceMotion;
    for (const hs of this.hotspots) {
      if (hs.config.type !== 'weeds' || !hs.propSprite) continue;
      hs.propSprite.rotation =
        swaying && !hs.interacted
          ? WEED_SWAY * (0.3 + gust) * Math.sin(this.elapsed * (1.8 + gust * 1.6) + hs.config.position.x * 9)
          : 0;
    }
  }

  private layoutHotspotShadow(node: HotspotNode, propW: number): void {
    const sh = node.propShadow;
    if (!sh) return;
    const stationTier = node.config.station ? this.tierOf(node.config.station) : 0;
    if (
      !node.propSprite?.visible ||
      node.propSprite.alpha <= 0.02 ||
      !shouldRenderGroundShadow(node.config, stationTier)
    ) {
      sh.visible = false;
      return;
    }
    /* One feathered warm-sepia radial shadow ellipse tucked cleanly at the object's ground line */
    const shW = Math.max(24, propW * 0.92);
    const shH = Math.max(8, propW * 0.16);
    sh.width = shW;
    sh.height = shH;
    sh.position.set(0, -Math.max(1, shH * 0.14));
    sh.visible = true;
    const shadowStrength = node.config.station === 'planter' && stationTier <= 1 ? 0.18 : 0.28;
    sh.alpha = node.propSprite.alpha * shadowStrength;
  }

  private drawFirepitShelterHood(g: Graphics, pW: number, pH: number): void {
    g.clear();
    const halfSpan = Math.max(26, pW * 0.56);
    const postW = Math.max(4, pW * 0.085);
    const postBaseY = -pH * 0.34;
    const roofY = -pH * 1.18;
    const peakY = -pH * 1.5;

    /* Two weathered timber posts behind/beside the stone ring */
    g.roundRect(-halfSpan + postW * 0.4, roofY, postW, postBaseY - roofY, 2)
      .fill(0x5c4734)
      .stroke({ color: 0x38281b, width: 1.4 });
    g.roundRect(halfSpan - postW * 1.4, roofY, postW, postBaseY - roofY, 2)
      .fill(0x5c4734)
      .stroke({ color: 0x38281b, width: 1.4 });

    /* Shallow sloped slate/tin rain-hood canopy keeping rain and gusts off the embers */
    g.moveTo(-halfSpan - postW, roofY + 3)
      .lineTo(0, peakY)
      .lineTo(halfSpan + postW, roofY + 3)
      .lineTo(halfSpan + postW * 0.4, roofY - 5)
      .lineTo(0, peakY - 7)
      .lineTo(-halfSpan - postW * 0.4, roofY - 5)
      .closePath()
      .fill(0x746558)
      .stroke({ color: 0x38281b, width: 1.6 });

    /* Subtle warm sunlit slate highlight along the ridge */
    g.moveTo(-halfSpan * 0.72, roofY - 2)
      .lineTo(0, peakY - 4)
      .lineTo(halfSpan * 0.72, roofY - 2)
      .stroke({ color: 0xb2a290, width: 1.5, alpha: 0.75 });
  }

  private isAffordanceActive(node: HotspotNode): boolean {
    if (this.state.siteId !== 'terrace') return false;
    if (node.config.type !== 'weeds' && node.config.type !== 'searchable') return false;
    if (!node.propSprite?.visible || node.propSprite.alpha <= 0.04) return false;
    if (this.isEmptiedCrate(node)) return this.terrace.hasAxe;
    if (node.config.type === 'weeds') return !node.interacted;
    /* Searchable crates/cartons stay illuminated while unsearched or awaiting Clean / Axe Breakdown */
    return !node.interacted || (Boolean(node.config.cleanableWhenSearched) && node.root.eventMode === 'static');
  }

  private hideHotspotAffordance(node: HotspotNode): void {
    if (node.affordanceGlow) {
      node.affordanceGlow.visible = false;
      node.affordanceGlow.alpha = 0;
    }
    for (const m of node.affordanceMotes) {
      m.sprite.visible = false;
      m.sprite.alpha = 0;
    }
  }

  private layoutHotspotAffordance(node: HotspotNode, propW: number, propH: number): void {
    const glow = node.affordanceGlow;
    if (!glow) return;
    const w = Math.max(54, propW * 1.48);
    const h = Math.max(42, propH * 1.35);
    node.affordanceBaseSize = { w, h };
    glow.position.set(0, -propH * 0.42);
    glow.width = w;
    glow.height = h;
    for (const m of node.affordanceMotes) {
      m.baseX = m.rx * propW;
      m.baseY = m.ry * propH;
      m.sprite.position.set(m.baseX, m.baseY);
    }
  }

  private updateHotspotAffordances(): void {
    const rm = this.state.reduceMotion;
    const nightBoost = this.current.nightFactor * 0.06;
    for (const node of this.hotspots) {
      if (!node.affordanceGlow) continue;
      if (!this.isAffordanceActive(node)) {
        this.hideHotspotAffordance(node);
        continue;
      }
      const highlighted = node.hovered || this.focusedHotspotId === node.config.id;
      const glow = node.affordanceGlow;
      glow.visible = true;
      glow.alpha = highlighted
        ? (rm ? 0.32 : 0.34 + 0.04 * Math.sin(this.elapsed * 2.8))
        : (rm ? 0.16 + nightBoost : 0.15 + nightBoost + 0.035 * Math.sin(this.elapsed * 1.7 + node.seedPhase));
      const scaleBoost = highlighted ? 1.08 : 1;
      glow.width = node.affordanceBaseSize.w * scaleBoost;
      glow.height = node.affordanceBaseSize.h * scaleBoost;

      for (const m of node.affordanceMotes) {
        m.sprite.visible = true;
        if (rm) {
          m.sprite.position.set(m.baseX, m.baseY);
          m.sprite.alpha = highlighted ? 0.56 : 0.36;
          m.sprite.scale.set(1);
        } else {
          const u = (this.elapsed * m.speed + m.phase) % 1;
          const fade = Math.sin(Math.PI * u);
          m.sprite.alpha = fade * (highlighted ? 0.82 : 0.56 + this.current.nightFactor * 0.12);
          m.sprite.position.set(
            m.baseX + Math.sin(u * Math.PI * 2 + m.phase * 6.28) * m.dx * 0.45 + u * m.dx * 0.35,
            m.baseY - u * m.dy,
          );
          m.sprite.scale.set(0.8 + 0.28 * fade);
        }
      }
    }
  }

  private computeAmbientRgb(overcast: number): RGB {
    const c = this.current;
    const ambBlend = 0.52 + 0.06 * c.nightFactor;
    let r = lerp(255, c.mul[0], ambBlend);
    let g = lerp(255, c.mul[1], ambBlend);
    let b = lerp(255, c.mul[2], ambBlend);
    if (overcast > 0.01) {
      const rainMix = overcast * 0.22 * (1 - 0.5 * c.nightFactor);
      r = lerp(r, 200, rainMix);
      g = lerp(g, 212, rainMix);
      b = lerp(b, 224, rainMix);
    }
    /* Subtle warm gouache softening folded directly into sprite tint so GPU sprite batching stays intact (zero filter passes) */
    return [r * 0.96, g * 0.95, b * 0.93];
  }

  private computeAmbientTint(overcast: number): number {
    return toHex(this.computeAmbientRgb(overcast));
  }

  private computePropTint(node: HotspotNode, overcast: number): number {
    let [r, g, b] = this.computeAmbientRgb(overcast);
    /* Gently warm Fire Pit T1's pale ash rim and blend Stage 3 parapet planters/grill into sunlit terrace palettes */
    if (!node.hovered) {
      if (node.config.station === 'firepit' && this.tierOf('firepit') <= 1) {
        r *= 0.91;
        g *= 0.84;
        b *= 0.75;
      } else if (node.config.station === 'planter') {
        r *= 0.96;
        g *= 0.93;
        b *= 0.84;
      } else if (node.config.station === 'grill') {
        r *= 0.98;
        g *= 0.95;
        b *= 0.89;
      }
    }
    if (node.config.type === 'searchable' && node.interacted && !node.config.clearsWhenSearched && !node.config.propSpriteAfter) {
      r *= ((SEARCHED_TINT >> 16) & 0xff) / 255;
      g *= ((SEARCHED_TINT >> 8) & 0xff) / 255;
      b *= (SEARCHED_TINT & 0xff) / 255;
    }
    if (node.hovered) {
      r = lerp(r, 255, 0.26);
      g = lerp(g, 246, 0.26);
      b = lerp(b, 229, 0.26);
    }
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  }

  private applyLighting(): void {
    const c = this.current;
    const { width: W, height: H } = this;

    /* Rain: cool misty overcast over the phase lighting (softer at night so it stays dark & cozy) */
    const overcast = this.weatherLayer.overcast;
    const mix = overcast * OVERCAST_TINT_MIX * (1 - 0.6 * c.nightFactor);
    this.mulWash.tint =
      (Math.round(lerp(c.mul[0], OVERCAST_MUL[0], mix)) << 16) |
      (Math.round(lerp(c.mul[1], OVERCAST_MUL[1], mix)) << 8) |
      Math.round(lerp(c.mul[2], OVERCAST_MUL[2], mix));
    this.mulWash.alpha = Math.min(0.85, c.mulAlpha + 0.1 * overcast * (1 - 0.5 * c.nightFactor));
    this.scrWash.tint = toHex(c.scr);
    this.scrWash.alpha = c.scrAlpha * (1 - 0.5 * overcast);
    this.sunGlow.tint = toHex(c.sun);
    this.sunGlow.alpha = c.sunAlpha * (1 - 0.6 * overcast);
    this.sunGlow.position.set(W * c.sunX, H * c.sunY);
    this.warmth.alpha = this.warmthCurrent;

    if (this.entryDone) this.travelerNode.alpha = 1;
    if (this.travelerSprite) {
      if (!this.travelerCrossfading) this.travelerSprite.alpha = 1;
      this.travelerSprite.tint = this.computeAmbientTint(overcast);
    }

    for (const hs of this.hotspots) {
      if (hs.propSprite?.visible && hs.propSprite.alpha > 0.01) {
        hs.propSprite.tint = this.computePropTint(hs, overcast);
      }
    }
  }
}
