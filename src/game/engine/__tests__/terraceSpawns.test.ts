import { describe, expect, it } from 'vitest';
import {
  MAX_CARDBOARD,
  WEEDS_REGROWN,
  boxZoneIndex,
  builtStationExclusions,
  findSpawnProblems,
  generateTerraceSpawns,
  regrowTerraceSpawns,
  repairTerraceSpawns,
  seededRng,
  weedSocketIndex,
} from '../terraceSpawns.ts';
import {
  DEFAULT_SHELTER_SLOT_ID,
  DEFAULT_TERRACE_SPAWNS,
  FRESH_CRATE_VARIANTS,
  TERRACE_BOX_IDS,
  TERRACE_BOX_ZONES,
  TERRACE_CARDBOARD_IDS,
  TERRACE_CRATE_IDS,
  TERRACE_SPAWN_RULES,
  TERRACE_STAGE2_SPAWN_RULES,
  TERRACE_STAGE3_SPAWN_RULES,
  TERRACE_STATIONS,
  TERRACE_WEED_IDS,
  TERRACE_WEED_SOCKETS,
  WIND_CARDBOARD_VARIANTS,
  depthScale,
  isBoxVariant,
  isCrateVariant,
  shelterSpotConfig,
  terraceScene,
  type TerraceSpawns,
} from '../../data/scenes/terrace.ts';

const SEEDS = Array.from({ length: 250 }, (_, i) => i * 7919 + 1);

