import { describe, expect, it } from 'vitest';
import {
  applyRecipe,
  barrelCollect,
  canUpgradeTerraceStage,
  gatherStaminaCost,
  isStationUnlockedForStage,
  isTierUnlockedForStage,
  nextStationTier,
  nextTerraceStageCost,
  nextUnlockedStationTier,
  perkBlocker,
  phaseStrengthDecay,
  planterHarvest,
  recipeBlocker,
  shelterRestPose,
  sleepComfort,
  STAGE_3_REQUIRED_FLOOR_SPOTS,
  STAGE_4_REQUIRED_FLOOR_SPOTS,
  stationTierConfig,
  strengthDriftFactor,
  TERRACE_STAGE_2_COST,
  TERRACE_STAGE_3_COST,
  TERRACE_STAGE_4_COST,
  terraceStage2Checklist,
  terraceStage3Checklist,
  terraceStage4Checklist,
  terraceStageChecklist,
  type StationTiers,
} from '../stations.ts';
import {
  advancePhaseClock,
  applySleep,
  BOX_STAMINA_COST,
  PHASE_DURATION_SEC,
  PHASE_STRENGTH_DECAY,
  WEED_STAMINA_COST,
} from '../dayCycle.ts';
import { shouldRenderGroundShadow, TERRACE_SHELTER_SPOTS, TERRACE_STATIONS, terraceScene } from '../../data/scenes/terrace.ts';
import { travelerSpriteSrc } from '../../data/media.ts';
import { MENDING_PERKS, RECIPES } from '../../data/recipes.ts';
import type { ResourceId } from '../../types/game.ts';

const pantry: Record<ResourceId, number> = {
  timber: 5, scrap: 5, cloth: 5, stone: 5, seeds: 5, water: 5, food: 5,
};
const empty: Record<ResourceId, number> = {
  timber: 0, scrap: 0, cloth: 0, stone: 0, seeds: 0, water: 0, food: 0,
};

const recipe = (id: string) => RECIPES.find((r) => r.id === id)!;
const perk = (id: string) => MENDING_PERKS.find((p) => p.id === id)!;

describe('station tiers', () => {
  const expectedMax: StationTiers = { shelter: 4, firepit: 4, planter: 3, barrel: 3, grill: 4, sewing: 5, workbench: 4 };

  it.each(TERRACE_STATIONS.map((s) => [s.id, s] as const))('%s upgrades one tier at a time until maxed', (id, station) => {
    let tier: number = station.baseTier;
    const built: number[] = [];
    for (let next = nextStationTier(station, tier); next; next = nextStationTier(station, tier)) {
      expect(next.tier).toBe(tier + 1);
      expect(Object.keys(next.cost).length).toBeGreaterThan(0);
      tier = next.tier;
      built.push(tier);
    }
    expect(tier).toBe(expectedMax[id]);
    expect(built[0]).toBe(station.baseTier + 1);
  });

  it('uses the agreed tier costs', () => {
    const costs = Object.fromEntries(TERRACE_STATIONS.map((s) => [s.id, s.tiers.map((t) => t.cost)]));
    expect(costs.shelter).toEqual([
      { cloth: 2, timber: 1 },
      { timber: 2, cloth: 2 },
      { timber: 3, cloth: 2 },
      { timber: 4, scrap: 2, stone: 2 },
    ]);
    expect(costs.firepit.slice(1)).toEqual([{ timber: 2 }, { timber: 2, scrap: 1, stone: 2 }, { timber: 3, scrap: 2, stone: 3 }]);
    expect(costs.planter[0]).toEqual({ timber: 1, seeds: 1 });
    expect(costs.grill[3]).toEqual({ timber: 4, scrap: 2, stone: 2 });
    expect(costs.sewing[4]).toEqual({ timber: 4, cloth: 3, scrap: 2 });
    expect(costs.workbench).toEqual([
      { timber: 2, scrap: 1 },
      { timber: 3, scrap: 1 },
      { timber: 4, scrap: 2, stone: 1 },
      { timber: 5, scrap: 3, cloth: 2 },
    ]);
  });
});

