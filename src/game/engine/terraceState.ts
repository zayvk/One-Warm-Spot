/* ───── Terrace In-Scene State (localStorage `ows_terrace_state`) ───── */

import {
  DEFAULT_SHELTER_SLOT_ID,
  DEFAULT_TERRACE_SPAWNS,
  LEGACY_DEFAULT_BOX_IDS,
  TERRACE_BOX_IDS,
  TERRACE_CARDBOARD_IDS,
  TERRACE_CARDBOARD_VARIANTS,
  TERRACE_CRATE_IDS,
  TERRACE_CRATE_VARIANTS,
  TERRACE_STATIONS,
  TERRACE_WEED_IDS,
  TERRACE_WEED_VARIANTS,
  isCardboardId,
  isCrateId,
  isShelterSlotId,
  type ShelterSlotId,
  type TerracePropSpawn,
  type TerracePropVariant,
  type TerraceSpawns,
} from '../data/scenes/terrace.ts';
import type { StationId } from '../data/scenes/types.ts';
import { BUILDING_FLOORS, type FloorResetRule } from '../data/floors.ts';
import type { TerraceStage } from '../data/media.ts';
import type { Weather } from '../types/game.ts';
import { PERK_IDS } from '../data/recipes.ts';
import {
  generateTerraceSpawns,
  regrowTerraceSpawns,
  repairTerraceSpawns,
  type RegrowOutcome,
  type Rng,
} from './terraceSpawns.ts';
import { stationMaxTier, type StationTiers } from './stations.ts';
import { parseRoomLayout, type GeneratedRoomLayout } from '../data/rooms.ts';
import {
  emptySlotAssignments,
  parseSlotAssignments,
  reconcileSlotAssignments,
  type SlotAssignments,
} from './buildSlots.ts';

export const TERRACE_STATE_KEY = 'ows_terrace_state';

export interface TerraceState {
  terraceStage: TerraceStage;
  fireLit: boolean;
  searchedBoxes: string[];
  clearedWeeds: string[];
  /** Shelter 1–3: cloth lean-to → timber shelter → insulated hut */
  shelterTier: number;
  /** Fire pit 1–3: twigs → stacked logs → stone-ring hearth */
  firepitTier: number;
  /** Farm 0–3 (0 = not built) */
  planterTier: number;
  /** Rainwater barrel 0–3 */
  barrelTier: number;
  /** Cooking grill 0–4 */
  grillTier: number;
  /** Sewing / knitting kit 0–5 */
  sewingTier: number;
  /** Crafting Workbench 0–4 */
  workbenchTier: number;
  /** Whether the one-time Axe has been crafted at the Workbench */
  hasAxe: boolean;
  /** Harvestable today (refreshes each morning) */
  planterReady: boolean;
  /** Rainwater to collect today (refreshes each morning) */
  barrelReady: boolean;
  /** Mending perks crafted at the sewing kit */
  craftedPerks: string[];
  /** Which station stands in each flexible build slot (`null` = empty) */
  slotAssignments: SlotAssignments;
  /** Which curated rooftop corner hosts the Shelter (default `shelter-back-left`) */
  shelterSlotId: ShelterSlotId;
  /** Whether the Shelter sprite is flipped horizontally (`false` = default orientation) */
  shelterFlipX: boolean;
  /** This run's box & weed layout; `null` = hand-placed defaults (older saves) */
  spawns: TerraceSpawns | null;
  /** Downstairs scavenging spots completed/repaired right now (e.g. `f3-fusebox`) */
  repairedSpots: string[];
  /** Boarded apartment doorways already cleared with the crafted Axe (`f2-boarded`, `f4-boarded`, `f4-boarded-studio`) */
  unboardedDoors: string[];
  /** All-time downstairs scavenging spots completed at least once (kept across Wind/Rain/daily resets) */
  completedEverSpots: string[];
  /** Downstairs scavenging spots lost today and locked until tomorrow */
  failedTodaySpots: string[];
  /** Room props already searched in this run (keyed as `${doorId}:${propId}`) */
  searchedRoomProps: string[];
  /** Room props lost today in Challenge mode (keyed as `${doorId}:${propId}`, clears overnight) */
  failedRoomPropsToday: string[];
  /** Room interiors behind opened doors (door id → layout); dropped when the door re-locks */
  roomLayouts: Record<string, GeneratedRoomLayout>;
}