describe('generateTerraceSpawns', () => {
  it('always places both crates and 1–2 cartons in the 4 box zones and 6 weeds on distinct exact sockets', () => {
    for (const seed of SEEDS) {
      const spawns = generateTerraceSpawns(seed);
      expect(findSpawnProblems(spawns), `seed ${seed}`).toEqual([]);
      for (const id of TERRACE_BOX_IDS) {
        const s = spawns[id];
        if (!s) continue;
        expect(boxZoneIndex(s), `${id} seed ${seed}`).toBeGreaterThanOrEqual(0);
      }
      const usedSockets = TERRACE_WEED_IDS.map((id) => weedSocketIndex(spawns[id]));
      for (const idx of usedSockets) expect(idx, `seed ${seed}`).toBeGreaterThanOrEqual(0);
      expect(new Set(usedSockets).size, `seed ${seed}`).toBe(TERRACE_WEED_IDS.length);
    }
  });

  it('starts with 2 distinct wooden crates from the 3 variants, 1–2 fresh cardboard cartons and each weed sprite twice, gently varied in size', () => {
    const cartonCounts = new Set<number>();
    const seenCrateVariants = new Set<string>();
    for (const seed of SEEDS.slice(0, 80)) {
      const spawns = generateTerraceSpawns(seed);
      const crates = TERRACE_CRATE_IDS.map((id) => spawns[id].variant).sort();
      const cartons = TERRACE_CARDBOARD_IDS.filter((id) => spawns[id]).map((id) => spawns[id].variant);
      const weeds = TERRACE_WEED_IDS.map((id) => spawns[id].variant).sort();
      expect(crates).toHaveLength(2);
      expect(new Set(crates).size).toBe(2);
      expect(crates.every(isCrateVariant)).toBe(true);
      for (const v of crates) {
        expect(FRESH_CRATE_VARIANTS).toContain(v);
        seenCrateVariants.add(v);
      }
      cartonCounts.add(cartons.length);
      expect(cartons.length).toBeGreaterThanOrEqual(1);
      expect(cartons.length).toBeLessThanOrEqual(2);
      for (const v of cartons) expect(WIND_CARDBOARD_VARIANTS).toContain(v);
      expect(new Set(cartons).size).toBe(cartons.length);
      expect(weeds).toEqual(['weeds-1', 'weeds-1', 'weeds-2', 'weeds-2', 'weeds-3', 'weeds-3']);
      for (const s of Object.values(spawns)) {
        expect(s.scale).toBeGreaterThanOrEqual(0.92);
        expect(s.scale).toBeLessThanOrEqual(1.08);
      }
    }
    expect([...cartonCounts].sort()).toEqual([1, 2]);
    expect(seenCrateVariants.size).toBe(FRESH_CRATE_VARIANTS.length);
  });

  it('is deterministic per seed and varies between runs', () => {
    expect(generateTerraceSpawns(123)).toEqual(generateTerraceSpawns(123));
    const layouts = new Set(SEEDS.slice(0, 20).map((seed) => JSON.stringify(generateTerraceSpawns(seed))));
    expect(layouts.size).toBe(20);
  });

  it('keeps every box and weed clear of Stage 1 fixed stations and stand spots', () => {
    const { aspect } = TERRACE_SPAWN_RULES;
    const firepit = TERRACE_STATIONS.find((s) => s.id === 'firepit')!;
    const firepitPos = terraceScene.hotspots.find((h) => h.id === firepit.hotspotId)!.position;
    const firepitStand = firepit.buildStandOffset ?? { dx: 0, dy: 0 };
    const primaryShelter = shelterSpotConfig(DEFAULT_SHELTER_SLOT_ID);
    const anchors = [
      firepitPos,
      { x: firepitPos.x + firepitStand.dx, y: firepitPos.y + firepitStand.dy },
      primaryShelter.position,
      {
        x: primaryShelter.position.x + primaryShelter.restOffset.dx,
        y: primaryShelter.position.y + primaryShelter.restOffset.dy,
      },
    ];
    for (const seed of SEEDS) {
      for (const s of Object.values(generateTerraceSpawns(seed))) {
        for (const a of anchors) {
          expect(Math.hypot((s.x - a.x) * aspect, s.y - a.y), `seed ${seed}`).toBeGreaterThan(0.05);
        }
      }
    }
  });

  it('defines the exact 13 Stage 1 weed sockets and 4 box/crate rectangular zones cleanly', () => {
    expect(TERRACE_WEED_SOCKETS).toHaveLength(13);
    for (const socket of TERRACE_WEED_SOCKETS) {
      expect(socket.x).toBeGreaterThanOrEqual(0.2);
      expect(socket.x).toBeLessThanOrEqual(0.95);
      expect(socket.y).toBeGreaterThanOrEqual(0.49);
      expect(socket.y).toBeLessThanOrEqual(0.85);
    }
    expect(TERRACE_BOX_ZONES).toHaveLength(4);
    for (const z of TERRACE_BOX_ZONES) {
      expect(z.xMin).toBeLessThan(z.xMax);
      expect(z.yMin).toBeLessThan(z.yMax);
    }
  });

  it('distributes boxes across all 4 zones and exercises all 13 weed sockets across seeds', () => {
    const seenZones = new Set<number>();
    const seenSockets = new Set<number>();
    for (const seed of SEEDS) {
      const spawns = generateTerraceSpawns(seed);
      for (const id of TERRACE_BOX_IDS) {
        if (spawns[id]) seenZones.add(boxZoneIndex(spawns[id]));
      }
      for (const id of TERRACE_WEED_IDS) {
        seenSockets.add(weedSocketIndex(spawns[id]));
      }
    }
    expect(seenZones.size).toBe(4);
    expect(seenSockets.size).toBe(13);
  });

  it('provides a monotonic perspective depthScale(y) from ~0.76 at y=0.50 to ~1.10 at y=0.92', () => {
    expect(depthScale(0.5)).toBeCloseTo(0.76, 4);
    expect(depthScale(0.92)).toBeCloseTo(1.1, 4);
    expect(depthScale(0.3)).toBeCloseTo(0.76, 4);
    expect(depthScale(1.0)).toBeCloseTo(1.1, 4);
    let prev = depthScale(0.5);
    for (let y = 0.54; y <= 0.92; y += 0.04) {
      const cur = depthScale(y);
      expect(cur).toBeGreaterThan(prev);
      prev = cur;
    }
  });

  it('keeps the hand-placed default layout valid around the composed stations', () => {
    expect(findSpawnProblems(DEFAULT_TERRACE_SPAWNS)).toEqual([]);
  });

  it('flags crowded, off-socket, or out-of-zone layouts', () => {
    const spawns = generateTerraceSpawns(5);
    const crowded = { ...spawns, 'weeds-1': { ...spawns['weeds-2'] } };
    const offFloor = { ...spawns, 'crate-2': { ...spawns['crate-2'], x: 0.97, y: 0.4 } };
    const offSocket = { ...spawns, 'weeds-3': { ...spawns['weeds-3'], x: 0.51, y: 0.72 } };
    expect(findSpawnProblems(crowded)).toContain('weeds-1 crowds weeds-2');
    expect(findSpawnProblems(offFloor)).toContain('crate-2 overlaps scenery or leaves the floor');
    expect(findSpawnProblems(offSocket)).toContain('weeds-3 overlaps scenery or leaves the floor');
    const noCrate = { ...spawns };
    delete noCrate['crate-1'];
    expect(findSpawnProblems(noCrate)).toContain('crate-1 is missing');
  });
});