describe('daily station yields', () => {
  it.each([
    [0, {}],
    [1, { food: 1 }],
    [2, { food: 2, seeds: 1 }],
    [3, { food: 3, seeds: 1 }],
  ])('Farm T%i harvests %j', (tier, gains) => {
    expect(planterHarvest(tier)).toEqual(gains);
  });

  it.each([
    [0, {}],
    [1, { water: 1 }],
    [3, { water: 3 }],
  ])('Rain barrel T%i collects %j', (tier, gains) => {
    expect(barrelCollect(tier)).toEqual(gains);
  });

  it('a rainy day adds +1 water to a built barrel (and nothing to an unbuilt one)', () => {
    expect(barrelCollect(1, 'rain')).toEqual({ water: 2 });
    expect(barrelCollect(3, 'rain')).toEqual({ water: 4 });
    expect(barrelCollect(2, 'wind')).toEqual({ water: 2 });
    expect(barrelCollect(2, 'clear')).toEqual({ water: 2 });
    expect(barrelCollect(0, 'rain')).toEqual({});
  });
});

describe('shelter sleep comfort', () => {
  it.each([
    [1, [], 65, 10],
    [2, [], 75, 10],
    [3, [], 90, 10],
    [4, [], 100, 5],
    [1, ['warm-sheets'], 75, 10],
    [2, ['warm-sheets'], 85, 10],
    [3, ['warm-sheets'], 100, 10],
    [4, ['warm-sheets'], 100, 5],
  ])('Shelter T%i with %j wakes to %i Stamina and loses %i Strength', (tier, perks, stamina, loss) => {
    expect(sleepComfort(tier, perks)).toEqual({ staminaTarget: stamina, strengthLoss: loss });
  });

  it('sleeping applies the shelter comfort but never lowers stamina you already have', () => {
    const t1 = sleepComfort(1, []);
    expect(applySleep(2, 60, t1, 20)).toMatchObject({ day: 3, dayPhase: 'day', stamina: 65, strength: 50 });
    expect(applySleep(2, 60, t1, 82).stamina).toBe(82);
    expect(applySleep(2, 60, sleepComfort(4, [])).strength).toBe(55);
  });
});

describe('mending perks', () => {
  it('Mended Work Gloves make gathering ~30% lighter on Stamina', () => {
    expect(gatherStaminaCost(BOX_STAMINA_COST, [])).toBe(BOX_STAMINA_COST);
    expect(gatherStaminaCost(BOX_STAMINA_COST, ['mended-gloves'])).toBe(7);
    expect(gatherStaminaCost(WEED_STAMINA_COST, ['mended-gloves'])).toBe(4);
  });

  it('the Quilted Cozy Cloak halves Strength drift as the day turns', () => {
    const decay = phaseStrengthDecay(strengthDriftFactor(['cozy-cloak']));
    expect(decay).toBe(PHASE_STRENGTH_DECAY / 2);
    expect(phaseStrengthDecay(strengthDriftFactor([]))).toBe(PHASE_STRENGTH_DECAY);
    const next = advancePhaseClock('day', PHASE_DURATION_SEC - 1, 2, 80, decay);
    expect(next.strength).toBe(80 - decay);
  });

  it('explains why a perk can’t be crafted yet', () => {
    const ctx = { sewingTier: 1, perks: [] as string[], resources: pantry };
    expect(perkBlocker(perk('warm-sheets'), ctx)).toBeNull();
    expect(perkBlocker(perk('mended-gloves'), ctx)).toBe('Needs Knitting Basket');
    expect(perkBlocker(perk('cozy-cloak'), { ...ctx, sewingTier: 5, resources: { ...pantry, cloth: 1 } })).toBe('Need 3 🧵 more');
    expect(perkBlocker(perk('warm-sheets'), { ...ctx, perks: ['warm-sheets'] })).toBe('Already crafted');
  });
});

