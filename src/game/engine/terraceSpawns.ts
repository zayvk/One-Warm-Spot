/* ───── Randomized Terrace Box & Weed Placement (pure, seedable) ───── */

import {
  DEFAULT_TERRACE_SPAWNS,
  FRESH_CRATE_VARIANTS,
  TERRACE_BOX_IDS,
  TERRACE_BOX_ZONES,
  TERRACE_CARDBOARD_IDS,
  TERRACE_CRATE_IDS,
  TERRACE_SPAWN_RULES,
  TERRACE_STAGE2_SPAWN_RULES,
  TERRACE_STAGE3_SPAWN_RULES,
  TERRACE_WEED_IDS,
  TERRACE_WEED_SOCKETS,
  TERRACE_WEED_VARIANTS,
  WIND_CARDBOARD_VARIANTS,
  depthScale,
  terraceScene,
  terraceVariantConfig,
  isBoxVariant,
  type SpawnZoneRect,
  type TerracePoint,
  type TerracePropSpawn,
  type TerracePropVariant,
  type TerraceSpawns,
  type TerraceWeedVariant,
} from '../data/scenes/terrace.ts';
import type { TerraceStage } from '../data/media.ts';
import type { Weather } from '../types/game.ts';

export type Rng = () => number;

/** Small deterministic PRNG (mulberry32) — same seed, same layout */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const { aspect, keepClear, gap } = TERRACE_SPAWN_RULES;
const SOCKET_EPS = 1e-4;

/** Distance in stage-height units (x is stretched by the stage aspect) */
function stageDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function spawnRadius(s: TerracePropSpawn): number {
  return terraceVariantConfig(s.variant).spawnRadius * s.scale * depthScale(s.y);
}

function matchesSocket(a: { x: number; y: number }, b: TerracePoint): boolean {
  return Math.abs(a.x - b.x) < SOCKET_EPS && Math.abs(a.y - b.y) < SOCKET_EPS;
}

export function weedSocketIndex(pt: { x: number; y: number }): number {
  return TERRACE_WEED_SOCKETS.findIndex((s) => matchesSocket(pt, s));
}

export function boxZoneIndex(pt: { x: number; y: number }): number {
  return TERRACE_BOX_ZONES.findIndex(
    (z) => pt.x >= z.xMin && pt.x <= z.xMax && pt.y >= z.yMin && pt.y <= z.yMax,
  );
}

/** Whether a point of radius `r` clears fixed Stage 1 structures, stand spots, and stairwell path */
function isClearOfStructures(x: number, y: number, r: number): boolean {
  return keepClear.every((z) => stageDist({ x, y }, z) >= z.r + r);
}

/** Whether a point of radius `r` clears the open Stage 2+ floor, walls, fixed stations & Stairwell */
function isClearOpenFloor(x: number, y: number, r: number, stage: TerraceStage = 2): boolean {
  const { bounds, noSpawn, keepClear: kc } = stage >= 3 ? TERRACE_STAGE3_SPAWN_RULES : TERRACE_STAGE2_SPAWN_RULES;
  if (x < bounds.xMin || x > bounds.xMax || y < bounds.yMin || y > bounds.yMax) return false;
  const rx = r / aspect;
  for (const z of noSpawn) {
    if (x > z.xMin - rx && x < z.xMax + rx && y > z.yMin - r && y < z.yMax + r) return false;
  }
  for (const ob of terraceScene.obstacles ?? []) {
    if (ob.shape === 'ellipse') {
      const dx = (x - ob.x) / (ob.rx + rx);
      const dy = (y - ob.y) / (ob.ry + r);
      if (dx * dx + dy * dy < 1) return false;
    } else if (x > ob.xMin - rx && x < ob.xMax + rx && y > ob.yMin - r && y < ob.yMax + r) {
      return false;
    }
  }
  return kc.every((z) => stageDist({ x, y }, z) >= z.r + r);
}

/** Distance from the curated Stage 1 courtyard edge envelope */
export function perimeterDistance(x: number, y: number): number {
  return Math.min(y - 0.496, 0.972 - y, (0.93 - x) * aspect, (x - 0.2) * aspect);
}

function isSpawnClear(spawn: TerracePropSpawn, stage: TerraceStage = 1): boolean {
  const r = spawnRadius(spawn);
  if (stage >= 2) {
    return isClearOpenFloor(spawn.x, spawn.y, r, stage);
  }
  if (isBoxVariant(spawn.variant)) {
    return boxZoneIndex(spawn) >= 0 && isClearOfStructures(spawn.x, spawn.y, r);
  }
  return weedSocketIndex(spawn) >= 0 && isClearOfStructures(spawn.x, spawn.y, r);
}