export const STATION_TIER_KEY: Record<StationId, keyof TerraceState> = {
  shelter: 'shelterTier',
  firepit: 'firepitTier',
  planter: 'planterTier',
  barrel: 'barrelTier',
  grill: 'grillTier',
  sewing: 'sewingTier',
  workbench: 'workbenchTier',
};

/** Pre-station saves recorded one-off builds; they map onto Tier 2 of each station */
const LEGACY_BUILDS: Record<string, StationId> = {
  'shed-upgrade': 'shelter',
  'timber-shelter': 'shelter',
  'herb-planter': 'planter',
  'rain-barrel': 'barrel',
};

const SPAWN_IDS: readonly string[] = [...TERRACE_BOX_IDS, ...TERRACE_WEED_IDS];

export function stationTiersOf(s: TerraceState): StationTiers {
  return {
    shelter: s.shelterTier,
    firepit: s.firepitTier,
    planter: s.planterTier,
    barrel: s.barrelTier,
    grill: s.grillTier,
    sewing: s.sewingTier,
    workbench: s.workbenchTier,
  };
}

export function emptyTerraceState(spawns: TerraceSpawns | null = null): TerraceState {
  return {
    terraceStage: 1,
    fireLit: false,
    searchedBoxes: [],
    clearedWeeds: [],
    shelterTier: 0,
    firepitTier: 1,
    planterTier: 0,
    barrelTier: 0,
    grillTier: 0,
    sewingTier: 0,
    workbenchTier: 0,
    hasAxe: false,
    planterReady: false,
    barrelReady: false,
    craftedPerks: [],
    slotAssignments: emptySlotAssignments(),
    shelterSlotId: DEFAULT_SHELTER_SLOT_ID,
    shelterFlipX: false,
    spawns,
    repairedSpots: [],
    unboardedDoors: [],
    completedEverSpots: [],
    failedTodaySpots: [],
    searchedRoomProps: [],
    failedRoomPropsToday: [],
    roomLayouts: {},
  };
}

/** A brand-new rooftop for a fresh run, with its own random layout */
export function freshTerraceState(seed?: number): TerraceState {
  return emptyTerraceState(generateTerraceSpawns(seed));
}

function isUnitNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

function isStringList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function parseSpawn(v: unknown, id: string): TerracePropSpawn | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  const variants = isCrateId(id) ? TERRACE_CRATE_VARIANTS : isCardboardId(id) ? TERRACE_CARDBOARD_VARIANTS : TERRACE_WEED_VARIANTS;
  if (!isUnitNumber(s.x) || !isUnitNumber(s.y)) return null;
  if (typeof s.variant !== 'string' || !(s.variant in variants)) return null;
  if (typeof s.scale !== 'number' || !Number.isFinite(s.scale) || s.scale < 0.8 || s.scale > 1.2) return null;
  return {
    x: s.x,
    y: s.y,
    variant: s.variant as TerracePropVariant,
    scale: s.scale,
    flipX: Boolean(s.flipX),
  };
}

const LEGACY_BOX_ID_LIST = Object.keys(LEGACY_DEFAULT_BOX_IDS);

/**
 * Layouts saved before crates & cartons were split used `boxes-1..3` with any box art:
 * crate art becomes `crate-1/2`, the parcel becomes a carton. Returns the converted raw
 * layout plus how the old ids map, so searched boxes follow their prop.
 */
function migrateLegacyBoxes(raw: Record<string, unknown>): { raw: Record<string, unknown>; idMap: Record<string, string> } {
  if (!LEGACY_BOX_ID_LIST.some((id) => id in raw) || TERRACE_CRATE_IDS.some((id) => id in raw)) {
    return { raw, idMap: {} };
  }
  const out: Record<string, unknown> = { ...raw };
  const idMap: Record<string, string> = {};
  const crates = [...TERRACE_CRATE_IDS];
  const cartons = [...TERRACE_CARDBOARD_IDS];
  for (const legacyId of LEGACY_BOX_ID_LIST) {
    const spawn = raw[legacyId];
    delete out[legacyId];
    const variant = spawn && typeof spawn === 'object' ? (spawn as Record<string, unknown>).variant : undefined;
    const target = typeof variant === 'string' && variant in TERRACE_CRATE_VARIANTS ? crates.shift() : cartons.shift();
    if (!target) continue;
    out[target] = spawn;
    idMap[legacyId] = target;
  }
  return { raw: out, idMap };
}