describe('repairTerraceSpawns', () => {
  it('leaves a valid layout untouched', () => {
    const spawns = generateTerraceSpawns(11);
    expect(repairTerraceSpawns(spawns, seededRng(1))).toBe(spawns);
  });

  it('moves only the props that are off-socket or invalid, keeping their art', () => {
    const spawns = generateTerraceSpawns(11);
    /* Off-socket weed coordinate from an older save gets snapped into an unused Stage 1 socket */
    const stale = { ...spawns, 'weeds-2': { ...spawns['weeds-2'], x: 0.5, y: 0.7 } };
    const fixed = repairTerraceSpawns(stale, seededRng(2));
    expect(findSpawnProblems(fixed)).toEqual([]);
    expect(fixed['weeds-2']).not.toEqual(stale['weeds-2']);
    expect(weedSocketIndex(fixed['weeds-2'])).toBeGreaterThanOrEqual(0);
    expect(fixed['weeds-2']).toMatchObject({ variant: spawns['weeds-2'].variant, scale: spawns['weeds-2'].scale });
    for (const id of [...TERRACE_BOX_IDS, ...TERRACE_WEED_IDS].filter((id) => id !== 'weeds-2' && spawns[id])) {
      expect(fixed[id]).toEqual(spawns[id]);
    }
  });
});