describe('grill cooking', () => {
  it.each([
    ['cool-rainwater', 1, false, null],
    ['toasted-seeds', 1, false, 'Light the fire pit first'],
    ['toasted-seeds', 1, true, null],
    ['cool-rainwater', 0, true, 'Needs Grill Rack'],
  ] as const)('%s at Grill T%i (fire %s) → %j', (id, grillTier, fireLit, blocker) => {
    expect(recipeBlocker(recipe(id), { grillTier, fireLit, resources: pantry })).toBe(blocker);
  });

  it('unlocks recipes by grill tier and reports missing ingredients', () => {
    const ctx = { grillTier: 2, fireLit: true, resources: pantry };
    expect(recipeBlocker(recipe('herbal-tea'), ctx)).toBeNull();
    expect(recipeBlocker(recipe('veggie-stew'), ctx)).toBe('Needs Grill Counter');
    expect(recipeBlocker(recipe('hearth-feast'), { ...ctx, grillTier: 4 })).toBeNull();
    expect(recipeBlocker(recipe('veggie-stew'), { ...ctx, grillTier: 3, resources: { ...empty, water: 1 } })).toBe('Need 2 🍅 more');
  });

  it.each([
    ['cool-rainwater', 10, 5],
    ['toasted-seeds', 0, 15],
    ['herbal-tea', 30, 10],
    ['veggie-stew', 15, 45],
    ['hearth-feast', 40, 65],
  ])('%s restores +%i Stamina and +%i Strength', (id, stamina, strength) => {
    const r = recipe(id);
    const out = applyRecipe(r, pantry, 20, 20)!;
    expect(out.stamina).toBe(20 + stamina);
    expect(out.strength).toBe(20 + strength);
    for (const [res, n] of Object.entries(r.ingredients) as [ResourceId, number][]) {
      expect(out.resources[res]).toBe(pantry[res] - n);
    }
  });

  it('caps vitality at 100 and refuses without ingredients', () => {
    expect(applyRecipe(recipe('hearth-feast'), pantry, 90, 90)).toMatchObject({ stamina: 100, strength: 100 });
    expect(applyRecipe(recipe('veggie-stew'), empty, 50, 50)).toBeNull();
  });
});

