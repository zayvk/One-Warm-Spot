/* ───── Old Apartment Terrace — Interactive Scene Config (v2) ───── */

import type {
  AssignableStationId,
  BuildSlotConfig,
  HotspotConfig,
  ShelterSceneConfig,
  StationConfig,
  StationId,
} from './types.ts';
import { SCENE_PROPS, TERRACE_STAGE_BACKDROPS, type TerraceStage } from '../media.ts';

/** Left parapet → stairwell rainwater barrel corner, tallest shelter roof → foreground box zone */
export const TERRACE_SAFE_AREA = { xMin: 0.1, xMax: 0.972, yMin: 0.3, yMax: 0.98 } as const;

const DEPTH_SCALE_MIN = 0.76;
const DEPTH_SCALE_MAX = 1.1;
const DEPTH_Y_MIN = 0.5;
const DEPTH_Y_MAX = 0.92;

/**
 * Perspective depth scale multiplier along vertical rooftop depth:
 * ~0.76 near the back parapet (y = 0.50) scaling smoothly up to ~1.10 in the foreground (y = 0.92).
 */
export function depthScale(y: number): number {
  const t = Math.max(0, Math.min(1, (y - DEPTH_Y_MIN) / (DEPTH_Y_MAX - DEPTH_Y_MIN)));
  return DEPTH_SCALE_MIN + (DEPTH_SCALE_MAX - DEPTH_SCALE_MIN) * t;
}

/* ── Randomizable box & weed variants ── */

/** Heavy wooden crates: there from the start, opened once, and stay on the roof (`boxes-intact` / `box-double` = legacy keys) */
export type TerraceCrateVariant = 'woodcrate-1' | 'woodcrate-2' | 'woodcrate-3' | 'boxes-intact' | 'box-double';
/** Light cardboard cartons: searched → Clean to remove; wind blows fresh ones in (`box-single` = legacy key) */
export type TerraceCardboardVariant = 'cardboard-1' | 'cardboard-2' | 'cardboard-3' | 'box-single';
export type TerraceBoxVariant = TerraceCrateVariant | TerraceCardboardVariant;
export type TerraceWeedVariant = 'weeds-1' | 'weeds-2' | 'weeds-3';
export type TerracePropVariant = TerraceBoxVariant | TerraceWeedVariant;

export interface TerracePropVariantConfig {
  sprite: string;
  spriteAfter?: string;
  label: string;
  /** Hover text once searched */
  searchedLabel?: string;
  reward: Record<string, number>;
  /** Base sprite height relative to the stage */
  propScale: number;
  collider: { rx: number; ry: number };
  /** Footprint radius (stage-height units) used to keep spawns apart */
  spawnRadius: number;
}

export const EMPTY_CRATE_NOTICE = 'Needs an Axe to break down';
const EMPTY_CRATE_LABEL = `Empty Wooden Crate — ${EMPTY_CRATE_NOTICE}`;
const EMPTY_CARDBOARD_LABEL = 'Empty Cardboard Box — Clean';

export const TERRACE_CRATE_VARIANTS: Record<TerraceCrateVariant, TerracePropVariantConfig> = {
  'woodcrate-1': {
    sprite: SCENE_PROPS.s1Woodcrate1,
    label: 'Broken Wooden Crate — Search',
    searchedLabel: EMPTY_CRATE_LABEL,
    reward: { scrap: 2, timber: 3 },
    propScale: 0.075,
    collider: { rx: 0.031, ry: 0.019 },
    spawnRadius: 0.041,
  },
  'woodcrate-2': {
    sprite: SCENE_PROPS.s1Woodcrate2,
    label: 'Splintered Wooden Crate — Search',
    searchedLabel: EMPTY_CRATE_LABEL,
    reward: { timber: 4, cloth: 1 },
    propScale: 0.065,
    collider: { rx: 0.037, ry: 0.021 },
    spawnRadius: 0.044,
  },
  'woodcrate-3': {
    sprite: SCENE_PROPS.s1Woodcrate3,
    label: 'Weathered Wooden Crate — Search',
    searchedLabel: EMPTY_CRATE_LABEL,
    reward: { timber: 3, scrap: 2, cloth: 1 },
    propScale: 0.072,
    collider: { rx: 0.034, ry: 0.021 },
    spawnRadius: 0.042,
  },
  'boxes-intact': {
    sprite: SCENE_PROPS.s1Woodcrate1,
    label: 'Broken Wooden Crate — Search',
    searchedLabel: EMPTY_CRATE_LABEL,
    reward: { scrap: 2, timber: 3 },
    propScale: 0.075,
    collider: { rx: 0.031, ry: 0.019 },
    spawnRadius: 0.041,
  },
  'box-double': {
    sprite: SCENE_PROPS.s1Woodcrate2,
    label: 'Splintered Wooden Crate — Search',
    searchedLabel: EMPTY_CRATE_LABEL,
    reward: { timber: 4, cloth: 1 },
    propScale: 0.065,
    collider: { rx: 0.037, ry: 0.021 },
    spawnRadius: 0.044,
  },
};

/** The 3 wooden crate variants rolled on new runs (excludes legacy alias keys) */
export const FRESH_CRATE_VARIANTS: readonly TerraceCrateVariant[] = ['woodcrate-1', 'woodcrate-2', 'woodcrate-3'];