describe('regrowTerraceSpawns', () => {
  /** A generated rooftop with some weeds cleared and some cartons carried off (no spawn = gone) */
  const rooftop = (seed: number, clearedWeeds: string[], goneCartons: string[] = [], searchedCrates: string[] = []) => {
    const spawns = generateTerraceSpawns(seed);
    for (const id of goneCartons) delete spawns[id];
    return { spawns, clearedWeeds, searchedBoxes: searchedCrates, fireLit: true };
  };
  const cartonsOn = (spawns: Record<string, unknown>) => TERRACE_CARDBOARD_IDS.filter((id) => spawns[id]);
  const ALL_WEEDS = [...TERRACE_WEED_IDS];

  it('rain regrows 2–3 cleared weeds exclusively on unused exact sockets and never any box', () => {
    const counts = new Set<number>();
    for (const seed of SEEDS) {
      const before = rooftop(seed, ['weeds-1', 'weeds-2', 'weeds-4', 'weeds-6'], [...TERRACE_CARDBOARD_IDS]);
      const { state, regrownWeeds, refreshedBoxes } = regrowTerraceSpawns(before, 'rain', seededRng(seed));
      counts.add(regrownWeeds.length);
      expect(regrownWeeds.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(regrownWeeds.length).toBeLessThanOrEqual(3);
      expect(refreshedBoxes).toEqual([]);
      expect(cartonsOn(state.spawns!)).toEqual([]);
      expect(state.clearedWeeds).toEqual(before.clearedWeeds.filter((id) => !regrownWeeds.includes(id)));
      expect(state.fireLit).toBe(true);
      for (const id of regrownWeeds) {
        expect(state.spawns![id]).not.toEqual(before.spawns[id]);
        expect(weedSocketIndex(state.spawns![id])).toBeGreaterThanOrEqual(0);
        expect(isBoxVariant(state.spawns![id].variant)).toBe(false);
      }
      for (const id of Object.keys(before.spawns).filter((id) => !regrownWeeds.includes(id))) {
        expect(state.spawns![id]).toEqual(before.spawns[id]);
      }
      expect(findSpawnProblems(state.spawns!), `seed ${seed}`).toEqual([]);
    }
    expect([...counts].sort()).toEqual([2, 3]);
    /* Never more than were cleared */
    expect(regrowTerraceSpawns(rooftop(4, ['weeds-5']), 'rain', seededRng(9)).regrownWeeds).toEqual(['weeds-5']);
  });

  it('wind blows in 1–2 cardboard-only cartons strictly inside the 4 box zones and regrows no weeds', () => {
    const counts = new Set<number>();
    for (const seed of SEEDS) {
      const before = rooftop(seed, [...ALL_WEEDS], [...TERRACE_CARDBOARD_IDS], ['crate-1']);
      const { state, regrownWeeds, refreshedBoxes } = regrowTerraceSpawns(before, 'wind', seededRng(seed));
      counts.add(refreshedBoxes.length);
      expect(regrownWeeds).toEqual([]);
      expect(state.clearedWeeds).toEqual(ALL_WEEDS);
      expect(refreshedBoxes.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(refreshedBoxes.length).toBeLessThanOrEqual(2);
      for (const id of refreshedBoxes) {
        expect(TERRACE_CARDBOARD_IDS as readonly string[]).toContain(id);
        expect(WIND_CARDBOARD_VARIANTS).toContain(state.spawns![id].variant);
        expect(boxZoneIndex(state.spawns![id]), `seed ${seed} ${id}`).toBeGreaterThanOrEqual(0);
      }
      /* Wooden crates (even an opened one) never move or change */
      for (const id of TERRACE_CRATE_IDS) expect(state.spawns![id]).toEqual(before.spawns[id]);
      expect(state.searchedBoxes).toEqual(['crate-1']);
      expect(findSpawnProblems(state.spawns!), `seed ${seed}`).toEqual([]);
    }
    expect([...counts].sort()).toEqual([1, 2]);
  });

  it('wind never pushes past 3 cartons on the roof', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      /* Windy nights in a row with nobody searching: cartons pile up to the cap, then stop */
      const rng = seededRng(seed);
      let state = rooftop(seed, [], [...TERRACE_CARDBOARD_IDS]);
      for (let night = 0; night < 4; night++) {
        const before = cartonsOn(state.spawns!).length;
        const out = regrowTerraceSpawns(state, 'wind', rng);
        state = out.state;
        expect(out.refreshedBoxes.length).toBeLessThanOrEqual(MAX_CARDBOARD - before);
        expect(cartonsOn(state.spawns!).length).toBeLessThanOrEqual(MAX_CARDBOARD);
        expect(findSpawnProblems(state.spawns!)).toEqual([]);
      }
      expect(cartonsOn(state.spawns!).length, `seed ${seed}`).toBe(MAX_CARDBOARD);
      expect(regrowTerraceSpawns(state, 'wind', rng).refreshedBoxes).toEqual([]);
    }
  });

  it('a clear morning regrows exactly 1 cleared weed patch and no boxes', () => {
    for (const seed of SEEDS.slice(0, 100)) {
      const before = rooftop(seed, ['weeds-1', 'weeds-2', 'weeds-3'], [...TERRACE_CARDBOARD_IDS]);
      const { state, regrownWeeds, refreshedBoxes } = regrowTerraceSpawns(before, 'clear', seededRng(seed));
      expect(regrownWeeds).toHaveLength(1);
      expect(refreshedBoxes).toEqual([]);
      expect(findSpawnProblems(state.spawns!)).toEqual([]);
    }
    const full = rooftop(4, []);
    const untouched = regrowTerraceSpawns(full, 'clear', seededRng(9));
    expect(untouched.state).toBe(full);
    expect(untouched.regrownWeeds).toEqual([]);
    expect(untouched.refreshedBoxes).toEqual([]);
  });

  it('is deterministic for the same seed and weather', () => {
    const before = rooftop(21, ['weeds-1', 'weeds-2', 'weeds-4'], ['cardboard-1', 'cardboard-2', 'cardboard-3']);
    for (const weather of ['clear', 'rain', 'wind'] as const) {
      expect(regrowTerraceSpawns(before, weather, seededRng(77))).toEqual(regrowTerraceSpawns(before, weather, seededRng(77)));
    }
  });

  it('starts from the hand-placed layout for older rooftops without a saved layout', () => {
    const { state, regrownWeeds } = regrowTerraceSpawns(
      { spawns: null, clearedWeeds: ['weeds-2'], searchedBoxes: [] },
      'rain',
      seededRng(3),
    );
    expect(regrownWeeds).toEqual(['weeds-2']);
    expect(findSpawnProblems(state.spawns!)).toEqual([]);
    expect(state.spawns!['crate-1']).toEqual(DEFAULT_TERRACE_SPAWNS['crate-1']);
  });

  it('keeps the rooftop valid within its caps across 40 mixed-weather, cleared-out nights', () => {
    const rng = seededRng(2026);
    let state = rooftop(99, []);
    for (let day = 2; day <= 41; day++) {
      /* The traveler clears every weed, opens both crates and carries off every carton each day */
      const spawns = { ...state.spawns! };
      for (const id of TERRACE_CARDBOARD_IDS) delete spawns[id];
      state = { ...state, spawns, clearedWeeds: [...ALL_WEEDS], searchedBoxes: [...TERRACE_CRATE_IDS] };
      const weather = (['clear', 'rain', 'wind'] as const)[day % 3];
      const out = regrowTerraceSpawns(state, weather, rng);
      state = out.state;
      const { min, max } = WEEDS_REGROWN[weather];
      expect(out.regrownWeeds.length).toBeGreaterThanOrEqual(min);
      expect(out.regrownWeeds.length).toBeLessThanOrEqual(max);
      if (weather === 'wind') expect(out.refreshedBoxes.length).toBeGreaterThanOrEqual(1);
      else expect(out.refreshedBoxes).toEqual([]);
      expect(cartonsOn(state.spawns!).length).toBeLessThanOrEqual(MAX_CARDBOARD);
      for (const id of [...TERRACE_CRATE_IDS, ...TERRACE_WEED_IDS]) expect(state.spawns![id]).toBeDefined();
      expect(state.searchedBoxes).toEqual([...TERRACE_CRATE_IDS]);
      expect(findSpawnProblems(state.spawns!), `day ${day}`).toEqual([]);
    }
  });
});