/** Both crates (unless broken down with Axe) and all 6 weeds must be present and well-formed (cartons only while on the roof), otherwise the default layout */
function parseSpawns(raw: Record<string, unknown>, allowBrokenCrates = false): TerraceSpawns | null {
  const spawns: TerraceSpawns = {};
  for (const id of SPAWN_IDS) {
    if (raw[id] === undefined && (isCardboardId(id) || (allowBrokenCrates && isCrateId(id)))) continue;
    const spawn = parseSpawn(raw[id], id);
    if (!spawn) return null;
    spawns[id] = spawn;
  }
  return spawns;
}

/**
 * Saved room interiors. `strict` (backups) rejects a damaged map or entry; lenient
 * loading drops bad entries. Either way only doors that are still open keep their room.
 */
function parseRoomLayouts(
  raw: unknown,
  openDoors: readonly string[],
  strict: boolean,
): Record<string, GeneratedRoomLayout> | null {
  const out: Record<string, GeneratedRoomLayout> = {};
  if (raw === undefined || raw === null) return out;
  if (typeof raw !== 'object' || Array.isArray(raw)) return strict ? null : out;
  for (const [doorId, value] of Object.entries(raw as Record<string, unknown>)) {
    const layout = parseRoomLayout(value, doorId);
    if (!layout) {
      if (strict) return null;
      continue;
    }
    if (openDoors.includes(doorId)) out[doorId] = layout;
  }
  return out;
}

const isTerraceStage = (v: unknown): v is TerraceStage =>
  v === 1 || v === 2 || v === 3 || v === 4 || v === 5;

/**
 * Shared normalizer. `strict` (backups) rejects any damaged field with `null`;
 * lenient mode (localStorage) falls back to safe defaults instead.
 */