export const TERRACE_CARDBOARD_VARIANTS: Record<TerraceCardboardVariant, TerracePropVariantConfig> = {
  'cardboard-1': {
    sprite: SCENE_PROPS.s1Cardboard1,
    label: 'Cardboard Box — Search',
    searchedLabel: EMPTY_CARDBOARD_LABEL,
    reward: { cloth: 1, scrap: 1, timber: 1 },
    propScale: 0.061,
    collider: { rx: 0.026, ry: 0.016 },
    spawnRadius: 0.036,
  },
  'cardboard-2': {
    sprite: SCENE_PROPS.s1Cardboard2,
    label: 'Cardboard Pair — Search',
    searchedLabel: EMPTY_CARDBOARD_LABEL,
    reward: { cloth: 1, scrap: 1, timber: 1 },
    propScale: 0.061,
    collider: { rx: 0.026, ry: 0.016 },
    spawnRadius: 0.036,
  },
  'cardboard-3': {
    sprite: SCENE_PROPS.s1Cardboard3,
    label: 'Taped Carton — Search',
    searchedLabel: EMPTY_CARDBOARD_LABEL,
    reward: { cloth: 2, scrap: 1 },
    propScale: 0.06,
    collider: { rx: 0.026, ry: 0.016 },
    spawnRadius: 0.036,
  },
  'box-single': {
    sprite: SCENE_PROPS.s1Cardboard1,
    label: 'Cardboard Box — Search',
    searchedLabel: EMPTY_CARDBOARD_LABEL,
    reward: { scrap: 1, timber: 1, cloth: 1 },
    propScale: 0.061,
    collider: { rx: 0.026, ry: 0.016 },
    spawnRadius: 0.036,
  },
};

export const TERRACE_BOX_VARIANTS: Record<TerraceBoxVariant, TerracePropVariantConfig> = {
  ...TERRACE_CRATE_VARIANTS,
  ...TERRACE_CARDBOARD_VARIANTS,
};

/** The cartons the wind blows in (fresh art only — never wooden crates or the legacy parcel) */
export const WIND_CARDBOARD_VARIANTS: readonly TerraceCardboardVariant[] = ['cardboard-1', 'cardboard-2', 'cardboard-3'];

export const TERRACE_WEED_VARIANTS: Record<TerraceWeedVariant, TerracePropVariantConfig> = {
  'weeds-1': {
    sprite: SCENE_PROPS.s1Weed1,
    label: 'Overgrown Tufts — Clean',
    reward: { seeds: 1, cloth: 1 },
    propScale: 0.053,
    collider: { rx: 0.026, ry: 0.015 },
    spawnRadius: 0.032,
  },
  'weeds-2': {
    sprite: SCENE_PROPS.s1Weed2,
    label: 'Cracked-Concrete Clover — Clean',
    reward: { seeds: 1, cloth: 1 },
    propScale: 0.04,
    collider: { rx: 0.028, ry: 0.015 },
    spawnRadius: 0.034,
  },
  'weeds-3': {
    sprite: SCENE_PROPS.s1Weed3,
    label: 'Rooftop Weeds — Clean',
    reward: { seeds: 1, cloth: 1 },
    propScale: 0.061,
    collider: { rx: 0.026, ry: 0.015 },
    spawnRadius: 0.034,
  },
};

/** Two heavy wooden crates, always on the roof (one of each crate art) */
export const TERRACE_CRATE_IDS = ['crate-1', 'crate-2'] as const;
/** Up to 3 cardboard cartons; a carton is on the roof exactly when its id has a spawn */
export const TERRACE_CARDBOARD_IDS = ['cardboard-1', 'cardboard-2', 'cardboard-3'] as const;
export const TERRACE_BOX_IDS = [...TERRACE_CRATE_IDS, ...TERRACE_CARDBOARD_IDS] as const;
export const TERRACE_WEED_IDS = ['weeds-1', 'weeds-2', 'weeds-3', 'weeds-4', 'weeds-5', 'weeds-6'] as const;

/** Box ids from before crates & cartons were split → their place in the hand-placed (`spawns: null`) layout */
export const LEGACY_DEFAULT_BOX_IDS: Readonly<Record<string, string>> = {
  'boxes-1': 'cardboard-1',
  'boxes-2': 'crate-1',
  'boxes-3': 'crate-2',
};

export interface TerracePropSpawn {
  x: number;
  y: number;
  variant: TerracePropVariant;
  /** Size multiplier (0.92–1.08 for generated layouts) */
  scale: number;
  flipX: boolean;
}

/** Spawn layout for every box & weed hotspot, keyed by hotspot id (absent carton = not on the roof) */
export type TerraceSpawns = Record<string, TerracePropSpawn>;

export function isBoxVariant(v: TerracePropVariant): v is TerraceBoxVariant {
  return v in TERRACE_BOX_VARIANTS;
}

export function isCrateVariant(v: TerracePropVariant): v is TerraceCrateVariant {
  return v in TERRACE_CRATE_VARIANTS;
}

export function isCardboardVariant(v: TerracePropVariant): v is TerraceCardboardVariant {
  return v in TERRACE_CARDBOARD_VARIANTS;
}

export function isCardboardId(id: string): boolean {
  return (TERRACE_CARDBOARD_IDS as readonly string[]).includes(id);
}

export function isCrateId(id: string): boolean {
  return (TERRACE_CRATE_IDS as readonly string[]).includes(id);
}

export function terraceVariantConfig(v: TerracePropVariant): TerracePropVariantConfig {
  return isBoxVariant(v) ? TERRACE_BOX_VARIANTS[v] : TERRACE_WEED_VARIANTS[v];
}

export interface TerracePoint {
  readonly x: number;
  readonly y: number;
}