describe('Stage 2 open-courtyard spawns', () => {
  const aspectDist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot((a.x - b.x) * TERRACE_STAGE2_SPAWN_RULES.aspect, a.y - b.y);

  it('scatters crates, cartons, and weeds freely across open Stage 2 courtyard without crowding stations', () => {
    let offSocketCount = 0;
    for (const seed of SEEDS.slice(0, 80)) {
      const spawns = generateTerraceSpawns(seed, 2);
      expect(findSpawnProblems(spawns, 2), `seed ${seed}`).toEqual([]);

      const entries = Object.entries(spawns);
      for (const [id, spawn] of entries) {
        const { bounds, noSpawn, keepClear } = TERRACE_STAGE2_SPAWN_RULES;
        expect(spawn.x, `seed ${seed} ${id}`).toBeGreaterThanOrEqual(bounds.xMin);
        expect(spawn.x).toBeLessThanOrEqual(bounds.xMax);
        expect(spawn.y).toBeGreaterThanOrEqual(bounds.yMin);
        expect(spawn.y).toBeLessThanOrEqual(bounds.yMax);
        for (const n of noSpawn) {
          expect(
            spawn.x >= n.xMin && spawn.x <= n.xMax && spawn.y >= n.yMin && spawn.y <= n.yMax,
            `seed ${seed} ${id} inside noSpawn`,
          ).toBe(false);
        }
        for (const c of keepClear) {
          expect(aspectDist(spawn, c), `seed ${seed} ${id} inside keepClear`).toBeGreaterThanOrEqual(c.r);
        }
        if (id.startsWith('weeds-') && weedSocketIndex(spawn) === -1) offSocketCount++;
      }

      /* Anti-clumping separation across open Stage 2 props */
      const vals = entries.map(([, s]) => s);
      for (let i = 0; i < vals.length; i++) {
        for (let j = i + 1; j < vals.length; j++) {
          expect(aspectDist(vals[i], vals[j]), `seed ${seed} ${i}-${j}`).toBeGreaterThanOrEqual(
            TERRACE_STAGE2_SPAWN_RULES.minDist - 1e-6,
          );
        }
      }
    }
    expect(offSocketCount).toBeGreaterThan(200);
  });

  it('repairs and regrows Stage 2 weeds and cartons cleanly across weather without clumping', () => {
    const spawns = generateTerraceSpawns(24, 2);
    const crowded = { ...spawns, 'weeds-1': { ...spawns['weeds-2'] } };
    const repaired = repairTerraceSpawns(crowded, seededRng(9), 2);
    expect(findSpawnProblems(repaired, 2)).toEqual([]);

    for (const weather of ['rain', 'wind', 'clear'] as const) {
      const before = {
        spawns: (() => {
          const s = generateTerraceSpawns(31, 2);
          delete s['cardboard-1'];
          delete s['cardboard-2'];
          return s;
        })(),
        clearedWeeds: ['weeds-1', 'weeds-3', 'weeds-5'],
        searchedBoxes: ['crate-1'],
        fireLit: true,
        terraceStage: 2 as const,
      };
      const out = regrowTerraceSpawns(before, weather, seededRng(77));
      expect(findSpawnProblems(out.state.spawns!, 2), weather).toEqual([]);
    }
  });
});