function normalizeTerraceState(obj: Record<string, unknown>, strict: boolean): TerraceState | null {
  if (strict) {
    if (obj.terraceStage !== undefined && !isTerraceStage(obj.terraceStage)) return null;
    if (obj.shelterSlotId !== undefined && !isShelterSlotId(obj.shelterSlotId)) return null;
    if (obj.shelterFlipX !== undefined && typeof obj.shelterFlipX !== 'boolean') return null;
    if (typeof obj.fireLit !== 'boolean') return null;
    if (!isStringList(obj.searchedBoxes) || !isStringList(obj.clearedWeeds)) return null;
    if (obj.builtProps !== undefined && !isStringList(obj.builtProps)) return null;
    if (obj.craftedPerks !== undefined && !isStringList(obj.craftedPerks)) return null;
    if (obj.repairedSpots !== undefined && !isStringList(obj.repairedSpots)) return null;
    if (obj.unboardedDoors !== undefined && !isStringList(obj.unboardedDoors)) return null;
    if (obj.completedEverSpots !== undefined && !isStringList(obj.completedEverSpots)) return null;
    if (obj.failedTodaySpots !== undefined && !isStringList(obj.failedTodaySpots)) return null;
    if (obj.searchedRoomProps !== undefined && !isStringList(obj.searchedRoomProps)) return null;
    if (obj.failedRoomPropsToday !== undefined && !isStringList(obj.failedRoomPropsToday)) return null;
    for (const key of ['hasAxe', 'planterReady', 'barrelReady']) {
      if (obj[key] !== undefined && typeof obj[key] !== 'boolean') return null;
    }
  }

  const state = emptyTerraceState(null);
  if (isTerraceStage(obj.terraceStage)) state.terraceStage = obj.terraceStage;
  if (isShelterSlotId(obj.shelterSlotId)) state.shelterSlotId = obj.shelterSlotId;
  if (typeof obj.shelterFlipX === 'boolean') state.shelterFlipX = obj.shelterFlipX;
  state.hasAxe = Boolean(obj.hasAxe);
  state.fireLit = Boolean(obj.fireLit);
  const rawSearched = Array.isArray(obj.searchedBoxes)
    ? stringList(obj.searchedBoxes)
    : obj.boxesSearched
      ? ['boxes-1']
      : [];
  state.clearedWeeds = stringList(obj.clearedWeeds);

  /* Legacy one-off builds upgrade into their current station tier (Timber Shelter is now Tier 3) */
  const legacy: Partial<Record<StationId, number>> = {};
  for (const id of stringList(obj.builtProps)) {
    const station = LEGACY_BUILDS[id];
    if (station) legacy[station] = station === 'shelter' ? 3 : 2;
  }

  for (const station of TERRACE_STATIONS) {
    const key = STATION_TIER_KEY[station.id];
    const raw = obj[key];
    let tier = legacy[station.id] ?? station.baseTier;
    if (raw !== undefined) {
      const valid = typeof raw === 'number' && Number.isInteger(raw) && raw >= station.baseTier && raw <= stationMaxTier(station);
      if (!valid && strict) return null;
      if (valid) tier = Math.max(tier, raw);
    }
    (state[key] as number) = tier;
  }

  /* A freshly built (or migrated) station starts ready */
  state.planterReady = state.planterTier >= 1 && (typeof obj.planterReady === 'boolean' ? obj.planterReady : true);
  state.barrelReady = state.barrelTier >= 1 && (typeof obj.barrelReady === 'boolean' ? obj.barrelReady : true);
  state.craftedPerks = [...new Set(stringList(obj.craftedPerks).filter((id) => PERK_IDS.has(id)))];
  /* Saves from before the downstairs puzzles have none; migrate completedEverSpots from current repairedSpots */
  state.repairedSpots = [...new Set(stringList(obj.repairedSpots))];
  state.unboardedDoors = [...new Set(stringList(obj.unboardedDoors))];
  state.completedEverSpots = [...new Set([...stringList(obj.completedEverSpots), ...state.repairedSpots])];
  state.failedTodaySpots = [...new Set(stringList(obj.failedTodaySpots))];
  const openDoorSet = new Set(state.repairedSpots);
  state.searchedRoomProps = [...new Set(stringList(obj.searchedRoomProps))].filter((k) => {
    const sep = k.indexOf(':');
    return sep > 0 && openDoorSet.has(k.slice(0, sep));
  });
  state.failedRoomPropsToday = [...new Set(stringList(obj.failedRoomPropsToday))].filter((k) => {
    const sep = k.indexOf(':');
    return sep > 0 && openDoorSet.has(k.slice(0, sep));
  });
  const layouts = parseRoomLayouts(obj.roomLayouts, state.repairedSpots, strict);
  if (!layouts) return null;
  state.roomLayouts = layouts;

  /* Older rooftops have no slot data: built stations go back to their old spots */
  const slots = parseSlotAssignments(obj.slotAssignments, strict);
  if (!slots) return null;
  state.slotAssignments = reconcileSlotAssignments(slots, stationTiersOf(state));

  /* Older box ids follow their prop: by art in saved layouts, by spot in the hand-placed one */
  let idMap: Record<string, string> = LEGACY_DEFAULT_BOX_IDS;
  let migratedLegacyLayout = false;
  if (obj.spawns === undefined || obj.spawns === null) {
    state.spawns = null;
  } else {
    if (typeof obj.spawns !== 'object' || Array.isArray(obj.spawns)) {
      if (strict) return null;
    } else {
      const migrated = migrateLegacyBoxes(obj.spawns as Record<string, unknown>);
      idMap = migrated.idMap;
      migratedLegacyLayout = Object.keys(migrated.idMap).length > 0;
      state.spawns = parseSpawns(migrated.raw, state.hasAxe);
    }
    if (!state.spawns && strict) return null;
    /* Stage-appropriate validation & repair (respecting all currently built station footprints & hit-boxes) */
    if (state.spawns) state.spawns = repairTerraceSpawns(state.spawns, Math.random, state.terraceStage, state);
  }
  if (!state.spawns) idMap = LEGACY_DEFAULT_BOX_IDS;

  /*
   * Wooden crates stay on the roof (`searchedBoxes`) unless broken down with the Axe;
   * modern cardboard boxes stay visible in `searchedBoxes` until Cleaned (when their
   * spawn is removed). Only legacy pre-split `boxes-*` parcels clear automatically.
   */
  const fromLegacyBoxes =
    migratedLegacyLayout ||
    Boolean(obj.boxesSearched) ||
    rawSearched.some((id) => id in LEGACY_DEFAULT_BOX_IDS);
  const searched = [...new Set(rawSearched.map((id) => idMap[id] ?? id))];
  if (fromLegacyBoxes) {
    const searchedCartons = searched.filter((id) => isCardboardId(id));
    if (searchedCartons.length > 0) {
      const spawns = state.spawns ?? structuredClone(DEFAULT_TERRACE_SPAWNS);
      for (const id of searchedCartons) delete spawns[id];
      state.spawns = spawns;
    }
    state.searchedBoxes = searched.filter((id) => isCrateId(id));
  } else {
    const activeSpawns = state.spawns ?? DEFAULT_TERRACE_SPAWNS;
    state.searchedBoxes = searched.filter(
      (id) => (isCrateId(id) && (!state.hasAxe || Boolean(activeSpawns[id]))) || (isCardboardId(id) && Boolean(activeSpawns[id])),
    );
  }
  return state;
}