function crowds(a: TerracePropSpawn, b: TerracePropSpawn, stage: TerraceStage = 1): boolean {
  if (stage <= 1) {
    if (!isBoxVariant(a.variant) && !isBoxVariant(b.variant) && matchesSocket(a, b)) return true;
    return stageDist(a, b) < spawnRadius(a) + spawnRadius(b) + gap;
  }
  const { minDist } = stage >= 3 ? TERRACE_STAGE3_SPAWN_RULES : TERRACE_STAGE2_SPAWN_RULES;
  const minSep = Math.max(minDist, spawnRadius(a) + spawnRadius(b) + 0.025);
  return stageDist(a, b) < minSep;
}

/**
 * Every rule a layout must satisfy:
 * - **Stage 1:** weeds seated strictly on the 13 measured crack sockets, boxes/crates strictly
 *   inside the 4 measured rectangular zones, clear of Shelter/Fire Pit and never crowding.
 * - **Stage 2+:** weeds and boxes scatter freely across the open Stage 2 courtyard clear of
 *   Shelter, Fire Pit, Water Barrel, Stairwell, and each other with anti-clumping separation.
 */
export function findSpawnProblems(spawns: TerraceSpawns, stage: TerraceStage = 1): string[] {
  const problems: string[] = [];
  for (const id of [...TERRACE_CRATE_IDS, ...TERRACE_WEED_IDS]) {
    if (!spawns[id]) problems.push(`${id} is missing`);
  }
  const ids = SPAWN_IDS.filter((id) => spawns[id]);
  for (const id of ids) {
    if (!isSpawnClear(spawns[id], stage)) problems.push(`${id} overlaps scenery or leaves the floor`);
  }
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (crowds(spawns[ids[i]], spawns[ids[j]], stage)) {
        problems.push(`${ids[i]} crowds ${ids[j]}`);
      }
    }
  }
  return problems;
}

const MAX_LAYOUT_ATTEMPTS = 16;
const MAX_BOX_SAMPLES = 1800;

interface PlaceOptions {
  variant: TerracePropVariant;
  /** Props already on the rooftop that the new one must not crowd */
  others: readonly TerracePropSpawn[];
  rng: Rng;
  stage?: TerraceStage;
  scale?: number;
  flipX?: boolean;
  avoidPoint?: TerracePoint;
}

function pickZone(zones: readonly SpawnZoneRect[], rng: Rng): SpawnZoneRect {
  const total = zones.reduce((acc, z) => acc + z.weight, 0);
  let r = rng() * total;
  for (const z of zones) {
    r -= z.weight;
    if (r <= 0) return z;
  }
  return zones[zones.length - 1];
}

function placeWeedAtSocket({ variant, others, rng, scale, flipX, avoidPoint }: PlaceOptions): TerracePropSpawn | null {
  const s = scale ?? 0.92 + rng() * 0.16;
  const flip = flipX ?? rng() < 0.5;
  const candidates = shuffle(TERRACE_WEED_SOCKETS, rng);

  for (const socket of candidates) {
    if (avoidPoint && matchesSocket(socket, avoidPoint)) continue;
    const spawn: TerracePropSpawn = {
      x: socket.x,
      y: socket.y,
      variant,
      scale: s,
      flipX: flip,
    };
    if (!isSpawnClear(spawn, 1)) continue;
    if (others.some((o) => crowds(o, spawn, 1))) continue;
    return spawn;
  }
  return null;
}

function placeBoxInZone({ variant, others, rng, scale, flipX }: PlaceOptions): TerracePropSpawn | null {
  const s = scale ?? 0.92 + rng() * 0.16;
  const flip = flipX ?? rng() < 0.5;
  const occupiedZoneIndices = new Set(
    others.filter((o) => isBoxVariant(o.variant)).map((o) => boxZoneIndex(o)).filter((idx) => idx >= 0),
  );
  const emptyZones = TERRACE_BOX_ZONES.filter((_, idx) => !occupiedZoneIndices.has(idx));

  for (let attempt = 0; attempt < MAX_BOX_SAMPLES; attempt++) {
    const pool = attempt < 600 && emptyZones.length > 0 ? emptyZones : TERRACE_BOX_ZONES;
    const zone = pickZone(pool, rng);
    const x = zone.xMin + rng() * (zone.xMax - zone.xMin);
    const y = zone.yMin + rng() * (zone.yMax - zone.yMin);
    const spawn: TerracePropSpawn = { x, y, variant, scale: s, flipX: flip };
    if (!isSpawnClear(spawn, 1)) continue;
    if (others.some((o) => crowds(o, spawn, 1))) continue;
    return spawn;
  }
  return null;
}