describe('Stage 3 open-courtyard spawns', () => {
  const aspectDist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot((a.x - b.x) * TERRACE_STAGE3_SPAWN_RULES.aspect, a.y - b.y);

  it('keeps Stage 3 generated & regrown weeds/boxes clear of Herb Plantation and Cooking Grill', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const spawns = generateTerraceSpawns(seed, 3);
      expect(findSpawnProblems(spawns, 3), `seed ${seed}`).toEqual([]);
      for (const [id, spawn] of Object.entries(spawns)) {
        for (const c of TERRACE_STAGE3_SPAWN_RULES.keepClear) {
          expect(aspectDist(spawn, c), `seed ${seed} ${id}`).toBeGreaterThanOrEqual(c.r);
        }
      }
    }

    const overlapsPlanter = {
      ...generateTerraceSpawns(12, 2),
      'crate-1': { x: 0.308, y: 0.615, variant: 'woodcrate-1' as const, scale: 1, flipX: false },
      'crate-2': { x: 0.722, y: 0.595, variant: 'woodcrate-2' as const, scale: 1, flipX: false },
    };
    const repaired = repairTerraceSpawns(overlapsPlanter, seededRng(5), 3);
    expect(findSpawnProblems(repaired, 3)).toEqual([]);
    expect(repaired['crate-1']).not.toEqual(overlapsPlanter['crate-1']);
    expect(repaired['crate-2']).not.toEqual(overlapsPlanter['crate-2']);

    for (const weather of ['rain', 'wind', 'clear'] as const) {
      const before = {
        spawns: (() => {
          const s = generateTerraceSpawns(19, 3);
          delete s['cardboard-1'];
          return s;
        })(),
        clearedWeeds: ['weeds-2', 'weeds-4'],
        searchedBoxes: ['crate-1'],
        terraceStage: 3 as const,
      };
      const out = regrowTerraceSpawns(before, weather, seededRng(41));
      expect(findSpawnProblems(out.state.spawns!, 3), weather).toEqual([]);
    }
  });
});