/**
 * Tolerant parser. No/unreadable data means a fresh run (new random layout);
 * older saves keep the default layout, and legacy builds migrate to station tiers.
 */
export function parseTerraceState(raw: string | null): TerraceState {
  if (!raw) return freshTerraceState();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return freshTerraceState();
    return normalizeTerraceState(parsed as Record<string, unknown>, false) ?? freshTerraceState();
  } catch {
    return freshTerraceState();
  }
}

/**
 * Strict check for rooftop state carried inside a backup file.
 * Returns the normalized state, or `null` if any field is damaged.
 */
export function validateTerraceState(v: unknown): TerraceState | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return normalizeTerraceState(v as Record<string, unknown>, true);
}

/** Load (and persist, so a freshly generated layout survives refresh / Continue) */
export function loadTerraceState(): TerraceState {
  try {
    const raw = localStorage.getItem(TERRACE_STATE_KEY);
    const state = parseTerraceState(raw);
    if (JSON.stringify(state) !== raw) saveTerraceState(state);
    return state;
  } catch {
    return freshTerraceState();
  }
}

/** The stored rooftop as-is (no fresh layout generated), or `null` if none */
export function readStoredTerraceState(): TerraceState | null {
  try {
    const raw = localStorage.getItem(TERRACE_STATE_KEY);
    return raw ? parseTerraceState(raw) : null;
  } catch {
    return null;
  }
}

export function saveTerraceState(s: TerraceState): void {
  try {
    localStorage.setItem(TERRACE_STATE_KEY, JSON.stringify(s));
  } catch { /* ignore storage restrictions */ }
}

export function isSpotRepaired(state: Pick<TerraceState, 'repairedSpots'> | null, spotId: string): boolean {
  return Boolean(state?.repairedSpots.includes(spotId));
}

export function isSpotCompletedEver(state: Pick<TerraceState, 'completedEverSpots'> | null, spotId: string): boolean {
  return Boolean(state?.completedEverSpots.includes(spotId));
}

/** Records a downstairs spot as fixed today and completed at least once all-time */
export function withSpotRepaired(state: TerraceState, spotId: string): TerraceState {
  const repaired = isSpotRepaired(state, spotId);
  const completedEver = isSpotCompletedEver(state, spotId);
  if (repaired && completedEver) return state;
  return {
    ...state,
    repairedSpots: repaired ? state.repairedSpots : [...state.repairedSpots, spotId],
    completedEverSpots: completedEver ? state.completedEverSpots : [...state.completedEverSpots, spotId],
  };
}

/** Marks a downstairs spot fixed in the stored rooftop state and persists it */
export function markStoredSpotRepaired(spotId: string): TerraceState {
  const state = withSpotRepaired(loadTerraceState(), spotId);
  saveTerraceState(state);
  return state;
}

export function isSpotFailedToday(state: Pick<TerraceState, 'failedTodaySpots'> | null, spotId: string): boolean {
  return Boolean(state?.failedTodaySpots.includes(spotId));
}