function placeOpenCourtyardProp({ variant, others, rng, stage = 2, scale, flipX, avoidPoint }: PlaceOptions): TerracePropSpawn | null {
  const s = scale ?? 0.92 + rng() * 0.16;
  const flip = flipX ?? rng() < 0.5;
  const { bounds } = stage >= 3 ? TERRACE_STAGE3_SPAWN_RULES : TERRACE_STAGE2_SPAWN_RULES;

  for (let attempt = 0; attempt < MAX_BOX_SAMPLES; attempt++) {
    const x = bounds.xMin + rng() * (bounds.xMax - bounds.xMin);
    const y = bounds.yMin + rng() * (bounds.yMax - bounds.yMin);
    if (avoidPoint && stageDist({ x, y }, avoidPoint) < 0.08) continue;
    const spawn: TerracePropSpawn = { x, y, variant, scale: s, flipX: flip };
    if (!isSpawnClear(spawn, stage)) continue;
    if (others.some((o) => crowds(o, spawn, stage))) continue;
    return spawn;
  }
  return null;
}

function placeProp(opts: PlaceOptions): TerracePropSpawn | null {
  const stage = opts.stage ?? 1;
  if (stage >= 2) return placeOpenCourtyardProp(opts);
  return isBoxVariant(opts.variant) ? placeBoxInZone(opts) : placeWeedAtSocket(opts);
}

/** Cartons on the roof at the start of a run */
export const STARTING_CARDBOARD = { min: 1, max: 2 } as const;

function tryLayout(rng: Rng, stage: TerraceStage): TerraceSpawns | null {
  const placed: TerracePropSpawn[] = [];
  const spawns: TerraceSpawns = {};

  const crateVariants = shuffle(FRESH_CRATE_VARIANTS, rng);
  const cartons = STARTING_CARDBOARD.min + Math.floor(rng() * (STARTING_CARDBOARD.max - STARTING_CARDBOARD.min + 1));
  const cardboardVariants = shuffle(WIND_CARDBOARD_VARIANTS, rng).slice(0, cartons);
  const weedKinds = Object.keys(TERRACE_WEED_VARIANTS) as TerraceWeedVariant[];
  const weedVariants = shuffle([...weedKinds, ...weedKinds], rng);

  const plan = [
    ...TERRACE_CRATE_IDS.map((id, i) => ({ id, variant: crateVariants[i] as TerracePropVariant })),
    ...cardboardVariants.map((variant, i) => ({ id: TERRACE_CARDBOARD_IDS[i], variant: variant as TerracePropVariant })),
    ...TERRACE_WEED_IDS.map((id, i) => ({ id, variant: weedVariants[i] as TerracePropVariant })),
  ];

  for (const { id, variant } of plan) {
    const spawn = placeProp({ variant, others: placed, rng, stage });
    if (!spawn) return null;
    placed.push(spawn);
    spawns[id] = spawn;
  }
  return spawns;
}

/**
 * Fresh randomized Terrace layout. Stage 1 locks strictly to the 13 weed sockets & 4 box zones;
 * Stage 2+ scatters smoothly across the open courtyard clear of Shelter, Fire Pit, Water Barrel, and Stairwell.
 */
export function generateTerraceSpawns(
  seed: number = Math.floor(Math.random() * 2 ** 32),
  stage: TerraceStage = 1,
): TerraceSpawns {
  const rng = seededRng(seed);
  for (let attempt = 0; attempt < MAX_LAYOUT_ATTEMPTS; attempt++) {
    const layout = tryLayout(rng, stage);
    if (layout) return layout;
  }
  return structuredClone(DEFAULT_TERRACE_SPAWNS);
}

const SPAWN_IDS: readonly string[] = [...TERRACE_BOX_IDS, ...TERRACE_WEED_IDS];

/**
 * Keep every valid prop where it is and move only the ones that are invalid for `stage`
 * or crowd another prop. Returns the same object when nothing needs to move.
 */
export function repairTerraceSpawns(
  spawns: TerraceSpawns,
  rng: Rng = Math.random,
  stage: TerraceStage = 1,
): TerraceSpawns {
  if (findSpawnProblems(spawns, stage).length === 0) return spawns;
  const fixed: TerraceSpawns = { ...spawns };
  const kept: TerracePropSpawn[] = [];
  const misplaced: string[] = [];
  for (const id of SPAWN_IDS) {
    const s = spawns[id];
    if (!s) continue;
    if (isSpawnClear(s, stage) && !kept.some((k) => crowds(k, s, stage))) kept.push(s);
    else misplaced.push(id);
  }
  for (const id of misplaced) {
    const s = spawns[id];
    const moved = placeProp({ variant: s.variant, others: kept, rng, stage, scale: s.scale, flipX: s.flipX });
    if (!moved) return spawns;
    fixed[id] = moved;
    kept.push(moved);
  }
  return fixed;
}

