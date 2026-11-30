/* ───── Multi-tier stations: pure tier, harvest, sleep, perk & cooking rules ───── */

import type { DayPhase, ResourceId, Weather } from '../types/game.ts';
import type { TerraceStage, TravelerPose } from '../data/media.ts';
import type { StationConfig, StationId, StationTierConfig } from '../data/scenes/types.ts';
import type { MendingPerk, Recipe } from '../data/recipes.ts';
import { RESOURCE_MAP } from '../data/resources.ts';
import {
  DEFAULT_TERRACE_SPAWNS,
  TERRACE_CARDBOARD_IDS,
  TERRACE_STATIONS,
  TERRACE_WEED_IDS,
  type TerraceSpawns,
} from '../data/scenes/terrace.ts';
import { canAfford, spendResources } from './progression.ts';
import { RAIN_BARREL_BONUS } from './weather.ts';
import {
  clampVitality,
  MAX_VITALITY,
  PHASE_STRENGTH_DECAY,
  SLEEP_STRENGTH_DECAY,
  type SleepComfort,
} from './dayCycle.ts';

export type StationTiers = Record<StationId, number>;
export type ResourceGains = Partial<Record<ResourceId, number>>;

export const STATION_IDS: readonly StationId[] = ['shelter', 'firepit', 'planter', 'barrel', 'grill', 'sewing'];

export function stationMaxTier(station: StationConfig): number {
  return station.tiers.length;
}

/** Config for a built tier (`null` for tier 0 / unknown tiers) */
export function stationTierConfig(station: StationConfig, tier: number): StationTierConfig | null {
  return station.tiers.find((t) => t.tier === tier) ?? null;
}

/** The tier the player can build next, or `null` once the station is maxed */
export function nextStationTier(station: StationConfig, tier: number): StationTierConfig | null {
  return stationTierConfig(station, tier + 1);
}

/** Whether `station` can be built at all at `terraceStage` (slot stations unlock at Stage 2+) */
export function isStationUnlockedForStage(station: StationConfig, terraceStage: TerraceStage): boolean {
  return terraceStage >= (station.minStage ?? 1);
}

/** Whether `tierCfg` of `station` is permitted at `terraceStage` */
export function isTierUnlockedForStage(
  station: StationConfig,
  tierCfg: StationTierConfig,
  terraceStage: TerraceStage,
): boolean {
  return isStationUnlockedForStage(station, terraceStage) && terraceStage >= (tierCfg.minStage ?? 1);
}

/** Next tier of `station` after `tier` ONLY if unlocked at `terraceStage` (null at stage cap or max) */
export function nextUnlockedStationTier(
  station: StationConfig,
  tier: number,
  terraceStage: TerraceStage,
): StationTierConfig | null {
  const next = nextStationTier(station, tier);
  if (!next) return null;
  return isTierUnlockedForStage(station, next, terraceStage) ? next : null;
}

export function clampStationTier(station: StationConfig, tier: unknown): number {
  const t = typeof tier === 'number' && Number.isInteger(tier) ? tier : station.baseTier;
  return Math.max(station.baseTier, Math.min(stationMaxTier(station), t));
}

/* ── Daily station yields ── */

/** Farm harvest: +1/+2/+3 Food by tier, plus a Seed back from T2 up */
export function planterHarvest(tier: number): ResourceGains {
  if (tier < 1) return {};
  return tier >= 2 ? { food: tier, seeds: 1 } : { food: tier };
}

/** Rainwater collected: +1/+2/+3 Water by tier, +1 more on a rainy day */
export function barrelCollect(tier: number, weather: Weather = 'clear'): ResourceGains {
  if (tier < 1) return {};
  return { water: tier + (weather === 'rain' ? RAIN_BARREL_BONUS : 0) };
}

/* ── Sleep & mending perks ── */

const SLEEP_STAMINA_BY_SHELTER: Record<number, number> = { 0: 55, 1: 65, 2: 75, 3: 90, 4: 100 };