/** Records a downstairs spot lost today (immutable; locked until tomorrow) */
export function withSpotFailedToday(state: TerraceState, spotId: string): TerraceState {
  return isSpotFailedToday(state, spotId) ? state : { ...state, failedTodaySpots: [...state.failedTodaySpots, spotId] };
}

/** Marks a downstairs spot lost today in the stored rooftop state and persists it */
export function markStoredSpotFailedToday(spotId: string): TerraceState {
  const state = withSpotFailedToday(loadTerraceState(), spotId);
  saveTerraceState(state);
  return state;
}

export function isDoorUnboarded(state: Pick<TerraceState, 'unboardedDoors'> | null, doorId: string): boolean {
  return Boolean(state?.unboardedDoors.includes(doorId));
}

/** Records a boarded apartment door as cleared with the Axe (immutable; stays unboarded) */
export function withDoorUnboarded(state: TerraceState, doorId: string): TerraceState {
  return isDoorUnboarded(state, doorId)
    ? state
    : { ...state, unboardedDoors: [...state.unboardedDoors, doorId] };
}

/** Marks a boarded apartment door unboarded in stored rooftop state and persists it */
export function markStoredDoorUnboarded(doorId: string): TerraceState {
  const state = withDoorUnboarded(loadTerraceState(), doorId);
  saveTerraceState(state);
  return state;
}

/** Marks the crafted Axe as owned (immutable) */
export function withAxeCrafted(state: TerraceState): TerraceState {
  return state.hasAxe ? state : { ...state, hasAxe: true };
}

const FLOOR_RESET_RULES: Readonly<Record<string, FloorResetRule | undefined>> = Object.fromEntries(
  Object.values(BUILDING_FLOORS)
    .flatMap((f) => f.hotspots)
    .map((h) => [h.id, h.resetRule]),
);

export function roomPropKey(doorId: string, propId: string): string {
  return `${doorId}:${propId}`;
}

export function isRoomPropSearched(
  state: Pick<TerraceState, 'searchedRoomProps'> | null,
  doorId: string,
  propId: string,
): boolean {
  return Boolean(state?.searchedRoomProps.includes(roomPropKey(doorId, propId)));
}

/** Records a room prop as searched (immutable) */
export function withRoomPropSearched(state: TerraceState, doorId: string, propId: string): TerraceState {
  const key = roomPropKey(doorId, propId);
  return state.searchedRoomProps.includes(key)
    ? state
    : { ...state, searchedRoomProps: [...state.searchedRoomProps, key] };
}

/** Marks a room prop searched in stored rooftop state and persists it */
export function markStoredRoomPropSearched(doorId: string, propId: string): TerraceState {
  const state = withRoomPropSearched(loadTerraceState(), doorId, propId);
  saveTerraceState(state);
  return state;
}

export function isRoomPropFailedToday(
  state: Pick<TerraceState, 'failedRoomPropsToday'> | null,
  doorId: string,
  propId: string,
): boolean {
  return Boolean(state?.failedRoomPropsToday.includes(roomPropKey(doorId, propId)));
}

/** Records a room prop lost today in Challenge mode (immutable; locked until tomorrow) */
export function withRoomPropFailedToday(state: TerraceState, doorId: string, propId: string): TerraceState {
  const key = roomPropKey(doorId, propId);
  return state.failedRoomPropsToday.includes(key)
    ? state
    : { ...state, failedRoomPropsToday: [...state.failedRoomPropsToday, key] };
}

/** Marks a room prop lost today in stored rooftop state and persists it */
export function markStoredRoomPropFailedToday(doorId: string, propId: string): TerraceState {
  const state = withRoomPropFailedToday(loadTerraceState(), doorId, propId);
  saveTerraceState(state);
  return state;
}

export function floorSpotResetRule(spotId: string): FloorResetRule | undefined {
  return FLOOR_RESET_RULES[spotId];
}

/**
 * Overnight reset for downstairs scavenging spots under the new morning's `weather`:
 * - Always clears `'daily'` containers (cupboards, trunks, lockers)
 * - Clears `'rain'` wiring spots (e.g. Floor 3 Fuse Box) when `weather === 'rain'`
 * - Clears `'wind'` door spots when `weather === 'wind'`
 */