/** Exact 13 hand-measured Stage 1 brick-crack & parapet sockets (all clear of Lean-to & Fire Pit footprints) */
export const TERRACE_WEED_SOCKETS: readonly TerracePoint[] = [
  { x: 0.566, y: 0.496 },
  { x: 0.808, y: 0.818 },
  { x: 0.415, y: 0.522 },
  { x: 0.35, y: 0.527 },
  { x: 0.628, y: 0.5 },
  { x: 0.409, y: 0.624 },
  { x: 0.673, y: 0.556 },
  { x: 0.759, y: 0.579 },
  { x: 0.345, y: 0.72 },
  { x: 0.372, y: 0.69 },
  { x: 0.645, y: 0.834 },
  { x: 0.74, y: 0.793 },
  { x: 0.926, y: 0.79 },
] as const;

export interface SpawnZoneRect {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly weight: number;
}

/** Exact 4 hand-measured Stage 1 zones where cardboard cartons and wooden crates may sit */
export const TERRACE_BOX_ZONES: readonly SpawnZoneRect[] = [
  /* 1. Back-center parapet */
  { xMin: 0.399, xMax: 0.571, yMin: 0.496, yMax: 0.546, weight: 2 },
  /* 2. Center courtyard */
  { xMin: 0.454, xMax: 0.631, yMin: 0.567, yMax: 0.676, weight: 3 },
  /* 3. Right courtyard */
  { xMin: 0.655, xMax: 0.763, yMin: 0.618, yMax: 0.711, weight: 3 },
  /* 4. Front-center courtyard */
  { xMin: 0.38, xMax: 0.574, yMin: 0.807, yMax: 0.972, weight: 3 },
] as const;

/** Hand-placed layout (used for saves from before randomized placement), anchored strictly to the Stage 1 sockets & zones */
export const DEFAULT_TERRACE_SPAWNS: TerraceSpawns = {
  'crate-1': { x: 0.708, y: 0.668, variant: 'woodcrate-1', scale: 1.02, flipX: false },
  'crate-2': { x: 0.525, y: 0.905, variant: 'woodcrate-2', scale: 1.02, flipX: false },
  'cardboard-1': { x: 0.485, y: 0.522, variant: 'cardboard-1', scale: 1.02, flipX: true },
  'weeds-1': { ...TERRACE_WEED_SOCKETS[0], variant: 'weeds-1', scale: 1, flipX: false },
  'weeds-2': { ...TERRACE_WEED_SOCKETS[3], variant: 'weeds-2', scale: 0.98, flipX: true },
  'weeds-3': { ...TERRACE_WEED_SOCKETS[5], variant: 'weeds-3', scale: 0.96, flipX: false },
  'weeds-4': { ...TERRACE_WEED_SOCKETS[7], variant: 'weeds-1', scale: 0.98, flipX: true },
  'weeds-5': { ...TERRACE_WEED_SOCKETS[10], variant: 'weeds-2', scale: 1, flipX: false },
  'weeds-6': { ...TERRACE_WEED_SOCKETS[11], variant: 'weeds-3', scale: 1.02, flipX: true },
};

/** Box or weed hotspot for a spawn; the traveler stands on the walkable courtyard side */
export function terraceSpawnHotspot(id: string, spawn: TerracePropSpawn): HotspotConfig {
  const v = terraceVariantConfig(spawn.variant);
  const dScale = depthScale(spawn.y);
  const collider = { rx: v.collider.rx * spawn.scale * dScale, ry: v.collider.ry * spawn.scale * dScale };
  const dx =
    spawn.x > 0.85
      ? -(collider.rx + 0.022)
      : spawn.y < 0.55
        ? (spawn.x < 0.5 ? 0.018 : -0.018)
        : (spawn.x < 0.5 ? 1 : -1) * (collider.rx + 0.018);
  const dy =
    spawn.y < 0.55
      ? Math.max(0.03, 0.54 - spawn.y)
      : spawn.y > 0.78
        ? -Math.max(0.016, spawn.y - 0.855)
        : 0.022;
  return {
    id,
    type: isBoxVariant(spawn.variant) ? 'searchable' : 'weeds',
    position: { x: spawn.x, y: spawn.y },
    propSprite: v.sprite,
    propSpriteAfter: v.spriteAfter,
    propScale: v.propScale * spawn.scale,
    flipX: spawn.flipX,
    label: v.label,
    searchedLabel: v.searchedLabel,
    clearsWhenSearched: false,
    cleanableWhenSearched: isCardboardVariant(spawn.variant),
    reward: { ...v.reward },
    collider,
    standOffset: { dx, dy },
  };
}

const SPAWN_HOTSPOT_IDS: readonly string[] = [...TERRACE_BOX_IDS, ...TERRACE_WEED_IDS];

/** Apply a run's spawn layout to the Terrace config: every box & weed with a spawn, nothing else */
export function withTerraceSpawns(base: ShelterSceneConfig, spawns: TerraceSpawns): ShelterSceneConfig {
  return {
    ...base,
    hotspots: [
      ...base.hotspots.filter((hs) => !SPAWN_HOTSPOT_IDS.includes(hs.id)),
      ...SPAWN_HOTSPOT_IDS.filter((id) => spawns[id]).map((id) => terraceSpawnHotspot(id, spawns[id])),
    ],
  };
}

/* ── Fixed structures & flexible build slots ── */

/*
 * Composed around natural perimeter spots so the courtyard middle stays clear:
 * 3 curated Shelter corners along the parapets, the Central Hearth, the stairwell door,
 * and 4 Stage 2 flexible build slots clear of every Shelter corner.
 */