/** Shelter T1–T4 refills Stamina to 65/75/90/100 (+10 with Warm Sheets); T4 Insulated Hut halves overnight Strength loss */
export function sleepComfort(shelterTier: number, perks: readonly string[]): SleepComfort {
  const tier = Math.max(0, Math.min(4, Math.floor(shelterTier)));
  const base = SLEEP_STAMINA_BY_SHELTER[tier] ?? 55;
  return {
    staminaTarget: Math.min(MAX_VITALITY, base + (perks.includes('warm-sheets') ? 10 : 0)),
    strengthLoss: tier >= 4 ? 5 : SLEEP_STRENGTH_DECAY,
  };
}

/**
 * Shelter traveler pose by time of day:
 * - Day / Dusk (`Rest`): sits cross-legged reading an open book (`read`)
 * - Night (`Sleep`): sleeps in sleeping bag / lean-to (`sleep`)
 */
export function shelterRestPose(dayPhase: DayPhase): Extract<TravelerPose, 'read' | 'sleep'> {
  return dayPhase === 'night' ? 'sleep' : 'read';
}

/** Mended Work Gloves make gathering ~30% lighter on Stamina */
export function gatherStaminaCost(base: number, perks: readonly string[]): number {
  return perks.includes('mended-gloves') ? Math.round(base * 0.7) : base;
}

/** Quilted Cozy Cloak halves how much Strength drifts as the day turns */
export function strengthDriftFactor(perks: readonly string[]): number {
  return perks.includes('cozy-cloak') ? 0.5 : 1;
}

export function phaseStrengthDecay(factor: number): number {
  return Math.round(PHASE_STRENGTH_DECAY * factor);
}

/* ── Cooking & mending ── */

function shortfall(cost: ResourceGains, resources: Record<ResourceId, number>): string | null {
  const missing = (Object.entries(cost) as [ResourceId, number][])
    .filter(([id, n]) => (resources[id] ?? 0) < n)
    .map(([id, n]) => `${n - (resources[id] ?? 0)} ${RESOURCE_MAP[id]?.emoji ?? id}`);
  return missing.length ? `Need ${missing.join(' ')} more` : null;
}

/** Cozy player-facing requirement label for a locked recipe or perk */
export function stationRequirementHint(stationId: StationId, minTier: number): string {
  const station = TERRACE_STATIONS.find((s) => s.id === stationId);
  const name = station ? stationTierConfig(station, minTier)?.name : undefined;
  if (name) return `Needs ${name}`;
  return stationId === 'grill' ? 'Upgrade cooking grill first' : 'Upgrade sewing kit first';
}

export interface CookContext {
  grillTier: number;
  fireLit: boolean;
  resources: Record<ResourceId, number>;
}

/** Why a recipe can't be cooked right now (`null` = ready to cook) */
export function recipeBlocker(recipe: Recipe, ctx: CookContext): string | null {
  if (ctx.grillTier < recipe.minTier) return stationRequirementHint('grill', recipe.minTier);
  if (recipe.needsFire && !ctx.fireLit) return 'Light the fire pit first';
  return shortfall(recipe.ingredients, ctx.resources);
}

export interface CookOutcome {
  resources: Record<ResourceId, number>;
  stamina: number;
  strength: number;
}

/** Eat a dish: ingredients are used up and Stamina & Strength restored (capped at 100) */
export function applyRecipe(
  recipe: Recipe,
  resources: Record<ResourceId, number>,
  stamina: number,
  strength: number,
): CookOutcome | null {
  const next = spendResources(resources, recipe.ingredients);
  if (!next) return null;
  return {
    resources: next,
    stamina: clampVitality(stamina + recipe.stamina),
    strength: clampVitality(strength + recipe.strength),
  };
}

export interface MendContext {
  sewingTier: number;
  perks: readonly string[];
  resources: Record<ResourceId, number>;
}