export function resetFloorSpotsForNewDay(repairedSpots: readonly string[], weather: Weather): string[] {
  return repairedSpots.filter((id) => {
    const rule = FLOOR_RESET_RULES[id];
    if (rule === 'daily') return false;
    if (weather === 'rain' && rule === 'rain') return false;
    if (weather === 'wind' && rule === 'wind') return false;
    return true;
  });
}

/** Only T1–T3 open-air fire pits extinguish in Rain or Wind; T4 Sheltered Hearth stays lit */
export function isOpenAirFirepit(firepitTier: number): boolean {
  return firepitTier < 4;
}

/** Calm notice explaining why shifting or overnight weather put out an open-air fire */
export function weatherFireExtinguishNotice(weather: Weather): string | null {
  if (weather === 'rain') return 'The rain doused your open fire pit.';
  if (weather === 'wind') return 'Strong gusts blew out your open fire pit.';
  return null;
}

/** Open-air fire pits (T1–T3) cannot stay burning through Rain or Strong Wind; T4 Sheltered Hearth survives */
export function extinguishOpenFireInWeather(
  state: TerraceState,
  weather: Weather,
): { state: TerraceState; extinguished: boolean } {
  if (!state.fireLit || !isOpenAirFirepit(state.firepitTier) || (weather !== 'rain' && weather !== 'wind')) {
    return { state, extinguished: false };
  }
  return { state: { ...state, fireLit: false }, extinguished: true };
}

/**
 * The whole downstairs morning reset: weather re-locks spots (`resetFloorSpotsForNewDay`),
 * yesterday's losses unlock, and every re-locked door forgets its room interior — so
 * reopening it later reveals a fresh room. Returns the same state when nothing changed.
 */
export function applyFloorNightReset(
  state: TerraceState,
  weather: Weather,
): { state: TerraceState; resetIds: string[] } {
  const repairedSpots = resetFloorSpotsForNewDay(state.repairedSpots, weather);
  const resetIds = state.repairedSpots.filter((id) => !repairedSpots.includes(id));
  if (resetIds.length === 0 && state.failedTodaySpots.length === 0 && state.failedRoomPropsToday.length === 0) {
    return { state, resetIds };
  }
  const openDoors = new Set(repairedSpots);
  const keepKey = (k: string) => {
    const sep = k.indexOf(':');
    return sep > 0 && openDoors.has(k.slice(0, sep));
  };
  const roomLayouts = Object.fromEntries(Object.entries(state.roomLayouts).filter(([id]) => openDoors.has(id)));
  const searchedRoomProps = resetIds.length > 0 ? state.searchedRoomProps.filter(keepKey) : state.searchedRoomProps;
  return {
    state: {
      ...state,
      repairedSpots,
      failedTodaySpots: [],
      searchedRoomProps,
      failedRoomPropsToday: [],
      roomLayouts,
    },
    resetIds,
  };
}

/** The room behind an opened door, if one has been generated */
export function storedRoomLayout(doorId: string): GeneratedRoomLayout | null {
  return readStoredTerraceState()?.roomLayouts[doorId] ?? null;
}

/** Remembers the room behind an opened door (ignored once the door has re-locked) */
export function storeRoomLayout(doorId: string, layout: GeneratedRoomLayout): void {
  const state = loadTerraceState();
  if (!isSpotRepaired(state, doorId) || state.roomLayouts[doorId]) return;
  saveTerraceState({ ...state, roomLayouts: { ...state.roomLayouts, [doorId]: layout } });
}

/**
 * Overnight regrowth on the stored rooftop under the new morning's `weather`
 * (persisted when anything changed). `null` if no rooftop has been saved yet.
 */
export function regrowStoredTerrace(weather: Weather = 'clear', rng?: Rng): RegrowOutcome<TerraceState> | null {
  const stored = readStoredTerraceState();
  if (!stored) return null;
  const outcome = regrowTerraceSpawns(stored, weather, rng);
  if (outcome.state !== stored) saveTerraceState(outcome.state);
  return outcome;
}

export function clearTerraceState(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(TERRACE_STATE_KEY);
  } catch { /* ignore storage restrictions */ }
}