const FIREPIT_POS = { x: 0.497, y: 0.765 };
const FIREPIT_STAND = { dx: -0.056, dy: 0.014 };
const BARREL_POS = { x: 0.918, y: 0.848 };
const BARREL_STAND = { dx: -0.058, dy: 0.012 };
const PLANTER_POS = { x: 0.308, y: 0.615 };
const PLANTER_STAND = { dx: 0.042, dy: 0.034 };
const GRILL_POS = { x: 0.722, y: 0.595 };
const GRILL_STAND = { dx: -0.024, dy: 0.048 };
const WORKBENCH_POS = { x: 0.142, y: 0.788 };
const WORKBENCH_STAND = { dx: 0.068, dy: 0.014 };
const STAGE4_SHELTER_FRONT_LEFT = {
  position: { x: 0.195, y: 0.675 },
  standOffset: { dx: 0.082, dy: 0.012 },
  restOffset: { dx: 0.088, dy: 0.018 },
} as const;
/** Curated natural corners / walls where the player can place or move the Shelter */
export type ShelterSlotId = 'shelter-back-left' | 'shelter-back-center' | 'shelter-front-left';

export interface ShelterSpotConfig {
  id: ShelterSlotId;
  label: string;
  position: { x: number; y: number };
  standOffset: { dx: number; dy: number };
  restOffset: { dx: number; dy: number };
  defaultFlipX: boolean;
  /** Earliest terrace restoration stage where this spot is offered (Stage 1 & Stage 2 keep primary front-left fixed) */
  minStage?: TerraceStage;
}

export const TERRACE_SHELTER_SPOTS: readonly ShelterSpotConfig[] = [
  {
    id: 'shelter-back-left',
    label: 'Back-Left Parapet Corner',
    position: { x: 0.28, y: 0.565 },
    standOffset: { dx: 0.08, dy: 0.03 },
    restOffset: { dx: 0.088, dy: 0.036 },
    defaultFlipX: false,
    minStage: 3,
  },
  {
    id: 'shelter-back-center',
    label: 'Back-Center Parapet Wall',
    position: { x: 0.455, y: 0.545 },
    standOffset: { dx: 0.015, dy: 0.048 },
    restOffset: { dx: 0.09, dy: 0.038 },
    defaultFlipX: false,
    minStage: 3,
  },
  {
    id: 'shelter-front-left',
    label: 'Left Brick Corner',
    position: { x: 0.211, y: 0.764 },
    standOffset: { dx: 0.082, dy: 0.008 },
    restOffset: { dx: 0.088, dy: 0.014 },
    defaultFlipX: false,
    minStage: 1,
  },
];

export const DEFAULT_SHELTER_SLOT_ID: ShelterSlotId = 'shelter-front-left';

export function isShelterSlotId(v: unknown): v is ShelterSlotId {
  return TERRACE_SHELTER_SPOTS.some((s) => s.id === v);
}

export function shelterSpotConfig(id?: string | null, stage: TerraceStage = 1): ShelterSpotConfig {
  const spot =
    TERRACE_SHELTER_SPOTS.find((s) => s.id === id) ??
    TERRACE_SHELTER_SPOTS.find((s) => s.id === DEFAULT_SHELTER_SLOT_ID) ??
    TERRACE_SHELTER_SPOTS[0];
  if (stage >= 4 && spot.id === 'shelter-front-left') {
    return {
      ...spot,
      position: { ...STAGE4_SHELTER_FRONT_LEFT.position },
      standOffset: { ...STAGE4_SHELTER_FRONT_LEFT.standOffset },
      restOffset: { ...STAGE4_SHELTER_FRONT_LEFT.restOffset },
    };
  }
  return spot;
}

/** Flat ground objects (Ground Tarp, Weeds, Fire Pit T1) sit flush with zero drop shadow */
export function shouldRenderGroundShadow(
  cfg: Pick<HotspotConfig, 'type' | 'station'>,
  stationTier = 0,
): boolean {
  if (cfg.type === 'weeds') return false;
  if (cfg.station === 'shelter' && stationTier <= 1) return false;
  if (cfg.station === 'firepit' && stationTier <= 1) return false;
  return true;
}

const SHED_POS = shelterSpotConfig(DEFAULT_SHELTER_SLOT_ID).position;
const STAIRWELL_POS = { x: 0.86, y: 0.66 };

/*
 * Stand spots are sized for the widest station tier (Hearth Kitchen collider
 * rx 0.05 / ry 0.026) and stay clear of all 3 curated Shelter corners.
 */
export const TERRACE_BUILD_SLOTS = [
  /** Mid-left wooden deck (between Workbench & Fire Pit, clear of Stage 4 Shelter) */
  { id: 'slot-1', position: { x: 0.355, y: 0.805 }, standOffset: { dx: 0.058, dy: 0.012 }, collider: { rx: 0.032, ry: 0.018 } },
  /** Back-right parapet (clear of Back-Center shelter spot & Cooking Grill) */
  { id: 'slot-2', position: { x: 0.59, y: 0.545 }, standOffset: { dx: 0, dy: 0.045 }, collider: { rx: 0.032, ry: 0.018 } },
  /** Right-center deck clear of Fire Pit & Grill */
  { id: 'slot-3', position: { x: 0.645, y: 0.805 }, standOffset: { dx: -0.056, dy: 0.012 }, collider: { rx: 0.032, ry: 0.018 } },
  /** Open deck toward stairwell/barrel (clear of Rainwater Barrel & doorway) */
  { id: 'slot-4', position: { x: 0.775, y: 0.79 }, standOffset: { dx: -0.056, dy: 0.018 }, collider: { rx: 0.032, ry: 0.018 } },
] as const satisfies readonly BuildSlotConfig[];