/** Why a perk can't be crafted right now (`null` = ready) */
export function perkBlocker(perk: MendingPerk, ctx: MendContext): string | null {
  if (ctx.perks.includes(perk.id)) return 'Already crafted';
  if (ctx.sewingTier < perk.minTier) return stationRequirementHint('sewing', perk.minTier);
  return canAfford(perk.cost, ctx.resources) ? null : shortfall(perk.cost, ctx.resources);
}

/* ── Terrace restoration stage milestones (Stage 1 -> Stage 2) ── */

export const TERRACE_STAGE_2_COST: Readonly<Partial<Record<ResourceId, number>>> = {
  timber: 4,
  stone: 2,
  cloth: 2,
};

export interface TerraceStageProgressInput {
  terraceStage: TerraceStage;
  shelterTier: number;
  firepitTier: number;
  spawns: TerraceSpawns | null;
  clearedWeeds: readonly string[];
  searchedBoxes: readonly string[];
}

export interface StageUpgradeCheckItem {
  id: 'shelter' | 'firepit' | 'weeds' | 'cardboard' | 'materials';
  label: string;
  done: boolean;
  detail?: string;
}

/** Remaining uncleared weeds on the rooftop */
export function countRemainingWeeds(spawns: TerraceSpawns | null, clearedWeeds: readonly string[]): number {
  const effective = spawns ?? DEFAULT_TERRACE_SPAWNS;
  return TERRACE_WEED_IDS.filter((id) => Boolean(effective[id]) && !clearedWeeds.includes(id)).length;
}

/** Remaining cardboard boxes still sitting on the rooftop (unsearched or searched awaiting Clean) */
export function countRemainingCardboard(spawns: TerraceSpawns | null): number {
  const effective = spawns ?? DEFAULT_TERRACE_SPAWNS;
  return TERRACE_CARDBOARD_IDS.filter((id) => Boolean(effective[id])).length;
}

/** Step-by-step checklist for restoring Stage 1 rubble -> Stage 2 clean courtyard */
export function terraceStage2Checklist(
  state: TerraceStageProgressInput,
  resources?: Partial<Record<ResourceId, number>> | null,
): StageUpgradeCheckItem[] {
  const remainingWeeds = countRemainingWeeds(state.spawns, state.clearedWeeds);
  const remainingCardboard = countRemainingCardboard(state.spawns);
  const items: StageUpgradeCheckItem[] = [
    {
      id: 'shelter',
      label: 'Upgrade shelter to Patched Cloth Lean-to',
      done: state.shelterTier >= 2,
    },
    {
      id: 'firepit',
      label: 'Upgrade fire pit to Stacked Logs',
      done: state.firepitTier >= 2,
    },
    {
      id: 'weeds',
      label: 'Clean all rooftop weeds',
      done: remainingWeeds === 0,
      detail: remainingWeeds > 0 ? `${remainingWeeds} left` : undefined,
    },
    {
      id: 'cardboard',
      label: 'Search & clean all cardboard boxes',
      done: remainingCardboard === 0,
      detail: remainingCardboard > 0 ? `${remainingCardboard} left` : undefined,
    },
  ];
  if (resources) {
    const stock = {
      timber: resources.timber ?? 0,
      scrap: resources.scrap ?? 0,
      cloth: resources.cloth ?? 0,
      stone: resources.stone ?? 0,
      seeds: resources.seeds ?? 0,
      water: resources.water ?? 0,
      food: resources.food ?? 0,
    };
    const missing = shortfall(TERRACE_STAGE_2_COST, stock);
    items.push({
      id: 'materials',
      label: 'Gather restoration materials (4 timber, 2 stone, 2 cloth)',
      done: canAfford(TERRACE_STAGE_2_COST, stock),
      detail: missing ?? undefined,
    });
  }
  return items;
}

/** Pure check: whether the terrace is ready to advance from Stage 1 to Stage 2 */
export function canUpgradeTerraceStage(
  state: TerraceStageProgressInput,
  resources?: Partial<Record<ResourceId, number>> | null,
): boolean {
  if (state.terraceStage !== 1) return false;
  return terraceStage2Checklist(state, resources).every((item) => item.done);
}