describe('dynamic built-station exclusion & auto-repair', () => {
  const aspectDist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot((a.x - b.x) * TERRACE_SPAWN_RULES.aspect, a.y - b.y);

  it('keeps all 13 Stage 1 weed sockets and generated layouts clear of Patched Cloth Lean-to (T2) and upgraded Fire Pit', () => {
    const stage1Built = { shelterTier: 2, firepitTier: 2 };
    const exclusions = builtStationExclusions(stage1Built);
    const leanTo = exclusions.find((e) => e.stationId === 'shelter');
    expect(leanTo?.tier).toBe(2);

    for (const socket of TERRACE_WEED_SOCKETS) {
      expect(leanTo!.box.xMax < socket.x || socket.y < leanTo!.box.yMin).toBe(true);
      expect(aspectDist(socket, leanTo!.hitCenter)).toBeGreaterThanOrEqual(leanTo!.hitR);
    }

    for (const seed of SEEDS) {
      const spawns = generateTerraceSpawns(seed, 1, stage1Built);
      expect(findSpawnProblems(spawns, 1, stage1Built), `seed ${seed}`).toEqual([]);
    }
    expect(findSpawnProblems(DEFAULT_TERRACE_SPAWNS, 1, stage1Built)).toEqual([]);
  });

  it('pushes any weed/box overlapped by Ground Tarp → Patched Cloth Lean-to upgrade into the nearest clear open spot', () => {
    const base = generateTerraceSpawns(22, 1, { shelterTier: 1, firepitTier: 1 });
    /* Legacy/stale weed behind the Lean-to roof peak ({ x: 0.209, y: 0.526 }) before upgrading to T2 */
    const withBehindPeak: TerraceSpawns = {
      ...base,
      'weeds-3': { x: 0.209, y: 0.526, variant: 'weeds-1' as const, scale: 1, flipX: false },
    };
    const t2Built = { shelterTier: 2, firepitTier: 2 };
    expect(findSpawnProblems(withBehindPeak, 1, t2Built)).toContain('weeds-3 overlaps scenery or leaves the floor');

    const repaired = repairTerraceSpawns(withBehindPeak, seededRng(3), 1, t2Built);
    expect(findSpawnProblems(repaired, 1, t2Built)).toEqual([]);
    expect(repaired['weeds-3']).not.toEqual(withBehindPeak['weeds-3']);
    expect(weedSocketIndex(repaired['weeds-3'])).toBeGreaterThanOrEqual(0);
    /* Every non-overlapping prop stays put */
    for (const id of Object.keys(base).filter((k) => k !== 'weeds-3')) {
      expect(repaired[id]).toEqual(withBehindPeak[id]);
    }
  });

  it('dynamically excludes relocated Stage 3 shelter spots and taller Barrel/Planter/Grill tiers on repair & regrowth', () => {
    const stage3Built = {
      shelterTier: 4,
      shelterSlotId: 'shelter-back-center' as const,
      firepitTier: 4,
      barrelTier: 3,
      planterTier: 3,
      grillTier: 4,
    };
    const base = generateTerraceSpawns(44, 3);
    /* Place a weed behind Back-Center Insulated Hut & behind Trellis Garden Planter */
    const blocked = {
      ...base,
      'weeds-1': { x: 0.455, y: 0.54, variant: 'weeds-2' as const, scale: 1, flipX: false },
      'cardboard-1': { x: 0.308, y: 0.56, variant: 'cardboard-1' as const, scale: 1, flipX: true },
    };
    expect(findSpawnProblems(blocked, 3, stage3Built).length).toBeGreaterThanOrEqual(2);

    const repaired = repairTerraceSpawns(blocked, seededRng(11), 3, stage3Built);
    expect(findSpawnProblems(repaired, 3, stage3Built)).toEqual([]);
    expect(aspectDist(repaired['weeds-1'], blocked['weeds-1'])).toBeLessThan(0.35);

    for (const weather of ['rain', 'wind', 'clear'] as const) {
      const regrowState = {
        ...stage3Built,
        terraceStage: 3 as const,
        spawns: (() => {
          const s = generateTerraceSpawns(17, 3, stage3Built);
          delete s['cardboard-1'];
          return s;
        })(),
        clearedWeeds: ['weeds-1', 'weeds-2', 'weeds-3'],
        searchedBoxes: ['crate-1'],
      };
      const out = regrowTerraceSpawns(regrowState, weather, seededRng(7));
      expect(findSpawnProblems(out.state.spawns!, 3, stage3Built), weather).toEqual([]);
    }
  });

  it('shifts default left Shelter back/up on Stage 4+, excludes Workbench, and allows Axe-broken crates cleanly', () => {
    expect(shelterSpotConfig('shelter-front-left', 1).position).toEqual({ x: 0.211, y: 0.764 });
    expect(shelterSpotConfig('shelter-front-left', 3).position).toEqual({ x: 0.211, y: 0.764 });
    expect(shelterSpotConfig('shelter-front-left', 4).position).toEqual({ x: 0.195, y: 0.675 });

    const stage4Built = {
      shelterTier: 4,
      shelterSlotId: 'shelter-front-left' as const,
      firepitTier: 4,
      barrelTier: 3,
      planterTier: 3,
      grillTier: 4,
      workbenchTier: 4,
      hasAxe: true,
    };

    const exclusions = builtStationExclusions(stage4Built, 4);
    const s4Shelter = exclusions.find((e) => e.stationId === 'shelter')!;
    const workbench = exclusions.find((e) => e.stationId === 'workbench')!;
    expect(s4Shelter.pos).toEqual({ x: 0.195, y: 0.675 });
    expect(workbench.pos).toEqual({ x: 0.142, y: 0.788 });

    /* Generating, repairing & regrowing in Stage 4 clears both shifted Shelter and Workbench */
    for (const seed of SEEDS.slice(0, 60)) {
      const spawns = generateTerraceSpawns(seed, 4, stage4Built);
      expect(findSpawnProblems(spawns, 4, stage4Built), `stage 4 seed ${seed}`).toEqual([]);
    }

    const blocked = {
      ...generateTerraceSpawns(9, 4, stage4Built),
      'crate-1': { x: 0.145, y: 0.785, variant: 'woodcrate-1' as const, scale: 1, flipX: false },
      'weeds-2': { x: 0.195, y: 0.67, variant: 'weeds-2' as const, scale: 1, flipX: false },
    };
    const repaired = repairTerraceSpawns(blocked, seededRng(13), 4, stage4Built);
    expect(findSpawnProblems(repaired, 4, stage4Built)).toEqual([]);

    /* Chopped-down crate (`crate-2` deleted when `hasAxe === true`) passes validation cleanly */
    const afterAxeChop = { ...repaired };
    delete afterAxeChop['crate-2'];
    expect(findSpawnProblems(afterAxeChop, 4, stage4Built)).toEqual([]);
    expect(findSpawnProblems(afterAxeChop, 4, { ...stage4Built, hasAxe: false })).toContain('crate-2 is missing');
  });
});