export const TERRACE_SLOT_IDS = TERRACE_BUILD_SLOTS.map((s) => s.id);

export const ASSIGNABLE_STATION_IDS: readonly AssignableStationId[] = ['planter', 'rain-barrel', 'grill', 'sewing'];

/** Assignable id → the station whose tier it carries */
export const ASSIGNABLE_STATION: Record<AssignableStationId, StationId> = {
  planter: 'planter',
  'rain-barrel': 'barrel',
  grill: 'grill',
  sewing: 'sewing',
};

/** Where each station stood before slots were flexible (used to migrate older rooftops) */
export const LEGACY_DEFAULT_SLOT: Record<AssignableStationId, string> = {
  planter: 'slot-1',
  sewing: 'slot-2',
  grill: 'slot-3',
  'rain-barrel': 'slot-4',
};

/* ── Multi-tier stations ── */

export const TERRACE_STATIONS: StationConfig[] = [
  {
    id: 'shelter',
    hotspotId: 'sleep-shed',
    icon: '🛖',
    baseTier: 0,
    buildStandOffset: { dx: 0.082, dy: 0.008 },
    tiers: [
      {
        tier: 1,
        name: 'Ground Tarp',
        sprite: SCENE_PROPS.terraceTarp,
        propScale: 0.1,
        cost: { cloth: 2, timber: 1 },
        collider: { rx: 0.056, ry: 0.028 },
        standOffset: { dx: -0.015, dy: -0.008 },
        restOffset: { dx: 0.082, dy: 0.014 },
        effect: 'lantern',
        minStage: 1,
      },
      {
        tier: 2,
        name: 'Patched Cloth Lean-to',
        sprite: SCENE_PROPS.terraceLeanto,
        propScale: 0.245,
        cost: { timber: 2, cloth: 2 },
        collider: { rx: 0.062, ry: 0.03 },
        standOffset: { dx: -0.02, dy: -0.01 },
        restOffset: { dx: 0.088, dy: 0.014 },
        sleepSprite: {
          male: SCENE_PROPS.terraceLeantoSleepMale,
          female: SCENE_PROPS.terraceLeantoSleepFemale,
        },
        effect: 'lantern',
        minStage: 1,
      },
      {
        tier: 3,
        name: 'Timber Shelter',
        sprite: SCENE_PROPS.shedUpgraded,
        propScale: 0.255,
        cost: { timber: 3, cloth: 2 },
        collider: { rx: 0.064, ry: 0.03 },
        standOffset: { dx: 0.004, dy: -0.02 },
        restOffset: { dx: 0.088, dy: 0.024 },
        effect: 'lantern',
        glows: [{ x: 0.216, y: 0.585, size: 0.16 }],
        minStage: 2,
      },
      {
        tier: 4,
        name: 'Insulated Hut',
        sprite: SCENE_PROPS.shelterT3,
        propScale: 0.262,
        cost: { timber: 4, scrap: 2, stone: 2 },
        collider: { rx: 0.066, ry: 0.032 },
        standOffset: { dx: 0.012, dy: -0.02 },
        restOffset: { dx: 0.09, dy: 0.026 },
        effect: 'warm',
        /* Warm window on the gable wall + the doorway lantern */
        glows: [
          { x: 0.3, y: 0.59, size: 0.2 },
          { x: 0.595, y: 0.73, size: 0.15 },
        ],
        minStage: 2,
      },
    ],
  },
  {
    id: 'firepit',
    hotspotId: 'firepit',
    icon: '🔥',
    baseTier: 1,
    buildStandOffset: FIREPIT_STAND,
    tiers: [
      { tier: 1, name: 'Twig Fire Pit', sprite: SCENE_PROPS.firepitT1, propScale: 0.05, cost: {}, collider: { rx: 0.036, ry: 0.022 }, standOffset: FIREPIT_STAND, effect: 'logs', minStage: 1 },
      { tier: 2, name: 'Stacked Logs', sprite: SCENE_PROPS.firepitT2, propScale: 0.075, cost: { timber: 2 }, collider: { rx: 0.038, ry: 0.024 }, standOffset: FIREPIT_STAND, effect: 'logs', minStage: 1 },
      { tier: 3, name: 'Stone-Ring Hearth', sprite: SCENE_PROPS.firepit, propScale: 0.072, cost: { timber: 2, scrap: 1, stone: 2 }, collider: { rx: 0.038, ry: 0.024 }, standOffset: FIREPIT_STAND, effect: 'stones', minStage: 2 },
      { tier: 4, name: 'Sheltered Hearth', sprite: SCENE_PROPS.firepit, propScale: 0.076, cost: { timber: 3, scrap: 2, stone: 3 }, collider: { rx: 0.04, ry: 0.025 }, standOffset: FIREPIT_STAND, effect: 'stones', minStage: 2 },
    ],
  },
  /* Stage 2 stairwell corner rainwater barrel (T1 + 1 upgrade in Stage 2; T3 guttered rig at Stage 3+) */
  {
    id: 'barrel',
    hotspotId: 'rain-barrel',
    minStage: 2,
    icon: '💧',
    baseTier: 0,
    buildStandOffset: BARREL_STAND,
    tiers: [
      { tier: 1, name: 'Bucket Catch', sprite: SCENE_PROPS.barrelT1, propScale: 0.111, cost: { timber: 1, cloth: 1 }, collider: { rx: 0.025, ry: 0.017 }, standOffset: BARREL_STAND, effect: 'water', minStage: 2 },
      { tier: 2, name: 'Covered Barrel', sprite: SCENE_PROPS.rainBarrel, propScale: 0.135, cost: { timber: 2, scrap: 2 }, collider: { rx: 0.028, ry: 0.019 }, standOffset: BARREL_STAND, effect: 'water', minStage: 2 },
      { tier: 3, name: 'Guttered Rain Rig', sprite: SCENE_PROPS.barrelT3, propScale: 0.164, cost: { timber: 3, scrap: 2, stone: 2 }, collider: { rx: 0.036, ry: 0.022 }, standOffset: BARREL_STAND, effect: 'water', minStage: 3 },
    ],
  },
  /* Stage 3 dedicated spots: Herb Plantation along the back-left parapet & Cooking Grill beside the stairwell */
  {
    id: 'planter',
    hotspotId: 'herb-planter',
    minStage: 3,
    icon: '🌱',
    baseTier: 0,
    buildStandOffset: PLANTER_STAND,
    tiers: [
      { tier: 1, name: 'Seedling Crate', sprite: SCENE_PROPS.planterT1, propScale: 0.092, cost: { timber: 1, seeds: 1 }, collider: { rx: 0.03, ry: 0.018 }, standOffset: PLANTER_STAND, effect: 'leaves', minStage: 3 },
      { tier: 2, name: 'Herb Planter', sprite: SCENE_PROPS.planter, propScale: 0.128, cost: { timber: 2, seeds: 2 }, collider: { rx: 0.034, ry: 0.02 }, standOffset: PLANTER_STAND, effect: 'leaves', minStage: 3 },
      { tier: 3, name: 'Trellis Garden', sprite: SCENE_PROPS.planterT3, propScale: 0.152, cost: { timber: 3, scrap: 2, seeds: 2 }, collider: { rx: 0.038, ry: 0.022 }, standOffset: PLANTER_STAND, effect: 'leaves', minStage: 3 },
    ],
  },
  {
    id: 'grill',
    hotspotId: 'cooking-grill',
    minStage: 3,
    icon: '🍳',
    baseTier: 0,
    buildStandOffset: GRILL_STAND,
    tiers: [
      { tier: 1, name: 'Grill Rack', sprite: SCENE_PROPS.grillT1, propScale: 0.088, cost: { scrap: 1, stone: 1 }, collider: { rx: 0.03, ry: 0.016 }, standOffset: GRILL_STAND, effect: 'stones', minStage: 3 },
      { tier: 2, name: 'Camp Grill', sprite: SCENE_PROPS.grillT2, propScale: 0.126, cost: { scrap: 2, stone: 2 }, collider: { rx: 0.036, ry: 0.02 }, standOffset: GRILL_STAND, effect: 'stones', minStage: 3 },
      { tier: 3, name: 'Grill Counter', sprite: SCENE_PROPS.grillT3, propScale: 0.146, cost: { timber: 2, stone: 2, scrap: 1 }, collider: { rx: 0.042, ry: 0.024 }, standOffset: GRILL_STAND, effect: 'logs', minStage: 3 },
      { tier: 4, name: 'Hearth Kitchen', sprite: SCENE_PROPS.grillT4, propScale: 0.172, cost: { timber: 4, scrap: 2, stone: 2 }, collider: { rx: 0.046, ry: 0.025 }, standOffset: GRILL_STAND, effect: 'warm', minStage: 4 },
    ],
  },
  /* Stage 4 front-left Crafting Workbench (unlocks Axe crafting) */
  {
    id: 'workbench',
    hotspotId: 'workbench',
    minStage: 4,
    icon: '🔨',
    baseTier: 0,
    buildStandOffset: WORKBENCH_STAND,
    tiers: [
      { tier: 1, name: 'Single-Crate Scrap Spot', sprite: SCENE_PROPS.workbenchT1, propScale: 0.088, cost: { timber: 2, scrap: 1 }, collider: { rx: 0.036, ry: 0.02 }, standOffset: WORKBENCH_STAND, effect: 'logs', minStage: 4 },
      { tier: 2, name: 'Two-Crate Plank Bench', sprite: SCENE_PROPS.workbenchT2, propScale: 0.098, cost: { timber: 3, scrap: 1 }, collider: { rx: 0.044, ry: 0.022 }, standOffset: WORKBENCH_STAND, effect: 'logs', minStage: 4 },
      { tier: 3, name: 'Salvaged Tool Table', sprite: SCENE_PROPS.workbenchT3, propScale: 0.128, cost: { timber: 4, scrap: 2, stone: 1 }, collider: { rx: 0.046, ry: 0.024 }, standOffset: WORKBENCH_STAND, effect: 'stones', minStage: 4 },
      { tier: 4, name: "Tinker's Workbench", sprite: SCENE_PROPS.workbenchT4, propScale: 0.155, cost: { timber: 5, scrap: 3, cloth: 2 }, collider: { rx: 0.05, ry: 0.026 }, standOffset: WORKBENCH_STAND, effect: 'warm', minStage: 4 },
    ],
  },
  /* Later-stage slot station (deferred to Stage 4+) */
  {
    id: 'sewing',
    assignableId: 'sewing',
    minStage: 4,
    icon: '🧵',
    baseTier: 0,
    tiers: [
      { tier: 1, name: 'Needle & Thread', sprite: SCENE_PROPS.sewT1, propScale: 0.045, cost: { cloth: 1 }, collider: { rx: 0.022, ry: 0.012 }, effect: 'fabric' },
      { tier: 2, name: 'Patch Scraps', sprite: SCENE_PROPS.sewT2, propScale: 0.045, cost: { cloth: 2 }, collider: { rx: 0.026, ry: 0.012 }, effect: 'fabric' },
      { tier: 3, name: 'Knitting Basket', sprite: SCENE_PROPS.sewT3, propScale: 0.1, cost: { timber: 2, cloth: 2 }, collider: { rx: 0.028, ry: 0.016 }, effect: 'fabric' },
      { tier: 4, name: 'Mending Bench', sprite: SCENE_PROPS.sewT4, propScale: 0.125, cost: { timber: 3, cloth: 2, scrap: 1 }, collider: { rx: 0.036, ry: 0.02 }, effect: 'fabric' },
      { tier: 5, name: 'Sewing Table', sprite: SCENE_PROPS.sewT5, propScale: 0.145, cost: { timber: 4, cloth: 3, scrap: 2 }, collider: { rx: 0.046, ry: 0.024 }, effect: 'fabric' },
    ],
  },
];