describe('Stage 1 progression, lean-to sleep swap & Stage 2 readiness', () => {
  it('caps Stage 1 upgrades, unlocks Water Barrel T1–T2 + T3–T4 Shelter/Firepit in Stage 2, and defers slot stations to Stage 3', () => {
    const shelter = TERRACE_STATIONS.find((s) => s.id === 'shelter')!;
    const firepit = TERRACE_STATIONS.find((s) => s.id === 'firepit')!;
    const barrel = TERRACE_STATIONS.find((s) => s.id === 'barrel')!;
    const slotStations = TERRACE_STATIONS.filter((s) => Boolean(s.assignableId));

    expect(nextUnlockedStationTier(shelter, 0, 1)?.name).toBe('Ground Tarp');
    expect(nextUnlockedStationTier(shelter, 1, 1)?.name).toBe('Patched Cloth Lean-to');
    expect(nextUnlockedStationTier(shelter, 2, 1)).toBeNull();
    expect(nextUnlockedStationTier(shelter, 2, 2)?.name).toBe('Timber Shelter');
    expect(nextUnlockedStationTier(shelter, 3, 2)?.tier).toBe(4);

    expect(nextUnlockedStationTier(firepit, 1, 1)?.name).toBe('Stacked Logs');
    expect(nextUnlockedStationTier(firepit, 2, 1)).toBeNull();
    expect(nextUnlockedStationTier(firepit, 2, 2)?.name).toBe('Stone-Ring Hearth');
    expect(nextUnlockedStationTier(firepit, 3, 2)?.name).toBe('Sheltered Hearth');

    /* Rainwater Barrel sits on its dedicated Stage 2 stairwell corner spot (T1–T2 in Stage 2, T3 in Stage 3) */
    expect(barrel.hotspotId).toBe('rain-barrel');
    expect(barrel.assignableId).toBeUndefined();
    expect(isStationUnlockedForStage(barrel, 1)).toBe(false);
    expect(isStationUnlockedForStage(barrel, 2)).toBe(true);
    expect(nextUnlockedStationTier(barrel, 0, 1)).toBeNull();
    expect(nextUnlockedStationTier(barrel, 0, 2)?.name).toBe('Bucket Catch');
    expect(nextUnlockedStationTier(barrel, 1, 2)?.name).toBe('Covered Barrel');
    expect(nextUnlockedStationTier(barrel, 2, 2)).toBeNull();
    expect(nextUnlockedStationTier(barrel, 2, 3)?.tier).toBe(3);
    expect(barrel.tiers.map((t) => t.propScale)).toEqual([0.111, 0.135, 0.164]);
    const barrelSpot = terraceScene.hotspots.find((h) => h.id === 'rain-barrel')!;
    expect(barrelSpot.position).toEqual({ x: 0.918, y: 0.848 });
    const barrelStandX = barrelSpot.position.x + (barrelSpot.standOffset?.dx ?? 0);
    const barrelStandY = barrelSpot.position.y + (barrelSpot.standOffset?.dy ?? 0);
    expect(barrelStandX).toBeGreaterThanOrEqual(terraceScene.walkableArea.xMin);
    expect(barrelStandX).toBeLessThanOrEqual(terraceScene.walkableArea.xMax);
    expect(barrelStandY).toBeGreaterThanOrEqual(terraceScene.walkableArea.yMin);
    expect(barrelStandY).toBeLessThanOrEqual(terraceScene.walkableArea.yMax);

    /* Herb Plantation & Cooking Grill unlock as dedicated Stage 3 spots; Sewing Kit defers to Stage 4 */
    const planter = TERRACE_STATIONS.find((s) => s.id === 'planter')!;
    const grill = TERRACE_STATIONS.find((s) => s.id === 'grill')!;
    expect(planter.hotspotId).toBe('herb-planter');
    expect(planter.assignableId).toBeUndefined();
    expect(isStationUnlockedForStage(planter, 2)).toBe(false);
    expect(isStationUnlockedForStage(planter, 3)).toBe(true);
    expect(planter.tiers.map((t) => t.propScale)).toEqual([0.092, 0.128, 0.152]);
    const planterSpot = terraceScene.hotspots.find((h) => h.id === 'herb-planter')!;
    expect(planterSpot.position).toEqual({ x: 0.308, y: 0.615 });
    const planterStandX = planterSpot.position.x + (planterSpot.standOffset?.dx ?? 0);
    const planterStandY = planterSpot.position.y + (planterSpot.standOffset?.dy ?? 0);
    expect(planterStandX).toBeGreaterThanOrEqual(terraceScene.walkableArea.xMin);
    expect(planterStandX).toBeLessThanOrEqual(terraceScene.walkableArea.xMax);
    expect(planterStandY).toBeGreaterThanOrEqual(terraceScene.walkableArea.yMin);
    expect(planterStandY).toBeLessThanOrEqual(terraceScene.walkableArea.yMax);

    expect(grill.hotspotId).toBe('cooking-grill');
    expect(grill.assignableId).toBeUndefined();
    expect(isStationUnlockedForStage(grill, 2)).toBe(false);
    expect(isStationUnlockedForStage(grill, 3)).toBe(true);
    expect(nextUnlockedStationTier(grill, 2, 3)?.name).toBe('Grill Counter');
    expect(nextUnlockedStationTier(grill, 3, 3)).toBeNull();
    expect(nextUnlockedStationTier(grill, 3, 4)?.name).toBe('Hearth Kitchen');
    expect(grill.tiers.map((t) => t.propScale)).toEqual([0.088, 0.126, 0.146, 0.172]);
    const grillSpot = terraceScene.hotspots.find((h) => h.id === 'cooking-grill')!;
    expect(grillSpot.position).toEqual({ x: 0.722, y: 0.595 });
    const grillStandX = grillSpot.position.x + (grillSpot.standOffset?.dx ?? 0);
    const grillStandY = grillSpot.position.y + (grillSpot.standOffset?.dy ?? 0);
    expect(grillStandX).toBeGreaterThanOrEqual(terraceScene.walkableArea.xMin);
    expect(grillStandX).toBeLessThan(0.79);
    expect(grillStandY).toBeGreaterThanOrEqual(terraceScene.walkableArea.yMin);
    expect(grillStandY).toBeLessThanOrEqual(terraceScene.walkableArea.yMax);

    const workbench = TERRACE_STATIONS.find((s) => s.id === 'workbench')!;
    expect(workbench.hotspotId).toBe('workbench');
    expect(isStationUnlockedForStage(workbench, 3)).toBe(false);
    expect(isStationUnlockedForStage(workbench, 4)).toBe(true);
    expect(nextUnlockedStationTier(workbench, 0, 3)).toBeNull();
    expect(nextUnlockedStationTier(workbench, 0, 4)?.name).toBe('Single-Crate Scrap Spot');
    expect(workbench.tiers.map((t) => t.name)).toEqual([
      'Single-Crate Scrap Spot',
      'Two-Crate Plank Bench',
      'Salvaged Tool Table',
      "Tinker's Workbench",
    ]);

    expect(slotStations.map((s) => s.id)).toEqual(['sewing']);
    for (const s of slotStations) {
      expect(isStationUnlockedForStage(s, 2)).toBe(false);
      expect(isStationUnlockedForStage(s, 3)).toBe(false);
      expect(isStationUnlockedForStage(s, 4)).toBe(true);
      expect(isTierUnlockedForStage(s, s.tiers[0], 3)).toBe(false);
      expect(isTierUnlockedForStage(s, s.tiers[0], 4)).toBe(true);
    }
  });

  it('provides pixel-aligned sleep swap textures and taller-than-traveler scale for Patched Cloth Lean-to', () => {
    const shelter = TERRACE_STATIONS.find((s) => s.id === 'shelter')!;
    const leanto = stationTierConfig(shelter, 2)!;
    expect(leanto.name).toBe('Patched Cloth Lean-to');
    expect(leanto.propScale).toBeGreaterThan(0.22);
    expect(leanto.sleepSprite?.male).toContain('prop-s1-leanto-sleep-male.webp');
    expect(leanto.sleepSprite?.female).toContain('prop-s1-leanto-sleep-female.webp');
  });

  it('requires Lean-to, T2 Firepit, all weeds & cardboard boxes cleared, and cost for Stage 1 -> Stage 2', () => {
    const baseSpawns = {
      'crate-1': { x: 0.6, y: 0.8, variant: 'woodcrate-1' as const, scale: 1, flipX: false },
      'crate-2': { x: 0.72, y: 0.82, variant: 'woodcrate-2' as const, scale: 1, flipX: false },
      'cardboard-1': { x: 0.44, y: 0.84, variant: 'cardboard-1' as const, scale: 1, flipX: false },
      'weeds-1': { x: 0.35, y: 0.84, variant: 'weeds-1' as const, scale: 1, flipX: false },
    };
    const readyCost = { ...pantry, ...TERRACE_STAGE_2_COST };

    /* Missing shelter, firepit, weeds & cardboard */
    expect(
      canUpgradeTerraceStage(
        { terraceStage: 1, shelterTier: 1, firepitTier: 1, spawns: baseSpawns, clearedWeeds: [], searchedBoxes: [] },
        readyCost,
      ),
    ).toBe(false);

    /* Cardboard searched but NOT yet cleaned still blocks Stage 2 */
    expect(
      canUpgradeTerraceStage(
        { terraceStage: 1, shelterTier: 2, firepitTier: 2, spawns: baseSpawns, clearedWeeds: ['weeds-1'], searchedBoxes: ['cardboard-1'] },
        readyCost,
      ),
    ).toBe(false);

    /* Cardboard cleaned & weeds cleared (even with permanent wood crates present!) + materials ready -> true */
    const cleanedSpawns = {
      'crate-1': baseSpawns['crate-1'],
      'crate-2': baseSpawns['crate-2'],
      'weeds-1': baseSpawns['weeds-1'],
    };
    const readyInput = {
      terraceStage: 1 as const,
      shelterTier: 2,
      firepitTier: 2,
      spawns: cleanedSpawns,
      clearedWeeds: ['weeds-1'],
      searchedBoxes: [],
    };
    expect(canUpgradeTerraceStage(readyInput, readyCost)).toBe(true);
    expect(terraceStage2Checklist(readyInput, readyCost).every((i) => i.done)).toBe(true);
    expect(canUpgradeTerraceStage(readyInput, empty)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyInput, terraceStage: 2 }, readyCost)).toBe(false);
  });

  it('requires Stage 2 station caps, Floor 1–2 non-Axe completion, Day 5+, clean courtyard, and cost for Stage 2 -> Stage 3', () => {
    expect(STAGE_3_REQUIRED_FLOOR_SPOTS).toEqual([
      'f1-apt-1a',
      'f1-apt-1b',
      'f1-side-door',
      'f2-cupboard',
      'f2-room-2a',
      'f2-door-2b',
    ]);
    const cleanSpawns = {
      'crate-1': { x: 0.6, y: 0.8, variant: 'woodcrate-1' as const, scale: 1, flipX: false },
      'crate-2': { x: 0.72, y: 0.82, variant: 'woodcrate-2' as const, scale: 1, flipX: false },
      'weeds-1': { x: 0.35, y: 0.84, variant: 'weeds-1' as const, scale: 1, flipX: false },
    };
    const stage3Cost = { ...empty, ...TERRACE_STAGE_3_COST };
    const readyStage2 = {
      terraceStage: 2 as const,
      shelterTier: 4,
      firepitTier: 4,
      barrelTier: 2,
      day: 5,
      completedEverSpots: [...STAGE_3_REQUIRED_FLOOR_SPOTS],
      spawns: cleanSpawns,
      clearedWeeds: ['weeds-1'],
      searchedBoxes: [],
    };

    expect(canUpgradeTerraceStage(readyStage2, stage3Cost)).toBe(true);
    expect(terraceStageChecklist(readyStage2, stage3Cost).every((i) => i.done)).toBe(true);

    /* Each individual requirement independently blocks Stage 3 */
    expect(canUpgradeTerraceStage({ ...readyStage2, shelterTier: 3 }, stage3Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage2, firepitTier: 3 }, stage3Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage2, barrelTier: 1 }, stage3Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage2, day: 4 }, stage3Cost)).toBe(false);
    expect(
      canUpgradeTerraceStage(
        { ...readyStage2, completedEverSpots: STAGE_3_REQUIRED_FLOOR_SPOTS.slice(0, 5) },
        stage3Cost,
      ),
    ).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage2, clearedWeeds: [] }, stage3Cost)).toBe(false);
    expect(
      canUpgradeTerraceStage(
        {
          ...readyStage2,
          spawns: {
            ...cleanSpawns,
            'cardboard-1': { x: 0.44, y: 0.84, variant: 'cardboard-1' as const, scale: 1, flipX: false },
          },
        },
        stage3Cost,
      ),
    ).toBe(false);
    expect(canUpgradeTerraceStage(readyStage2, empty)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage2, terraceStage: 3 }, stage3Cost)).toBe(false);

    /* Checklist surfaces 🧵 Cloth icon cleanly for Stage 3 restoration cost */
    const matItem = terraceStage3Checklist(readyStage2, empty).find((i) => i.id === 'materials');
    expect(matItem?.label).toContain('🧵');
    expect(matItem?.detail).toContain('🧵');
  });

  it('requires Stage 3 station caps, Floor 1–3 non-Axe completion, Day 10+, clean courtyard, and cost for Stage 3 -> Stage 4', () => {
    expect(STAGE_4_REQUIRED_FLOOR_SPOTS).toEqual([
      ...STAGE_3_REQUIRED_FLOOR_SPOTS,
      'f3-broken-door',
      'f3-room-3a',
      'f3-room-3b',
      'f3-fusebox',
      'f3-door-3c',
      'f3-locker',
    ]);
    expect(nextTerraceStageCost(3)).toEqual(TERRACE_STAGE_4_COST);
    expect(nextTerraceStageCost(4)).toBeNull();

    const cleanSpawns = {
      'crate-1': { x: 0.6, y: 0.8, variant: 'woodcrate-1' as const, scale: 1, flipX: false },
      'crate-2': { x: 0.72, y: 0.82, variant: 'woodcrate-2' as const, scale: 1, flipX: false },
      'weeds-1': { x: 0.35, y: 0.84, variant: 'weeds-1' as const, scale: 1, flipX: false },
    };
    const stage4Cost = { ...empty, ...TERRACE_STAGE_4_COST };
    const readyStage3 = {
      terraceStage: 3 as const,
      shelterTier: 4,
      firepitTier: 4,
      barrelTier: 3,
      planterTier: 3,
      grillTier: 3,
      day: 10,
      completedEverSpots: [...STAGE_4_REQUIRED_FLOOR_SPOTS],
      spawns: cleanSpawns,
      clearedWeeds: ['weeds-1'],
      searchedBoxes: [],
    };

    expect(canUpgradeTerraceStage(readyStage3, stage4Cost)).toBe(true);
    expect(terraceStageChecklist(readyStage3, stage4Cost).every((i) => i.done)).toBe(true);

    /* Each condition independently blocks Stage 4 */
    expect(canUpgradeTerraceStage({ ...readyStage3, shelterTier: 3 }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, firepitTier: 3 }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, barrelTier: 2 }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, planterTier: 2 }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, grillTier: 2 }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, day: 9 }, stage4Cost)).toBe(false);
    expect(
      canUpgradeTerraceStage(
        { ...readyStage3, completedEverSpots: STAGE_4_REQUIRED_FLOOR_SPOTS.slice(0, -1) },
        stage4Cost,
      ),
    ).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, clearedWeeds: [] }, stage4Cost)).toBe(false);
    expect(canUpgradeTerraceStage(readyStage3, empty)).toBe(false);
    expect(canUpgradeTerraceStage({ ...readyStage3, terraceStage: 4 }, stage4Cost)).toBe(false);

    const matItem = terraceStage4Checklist(readyStage3, empty).find((i) => i.id === 'materials');
    expect(matItem?.label).toContain('🪵');
    expect(matItem?.label).toContain('🪨');
    expect(matItem?.label).toContain('🔩');
    expect(matItem?.label).toContain('🧵');
  });

  it('separates daytime reading rest (`read`) from night sleep (`sleep`) and registers reading sprites', () => {
    expect(shelterRestPose('day')).toBe('read');
    expect(shelterRestPose('dusk')).toBe('read');
    expect(shelterRestPose('night')).toBe('sleep');
    expect(travelerSpriteSrc('male', 'read')).toContain('male-read.webp');
    expect(travelerSpriteSrc('female', 'read')).toContain('female-read.webp');
  });

  it('renders zero ground drop shadow on flat ground props and soft shadows on standing props', () => {
    expect(shouldRenderGroundShadow({ type: 'weeds' }, 0)).toBe(false);
    expect(shouldRenderGroundShadow({ type: 'sleep', station: 'shelter' }, 1)).toBe(false);
    expect(shouldRenderGroundShadow({ type: 'firepit', station: 'firepit' }, 1)).toBe(false);

    expect(shouldRenderGroundShadow({ type: 'sleep', station: 'shelter' }, 2)).toBe(true);
    expect(shouldRenderGroundShadow({ type: 'firepit', station: 'firepit' }, 2)).toBe(true);
    expect(shouldRenderGroundShadow({ type: 'searchable' }, 0)).toBe(true);
    expect(TERRACE_SHELTER_SPOTS.map((s) => s.id)).toEqual([
      'shelter-back-left',
      'shelter-back-center',
      'shelter-front-left',
    ]);
  });
});