/* ── Overnight regrowth ── */

/**
 * Cleared weed patches that sprout back each morning, by the night's weather
 * (never more than were cleared): calm → 1, rain → 2–3, wind → none.
 */
export const WEEDS_REGROWN: Readonly<Record<Weather, { min: number; max: number }>> = {
  clear: { min: 1, max: 1 },
  rain: { min: 2, max: 3 },
  wind: { min: 0, max: 0 },
};
/** Light cartons the wind blows onto the roof on a windy morning (only then; up to 3 on the roof) */
export const CARDBOARD_BLOWN_IN = { min: 1, max: 2 } as const;
export const MAX_CARDBOARD = TERRACE_CARDBOARD_IDS.length;

/** The slice of rooftop state regrowth reads and rewrites */
export interface RegrowableRooftop {
  spawns: TerraceSpawns | null;
  clearedWeeds: string[];
  searchedBoxes: string[];
  terraceStage?: TerraceStage;
}

export interface RegrowOutcome<T extends RegrowableRooftop> {
  /** Rooftop after the night (the same object if nothing changed) */
  state: T;
  regrownWeeds: string[];
  /** Cardboard cartons the wind blew in */
  refreshedBoxes: string[];
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * A new morning on the rooftop, shaped only by the night's `weather`:
 * - **Stage 1:** regrown weeds pick exclusively from unused exact Stage 1 sockets; wind cartons pick the 4 box zones.
 * - **Stage 2+:** regrown weeds & wind cartons scatter cleanly across the open courtyard clear of stations and each other.
 */
export function regrowTerraceSpawns<T extends RegrowableRooftop>(
  state: T,
  weather: Weather = 'clear',
  rng: Rng = Math.random,
): RegrowOutcome<T> {
  const stage: TerraceStage = state.terraceStage ?? 1;
  const spawns: TerraceSpawns = structuredClone(state.spawns ?? DEFAULT_TERRACE_SPAWNS);
  const cleared = state.clearedWeeds.filter((id) => (TERRACE_WEED_IDS as readonly string[]).includes(id) && spawns[id]);
  const regrownWeeds: string[] = [];
  const refreshedBoxes: string[] = [];

  const placeAt = (id: string, variant: TerracePropVariant): boolean => {
    const others = Object.entries(spawns).filter(([k]) => k !== id).map(([, s]) => s);
    const spawn = placeProp({
      variant,
      others,
      rng,
      stage,
      avoidPoint: spawns[id],
    });
    if (!spawn) return false;
    spawns[id] = spawn;
    return true;
  };

  const weeds = WEEDS_REGROWN[weather];
  if (cleared.length > 0 && weeds.max > 0) {
    const count = Math.min(cleared.length, weeds.min + Math.floor(rng() * (weeds.max - weeds.min + 1)));
    const weedKinds = Object.keys(TERRACE_WEED_VARIANTS) as TerraceWeedVariant[];
    for (const id of shuffle(cleared, rng).slice(0, count)) {
      if (placeAt(id, pick(weedKinds, rng))) regrownWeeds.push(id);
    }
  }

  /* A carton is on the roof exactly when its id has a spawn; the wind fills empty carton ids */
  const emptyCartons = TERRACE_CARDBOARD_IDS.filter((id) => !spawns[id]);
  if (weather === 'wind' && emptyCartons.length > 0) {
    const { min, max } = CARDBOARD_BLOWN_IN;
    const count = Math.min(emptyCartons.length, min + Math.floor(rng() * (max - min + 1)));
    for (const id of emptyCartons.slice(0, count)) {
      if (placeAt(id, pick(WIND_CARDBOARD_VARIANTS, rng))) refreshedBoxes.push(id);
    }
  }

  if (regrownWeeds.length === 0 && refreshedBoxes.length === 0) {
    return { state, regrownWeeds, refreshedBoxes };
  }
  return {
    state: {
      ...state,
      spawns,
      clearedWeeds: state.clearedWeeds.filter((id) => !regrownWeeds.includes(id)),
      searchedBoxes: state.searchedBoxes.filter((id) => !refreshedBoxes.includes(id)),
    },
    regrownWeeds,
    refreshedBoxes,
  };
}