export const terraceScene: ShelterSceneConfig = {
  backdrop: TERRACE_STAGE_BACKDROPS[1],

  walkableArea: { xMin: 0.12, xMax: 0.9, yMin: 0.53, yMax: 0.88 },
  obstacles: [
    /* Diagonal left parapet wall */
    { shape: 'ellipse', x: 0, y: 0.5, rx: 0.2, ry: 0.2 },
    /* Brick stairwell/lift bulkhead (right) */
    { shape: 'rect', xMin: 0.79, xMax: 1, yMin: 0.3, yMax: 0.7 },
  ],

  /* Pause at the stairwell threshold, then stroll into the open courtyard clear of every build zone */
  entryPoint: { x: 0.84, y: 0.69 },
  idlePoint: { x: 0.585, y: 0.745 },

  /* Station hotspots start from their base tier; the scene swaps art, collider & stand spot per tier */
  hotspots: [
    {
      id: 'firepit',
      type: 'firepit',
      station: 'firepit',
      position: FIREPIT_POS,
      propSprite: SCENE_PROPS.firepitT1,
      propScale: 0.05,
      label: 'Fire pit',
      collider: { rx: 0.036, ry: 0.022 },
      standOffset: FIREPIT_STAND,
    },
    {
      id: 'sleep-shed',
      type: 'sleep',
      station: 'shelter',
      position: SHED_POS,
      propSprite: '',
      label: 'Rest & read',
      standOffset: { dx: 0.082, dy: 0.008 },
      restOffset: { dx: 0.088, dy: 0.014 },
    },
    {
      id: 'rain-barrel',
      type: 'barrel',
      station: 'barrel',
      position: BARREL_POS,
      propSprite: '',
      label: 'Build Bucket Catch',
      standOffset: BARREL_STAND,
    },
    {
      id: 'herb-planter',
      type: 'planter',
      station: 'planter',
      position: PLANTER_POS,
      propSprite: '',
      label: 'Build Seedling Crate',
      standOffset: PLANTER_STAND,
    },
    {
      id: 'cooking-grill',
      type: 'grill',
      station: 'grill',
      position: GRILL_POS,
      propSprite: '',
      label: 'Build Grill Rack',
      standOffset: GRILL_STAND,
    },
    {
      id: 'workbench',
      type: 'workbench',
      station: 'workbench',
      position: WORKBENCH_POS,
      propSprite: '',
      label: 'Craft Single-Crate Scrap Spot',
      standOffset: WORKBENCH_STAND,
    },
    /* ── 3 curated Shelter placement corners (shown while unbuilt or moving the shelter) ── */
    ...TERRACE_SHELTER_SPOTS.map(
      (spot): HotspotConfig => ({
        id: spot.id,
        type: 'shelter-spot',
        position: spot.position,
        propSprite: '',
        label: `Build Ground Tarp — ${spot.label}`,
        standOffset: spot.standOffset,
      }),
    ),
    /* ── 4 flexible build slots: an empty "Build here" blueprint until the player places a station ── */
    ...TERRACE_BUILD_SLOTS.map(
      (slot): HotspotConfig => ({
        id: slot.id,
        type: 'slot',
        position: slot.position,
        propSprite: '',
        label: 'Build here',
        standOffset: slot.standOffset,
      }),
    ),

    /* ── 3 searchable boxes + 6 weed patches (positions randomized per run) ── */
    ...TERRACE_BOX_IDS.filter((id) => DEFAULT_TERRACE_SPAWNS[id]).map((id) => terraceSpawnHotspot(id, DEFAULT_TERRACE_SPAWNS[id])),
    ...TERRACE_WEED_IDS.map((id) => terraceSpawnHotspot(id, DEFAULT_TERRACE_SPAWNS[id])),

    /* ── Ajar rooftop stairwell/lift door: opens the elevator floor panel ── */
    {
      id: 'stairwell-door',
      type: 'door',
      position: STAIRWELL_POS,
      propSprite: '',
      label: 'Elevator / Downstairs',
      standOffset: { dx: -0.01, dy: 0.09 },
      hitRect: { dx: -0.065, dy: -0.32, w: 0.125, h: 0.4 },
    },
  ],

  stations: TERRACE_STATIONS,
  buildSlots: [...TERRACE_BUILD_SLOTS],

  safeArea: { ...TERRACE_SAFE_AREA },
};

/* ── Spawn rules for randomized box & weed placement ── */

export interface SpawnCircle {
  x: number;
  y: number;
  /** Radius in stage-height units */
  r: number;
}

function standSpot(pos: { x: number; y: number }, stand: { dx: number; dy: number }, r: number): SpawnCircle {
  return { x: pos.x + stand.dx, y: pos.y + stand.dy, r };
}

export const TERRACE_SPAWN_RULES = {
  /** Stage art aspect (1376×768) — x distances are scaled by this */
  aspect: 1376 / 768,
  /** Fixed Stage 1 structures, stand spots, stairwell threshold, and idle point kept clear of boxes/crates */
  keepClear: [
    { x: FIREPIT_POS.x, y: FIREPIT_POS.y, r: 0.068 },
    standSpot(FIREPIT_POS, FIREPIT_STAND, 0.032),
    { x: SHED_POS.x, y: SHED_POS.y - 0.01, r: 0.072 },
    standSpot(SHED_POS, shelterSpotConfig(DEFAULT_SHELTER_SLOT_ID).restOffset, 0.03),
    { x: 0.84, y: 0.69, r: 0.058 },
    { x: 0.78, y: 0.7, r: 0.048 },
    { x: 0.585, y: 0.745, r: 0.048 },
    { x: 0.85, y: 0.75, r: 0.046 },
  ] as SpawnCircle[],
  /** Breathing room between neighbouring props (stage-height units) */
  gap: 0.015,
} as const;

/** Stage 2+ open-courtyard spawn bounds & keep-clear zones (excludes Shelter, Fire Pit, Water Barrel, Stairwell) */
export const TERRACE_STAGE2_SPAWN_RULES = {
  aspect: 1376 / 768,
  bounds: { xMin: 0.17, xMax: 0.89, yMin: 0.535, yMax: 0.875 },
  noSpawn: [
    { xMin: 0, xMax: 0.28, yMin: 0.83, yMax: 1 },
    { xMin: 0.79, xMax: 1, yMin: 0.3, yMax: 0.7 },
  ],
  keepClear: [
    { x: FIREPIT_POS.x, y: FIREPIT_POS.y, r: 0.076 },
    standSpot(FIREPIT_POS, FIREPIT_STAND, 0.036),
    { x: SHED_POS.x, y: SHED_POS.y - 0.01, r: 0.09 },
    standSpot(SHED_POS, { dx: 0.09, dy: 0.026 }, 0.038),
    { x: BARREL_POS.x, y: BARREL_POS.y, r: 0.078 },
    standSpot(BARREL_POS, BARREL_STAND, 0.036),
    { x: 0.84, y: 0.69, r: 0.066 },
    { x: 0.78, y: 0.7, r: 0.05 },
    { x: 0.585, y: 0.745, r: 0.052 },
  ] as SpawnCircle[],
  /** Anti-clumping minimum center separation in stage-height units across open Stage 2 courtyard */
  minDist: 0.095,
} as const;

/** Stage 3+ open-courtyard spawn bounds & keep-clear zones (adds Herb Plantation & Cooking Grill) */
export const TERRACE_STAGE3_SPAWN_RULES = {
  ...TERRACE_STAGE2_SPAWN_RULES,
  keepClear: [
    ...TERRACE_STAGE2_SPAWN_RULES.keepClear,
    { x: PLANTER_POS.x, y: PLANTER_POS.y, r: 0.072 },
    standSpot(PLANTER_POS, PLANTER_STAND, 0.034),
    { x: GRILL_POS.x, y: GRILL_POS.y, r: 0.074 },
    standSpot(GRILL_POS, GRILL_STAND, 0.034),
  ] as SpawnCircle[],
} as const;

/** Stage 4+ open-courtyard spawn bounds & keep-clear zones (shifted left Shelter + Crafting Workbench) */
export const TERRACE_STAGE4_SPAWN_RULES = {
  ...TERRACE_STAGE3_SPAWN_RULES,
  keepClear: [
    { x: FIREPIT_POS.x, y: FIREPIT_POS.y, r: 0.076 },
    standSpot(FIREPIT_POS, FIREPIT_STAND, 0.036),
    { x: STAGE4_SHELTER_FRONT_LEFT.position.x, y: STAGE4_SHELTER_FRONT_LEFT.position.y - 0.01, r: 0.092 },
    standSpot(STAGE4_SHELTER_FRONT_LEFT.position, STAGE4_SHELTER_FRONT_LEFT.restOffset, 0.038),
    { x: BARREL_POS.x, y: BARREL_POS.y, r: 0.078 },
    standSpot(BARREL_POS, BARREL_STAND, 0.036),
    { x: PLANTER_POS.x, y: PLANTER_POS.y, r: 0.072 },
    standSpot(PLANTER_POS, PLANTER_STAND, 0.034),
    { x: GRILL_POS.x, y: GRILL_POS.y, r: 0.074 },
    standSpot(GRILL_POS, GRILL_STAND, 0.034),
    { x: WORKBENCH_POS.x, y: WORKBENCH_POS.y, r: 0.076 },
    standSpot(WORKBENCH_POS, WORKBENCH_STAND, 0.036),
    { x: 0.84, y: 0.69, r: 0.066 },
    { x: 0.78, y: 0.7, r: 0.05 },
    { x: 0.585, y: 0.745, r: 0.052 },
  ] as SpawnCircle[],
} as const;
