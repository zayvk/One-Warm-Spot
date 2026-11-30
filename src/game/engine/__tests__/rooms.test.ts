import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* In-memory storage, installed before the store module loads (it reads saves on import) */
const mem = vi.hoisted(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  });
  return m;
});

import {
  MAX_ROOM_HOTSPOTS,
  MIN_ROOM_HOTSPOTS,
  ROOM_ACTION_POSES,
  ROOM_FLOOR_BOUNDS,
  ROOM_FLOOR_Y,
  ROOM_POSE_HEIGHT_SCALE,
  ROOM_PUZZLE_IDS,
  ROOM_TEMPLATES,
  ROOM_TYPES,
  ROOM_VARIANT_IDS,
  generateRoomLayout,
  getEffectiveLightRect,
  getEffectiveRoomHotspots,
  getEffectiveWindowSide,
  getRoomHotspot,
  getRoomTemplate,
  mirrorHotspot,
  mirrorLightRect,
  mirrorWindowSide,
  parseRoomLayout,
  resetRoomTravelerPose,
  resolveRoomView,
  roomBackLabel,
  roomEntryPoint,
  roomSafeArea,
  roomShadowCastSign,
  roomStandTarget,
  roomTravelerScale,
  type GeneratedRoomLayout,
  type RoomRng,
} from '../../data/rooms.ts';
import { BUILDING_FLOORS, findEnterableDoor } from '../../data/floors.ts';
import {
  applyFloorNightReset,
  freshTerraceState,
  isRoomPropFailedToday,
  isRoomPropSearched,
  loadTerraceState,
  markStoredRoomPropFailedToday,
  markStoredRoomPropSearched,
  parseTerraceState,
  saveTerraceState,
  storeRoomLayout,
  storedRoomLayout,
  validateTerraceState,
  type TerraceState,
} from '../terraceState.ts';
import { buildBackup, parseBackupText } from '../backup.ts';
import { locationForScreen, parseResumeLocation } from '../resumeLocation.ts';
import { SAVE_VERSION } from '../saveSystem.ts';
import { useGameStore } from '../../store/useGameStore.ts';
import type { SaveState } from '../../types/game.ts';

/** Small deterministic PRNG (mulberry32) */
function seeded(seed: number): RoomRng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const layoutFor = (doorId: string, seed: number) => generateRoomLayout(doorId, seeded(seed));

const save: SaveState = {
  version: SAVE_VERSION,
  day: 2,
  chosenSite: 'terrace',
  selectedMode: 'cozy',
  travelerGender: 'female',
  resources: { timber: 5, scrap: 2, cloth: 3, stone: 0, seeds: 1, water: 4, food: 2 },
  unlockedUpgrades: [],
  kitCollected: true,
  stats: { maxDaysSurvived: 1, totalUpgradesBuilt: 0, totalExpansionsBuilt: 0 },
  timestamp: 1,
};

/** A rooftop with two opened doors (each with a room) and the fuse box repaired */
function withRooms(): TerraceState {
  return {
    ...freshTerraceState(3),
    repairedSpots: ['f1-apt-1a', 'f2-room-2a', 'f3-fusebox'],
    roomLayouts: { 'f1-apt-1a': layoutFor('f1-apt-1a', 1), 'f2-room-2a': layoutFor('f2-room-2a', 2) },
  };
}

describe('painted room templates', () => {
  it('defines 20 painted room templates (5 per type) with valid images, windowSide, and 4–5 in-bounds hotspots', () => {
    expect(ROOM_TYPES).toEqual(['bedroom', 'kitchen', 'living', 'study']);
    expect(ROOM_TEMPLATES).toHaveLength(20);
    expect(new Set(ROOM_VARIANT_IDS).size).toBe(20);

    for (const type of ROOM_TYPES) {
      const ofType = ROOM_TEMPLATES.filter((t) => t.roomType === type);
      expect(ofType).toHaveLength(5);
      expect(ofType.map((t) => t.variantId)).toEqual([1, 2, 3, 4, 5].map((n) => `${type}-${n}`));
    }

    const wiredPuzzles = new Set<string>();
    for (const tpl of ROOM_TEMPLATES) {
      expect(tpl.image).toBe(`/source/rooms/room-${tpl.variantId}.webp`);
      expect(['left', 'right']).toContain(tpl.windowSide);

      expect(tpl.light.x).toBeGreaterThanOrEqual(0);
      expect(tpl.light.y).toBeGreaterThanOrEqual(0);
      expect(tpl.light.x + tpl.light.w).toBeLessThanOrEqual(1);
      expect(tpl.light.y + tpl.light.h).toBeLessThanOrEqual(1);

      expect(tpl.hotspots.length).toBeGreaterThanOrEqual(MIN_ROOM_HOTSPOTS);
      expect(tpl.hotspots.length).toBeLessThanOrEqual(MAX_ROOM_HOTSPOTS);
      expect(new Set(tpl.hotspots.map((h) => h.id)).size).toBe(tpl.hotspots.length);
      expect(new Set(tpl.hotspots.map((h) => h.puzzle)).size).toBe(tpl.hotspots.length);

      for (const h of tpl.hotspots) {
        expect(h.label).toMatch(/^[A-Z][A-Za-z0-9 '&-]+$/);
        expect(h.x).toBeGreaterThanOrEqual(0);
        expect(h.y).toBeGreaterThanOrEqual(0);
        expect(h.w).toBeGreaterThan(0);
        expect(h.h).toBeGreaterThan(0);
        expect(h.x + h.w).toBeLessThanOrEqual(1);
        expect(h.y + h.h).toBeLessThanOrEqual(1);
        expect(h.standX).toBeGreaterThanOrEqual(ROOM_FLOOR_BOUNDS.xMin);
        expect(h.standX).toBeLessThanOrEqual(ROOM_FLOOR_BOUNDS.xMax);
        expect(ROOM_ACTION_POSES).toContain(h.actionPose);
        expect(ROOM_PUZZLE_IDS).toContain(h.puzzle);
        wiredPuzzles.add(h.puzzle);
        const rewardEntries = Object.entries(h.reward).filter(([, v]) => typeof v === 'number' && v > 0);
        expect(rewardEntries.length, `${tpl.variantId}:${h.id}`).toBeGreaterThan(0);
      }
    }

    expect(wiredPuzzles).toEqual(new Set(ROOM_PUZZLE_IDS));
  });

  it('marks every apartment room door enterable — including axe-gated ones — and nothing else', () => {
    const enterable = Object.values(BUILDING_FLOORS)
      .flatMap((f) => f.hotspots)
      .filter((h) => h.enterable)
      .map((h) => h.id)
      .sort();
    expect(enterable).toEqual(
      [
        'f1-apt-1a',
        'f1-apt-1b',
        'f1-side-door',
        'f2-boarded',
        'f2-room-2a',
        'f2-door-2b',
        'f3-broken-door',
        'f3-room-3a',
        'f3-room-3b',
        'f3-door-3c',
        'f4-broken-door',
        'f4-room-4a',
        'f4-boarded',
        'f4-boarded-studio',
      ].sort(),
    );
    expect(findEnterableDoor(3, 'f3-fusebox')).toBeUndefined();
    expect(findEnterableDoor(2, 'f1-apt-1a')).toBeUndefined();
    expect(findEnterableDoor(1, 'f1-apt-1a')?.label).toBe('Apartment 1A');
  });
});

describe('generateRoomLayout & horizontal mirroring', () => {
  it('generates valid layouts spanning all 20 templates × 2 mirror states (40 unique layouts) and is deterministic', () => {
    const layouts = Array.from({ length: 500 }, (_, i) => layoutFor('f3-room-3a', i + 1));
    expect(new Set(layouts.map((l) => l.variantId))).toEqual(new Set(ROOM_VARIANT_IDS));
    expect(new Set(layouts.map((l) => l.mirrored))).toEqual(new Set([false, true]));
    expect(new Set(layouts.map((l) => `${l.variantId}:${l.mirrored}`)).size).toBe(40);
    expect(layoutFor('f3-room-3a', 9)).toEqual(layoutFor('f3-room-3a', 9));

    for (const layout of layouts.slice(0, 60)) {
      const tpl = getRoomTemplate(layout.variantId);
      expect(layout.doorId).toBe('f3-room-3a');
      expect(layout.roomType).toBe(tpl.roomType);
    }
  });

  it('copes with a stuck random source', () => {
    for (const stuck of [0, 0.5, 0.9999]) {
      const layout = generateRoomLayout('f4-room-4a', () => stuck);
      expect(ROOM_VARIANT_IDS).toContain(layout.variantId);
      expect(typeof layout.mirrored).toBe('boolean');
      expect(getEffectiveRoomHotspots(layout).length).toBeGreaterThanOrEqual(MIN_ROOM_HOTSPOTS);
    }
  });

  it('mirrors windowSide, light rects, hotspot X coords, and standX cleanly without mutating templates', () => {
    expect(mirrorWindowSide('left', false)).toBe('left');
    expect(mirrorWindowSide('left', true)).toBe('right');
    expect(mirrorWindowSide('right', true)).toBe('left');

    const tpl = getRoomTemplate('bedroom-1');
    const orig = tpl.hotspots[0];
    const unmirrored = mirrorHotspot(orig, false);
    expect(unmirrored).toBe(orig);

    const flipped = mirrorHotspot(orig, true);
    expect(flipped.x).toBeCloseTo(1 - orig.x - orig.w, 3);
    expect(flipped.standX).toBeCloseTo(1 - orig.standX, 3);
    expect(flipped.y).toBe(orig.y);
    expect(flipped.w).toBe(orig.w);
    expect(flipped.h).toBe(orig.h);
    expect(flipped.label).toBe(orig.label);
    expect(flipped.puzzle).toBe(orig.puzzle);

    const flippedLight = mirrorLightRect(tpl.light, true);
    expect(flippedLight.x).toBeCloseTo(1 - tpl.light.x - tpl.light.w, 3);

    const normalLayout: GeneratedRoomLayout = {
      doorId: 'f1-apt-1a',
      roomType: 'bedroom',
      variantId: 'bedroom-1',
      mirrored: false,
    };
    const mirroredLayout: GeneratedRoomLayout = { ...normalLayout, mirrored: true };

    expect(getEffectiveWindowSide(normalLayout)).toBe('left');
    expect(getEffectiveWindowSide(mirroredLayout)).toBe('right');
    expect(roomShadowCastSign(getEffectiveWindowSide(normalLayout))).toBe(1);
    expect(roomShadowCastSign(getEffectiveWindowSide(mirroredLayout))).toBe(-1);
    expect(getEffectiveLightRect(mirroredLayout).x).toBeCloseTo(1 - tpl.light.x - tpl.light.w, 3);
    expect(getRoomHotspot('bedroom-1', 'wardrobe', true)?.x).toBeCloseTo(
      1 - tpl.hotspots[2].x - tpl.hotspots[2].w,
      3,
    );

    const normalTarget = roomStandTarget(resolveRoomView(normalLayout).hotspots[2]);
    const mirroredTarget = roomStandTarget(resolveRoomView(mirroredLayout).hotspots[2]);
    expect(mirroredTarget.x).toBeCloseTo(1 - normalTarget.x, 3);
    expect(mirroredTarget.facingRight).toBe(!normalTarget.facingRight);
  });

  it('keeps every effective hotspot inside the room’s safe framing area', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const layout = layoutFor('f1-side-door', seed);
      const safe = roomSafeArea(layout);
      for (const h of getEffectiveRoomHotspots(layout)) {
        expect(safe.xMin).toBeLessThanOrEqual(h.x + 1e-9);
        expect(safe.xMax).toBeGreaterThanOrEqual(h.x + h.w - 1e-9);
        expect(safe.yMin).toBeLessThanOrEqual(h.y + 1e-9);
        expect(safe.yMax).toBeGreaterThanOrEqual(h.y + h.h - 1e-9);
      }
    }
  });
});

describe('parseRoomLayout & legacy save migration', () => {
  const good = layoutFor('f1-apt-1a', 4);

  it('accepts a generated painted room layout', () => {
    expect(parseRoomLayout(good, 'f1-apt-1a')).toEqual(good);
  });

  it('rejects unknown variants, mismatched roomType, bad mirrored flag, and malformed inputs', () => {
    const otherType = ROOM_TYPES.find((t) => t !== good.roomType)!;
    expect(parseRoomLayout({ ...good, variantId: 'attic-1' }, 'f1-apt-1a')).toBeNull();
    expect(parseRoomLayout({ ...good, roomType: otherType }, 'f1-apt-1a')).toBeNull();
    expect(parseRoomLayout({ ...good, mirrored: 'yes' }, 'f1-apt-1a')).toBeNull();
    expect(parseRoomLayout({ roomType: 'attic', props: [] }, 'f1-apt-1a')).toBeNull();
    expect(parseRoomLayout({ roomType: 'kitchen', props: 'sofa' }, 'f1-apt-1a')).toBeNull();
    expect(parseRoomLayout(null, 'x')).toBeNull();
    expect(parseRoomLayout([], 'x')).toBeNull();
  });

  it('transparently upgrades legacy shell+props layouts in localStorage saves and JSON backups', () => {
    const legacyLayout = {
      doorId: 'f1-apt-1a',
      roomType: 'bedroom',
      props: [
        { propId: 'bed', zoneId: 'back-left', x: 0.34, y: 0.74, scale: 0.26, flipX: false },
        { propId: 'wardrobe', zoneId: 'back-right', x: 0.68, y: 0.74, scale: 0.46, flipX: true },
        { propId: 'suitcase', zoneId: 'center-floor', x: 0.5, y: 0.87, scale: 0.13, flipX: false },
      ],
    };

    const upgraded = parseRoomLayout(legacyLayout, 'f1-apt-1a');
    expect(upgraded).not.toBeNull();
    expect(upgraded?.doorId).toBe('f1-apt-1a');
    expect(upgraded?.roomType).toBe('bedroom');
    expect(ROOM_VARIANT_IDS).toContain(upgraded?.variantId);
    expect(typeof upgraded?.mirrored).toBe('boolean');
    /* Deterministic across repeated parses */
    expect(parseRoomLayout(legacyLayout, 'f1-apt-1a')).toEqual(upgraded);

    const legacyTerrace = {
      ...freshTerraceState(3),
      repairedSpots: ['f1-apt-1a'],
      roomLayouts: { 'f1-apt-1a': legacyLayout },
      searchedRoomProps: ['f1-apt-1a:bed'],
    };

    const parsedSave = parseTerraceState(JSON.stringify(legacyTerrace));
    expect(parsedSave.roomLayouts['f1-apt-1a']).toEqual(upgraded);
    expect(parsedSave.searchedRoomProps).toEqual(['f1-apt-1a:bed']);

    const backupResult = parseBackupText(JSON.stringify({ ...save, terraceState: legacyTerrace }));
    expect(backupResult.ok).toBe(true);
    if (backupResult.ok) {
      expect(backupResult.terrace?.roomLayouts['f1-apt-1a']).toEqual(upgraded);
      expect(backupResult.terrace?.searchedRoomProps).toEqual(['f1-apt-1a:bed']);
    }
  });
});

describe('saved room layouts', () => {
  it('round-trip in the rooftop save; older saves have none', () => {
    const state = withRooms();
    expect(parseTerraceState(JSON.stringify(state)).roomLayouts).toEqual(state.roomLayouts);
    const { roomLayouts: _omit, ...older } = state;
    expect(parseTerraceState(JSON.stringify(older)).roomLayouts).toEqual({});
  });

  it('only doors that are still open keep their room; damaged entries are dropped when loading', () => {
    const state = withRooms();
    const loaded = parseTerraceState(
      JSON.stringify({
        ...state,
        repairedSpots: ['f1-apt-1a', 'f3-fusebox'],
        roomLayouts: { ...state.roomLayouts, 'f3-fusebox': { roomType: 'attic', props: [] } },
      }),
    );
    expect(Object.keys(loaded.roomLayouts)).toEqual(['f1-apt-1a']);
  });

  it('travel inside backups, which reject a damaged room', () => {
    const state = withRooms();
    const result = parseBackupText(JSON.stringify(buildBackup(save, state)));
    expect(result.ok && result.terrace?.roomLayouts).toEqual(state.roomLayouts);
    expect(validateTerraceState({ ...state, roomLayouts: [] })).toBeNull();
    expect(validateTerraceState({ ...state, roomLayouts: { 'f1-apt-1a': { roomType: 'kitchen', props: 'sofa' } } })).toBeNull();
  });
});

describe('overnight reset', () => {
  it('wind re-locks doors and forgets their rooms; rain keeps them', () => {
    const state = withRooms();
    const windy = applyFloorNightReset(state, 'wind');
    expect(windy.state.repairedSpots).toEqual(['f3-fusebox']);
    expect(windy.state.roomLayouts).toEqual({});
    expect(windy.resetIds).toEqual(['f1-apt-1a', 'f2-room-2a']);

    const rainy = applyFloorNightReset(state, 'rain');
    expect(rainy.state.repairedSpots).toEqual(['f1-apt-1a', 'f2-room-2a']);
    expect(rainy.state.roomLayouts).toEqual(state.roomLayouts);
  });

  it('hands back the same state when nothing re-locks', () => {
    const state = withRooms();
    expect(applyFloorNightReset(state, 'clear').state).toBe(state);
  });

  describe('through sleepAtShelter', () => {
    beforeEach(() => mem.clear());
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('a windy morning clears the rooms behind re-locked doors so they regenerate fresh', () => {
      useGameStore.getState().chooseSite('terrace');
      saveTerraceState(withRooms());
      /* 0.9 rolls wind (past cozy's 50% clear and 25% rain) */
      vi.spyOn(Math, 'random').mockReturnValue(0.9);
      useGameStore.getState().sleepAtShelter();
      vi.restoreAllMocks();

      const after = loadTerraceState();
      expect(after.repairedSpots).toEqual(['f3-fusebox']);
      expect(after.roomLayouts).toEqual({});
      expect(storedRoomLayout('f1-apt-1a')).toBeNull();
    });

    it('stores a room only for an open door, and never replaces one already there', () => {
      saveTerraceState({ ...freshTerraceState(5), repairedSpots: ['f2-door-2b'] });
      const first = layoutFor('f2-door-2b', 1);
      storeRoomLayout('f2-door-2b', first);
      storeRoomLayout('f2-door-2b', layoutFor('f2-door-2b', 2));
      expect(storedRoomLayout('f2-door-2b')).toEqual(first);
      storeRoomLayout('f1-apt-1a', layoutFor('f1-apt-1a', 3));
      expect(storedRoomLayout('f1-apt-1a')).toBeNull();
    });
  });
});

describe('resuming inside a room after a refresh', () => {
  const stored = (v: unknown) => JSON.stringify(v);

  it('records the room, or the floor when no door is known', () => {
    expect(locationForScreen('room', 2, 'R', 'f2-room-2a')).toEqual({ screen: 'room', floor: 2, doorId: 'f2-room-2a' });
    expect(locationForScreen('room', 2, 'R')).toEqual({ screen: 'floor', floor: 2 });
  });

  it('resumes in the room while its door is open', () => {
    const loc = { screen: 'room', floor: 2, doorId: 'f2-room-2a' };
    expect(parseResumeLocation(stored(loc), 'terrace', (id) => id === 'f2-room-2a')).toEqual(loc);
  });

  it('falls back to the floor outside when the door re-locked, is unknown, or isn’t a room door', () => {
    const closed = () => false;
    expect(parseResumeLocation(stored({ screen: 'room', floor: 2, doorId: 'f2-room-2a' }), 'terrace', closed)).toEqual({
      screen: 'floor',
      floor: 2,
    });
    for (const doorId of ['f2-cupboard', 'f1-apt-1a', 'nope', 7]) {
      expect(parseResumeLocation(stored({ screen: 'room', floor: 2, doorId }), 'terrace')).toEqual({
        screen: 'floor',
        floor: 2,
      });
    }
  });

  it('needs a Terrace run and a real floor', () => {
    expect(parseResumeLocation(stored({ screen: 'room', floor: 2, doorId: 'f2-room-2a' }), 'pipe')).toEqual({
      screen: 'title',
    });
    expect(parseResumeLocation(stored({ screen: 'room', floor: 7, doorId: 'f2-room-2a' }), 'terrace')).toEqual({
      screen: 'title',
    });
  });
});

describe('room traveler grounding, poses & stand targets', () => {
  it('keeps traveler spawn and stand targets well inside the viewport and respects calibrated pose scaling', () => {
    expect(ROOM_POSE_HEIGHT_SCALE.search).toBe(0.68);
    expect(ROOM_POSE_HEIGHT_SCALE.peek).toBe(0.54);
    expect(roomTravelerScale(ROOM_FLOOR_Y, 'search')).toBeCloseTo(roomTravelerScale(ROOM_FLOOR_Y, 'idle') * 0.68, 3);
    expect(roomTravelerScale(ROOM_FLOOR_Y, 'peek')).toBeCloseTo(roomTravelerScale(ROOM_FLOOR_Y, 'idle') * 0.54, 3);

    const entry = roomEntryPoint();
    expect(entry.x).toBeGreaterThanOrEqual(ROOM_FLOOR_BOUNDS.xMin);
    expect(entry.x).toBeLessThanOrEqual(ROOM_FLOOR_BOUNDS.xMax);
    expect(ROOM_FLOOR_BOUNDS.xMin).toBeGreaterThan(0.1);
    expect(ROOM_FLOOR_BOUNDS.xMax).toBeLessThan(0.9);

    for (const tpl of ROOM_TEMPLATES) {
      for (const mirrored of [false, true]) {
        const layout: GeneratedRoomLayout = {
          doorId: 'f1-apt-1a',
          roomType: tpl.roomType,
          variantId: tpl.variantId,
          mirrored,
        };
        const safe = roomSafeArea(layout);
        expect(safe.xMin).toBeLessThanOrEqual(entry.x);
        for (const h of getEffectiveRoomHotspots(layout)) {
          const t = roomStandTarget(h);
          expect(t.x).toBeGreaterThanOrEqual(ROOM_FLOOR_BOUNDS.xMin);
          expect(t.x).toBeLessThanOrEqual(ROOM_FLOOR_BOUNDS.xMax);
          expect(t.y).toBe(ROOM_FLOOR_Y);
        }
      }
    }
  });

  it('labels Floor 1 room back button as Back to Lobby and upper floors as Back to Floor N', () => {
    expect(roomBackLabel(1)).toBe('← Back to Lobby');
    expect(roomBackLabel(2)).toBe('← Back to Floor 2');
    expect(roomBackLabel(3)).toBe('← Back to Floor 3');
    expect(roomBackLabel(4)).toBe('← Back to Floor 4');
  });

  it('resets the room traveler pose back to idle while preserving room coordinates and facing', () => {
    const entry = roomEntryPoint();
    expect(entry.x).toBe(0.21);
    const crouching = { x: 0.72, y: 0.87, pose: 'peek' as const, facingRight: false, walkFrame: 2 };
    expect(resetRoomTravelerPose(crouching)).toEqual({
      x: 0.72,
      y: 0.87,
      pose: 'idle',
      facingRight: false,
      walkFrame: 0,
    });
  });
});

describe('room prop persistence and overnight resets', () => {
  beforeEach(() => mem.clear());
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('persists searched and daily-failed room props and round-trips through backups', () => {
    saveTerraceState(withRooms());
    markStoredRoomPropSearched('f1-apt-1a', 'bed');
    markStoredRoomPropFailedToday('f2-room-2a', 'safe');

    const stored = loadTerraceState();
    expect(isRoomPropSearched(stored, 'f1-apt-1a', 'bed')).toBe(true);
    expect(isRoomPropFailedToday(stored, 'f2-room-2a', 'safe')).toBe(true);

    const parsed = parseBackupText(JSON.stringify(buildBackup(save, stored)));
    expect(parsed.ok && parsed.terrace?.searchedRoomProps).toEqual(['f1-apt-1a:bed']);
    expect(parsed.ok && parsed.terrace?.failedRoomPropsToday).toEqual(['f2-room-2a:safe']);
  });

  it('clears failedRoomPropsToday overnight and strips ${doorId}:* searched keys when wind resets doors', () => {
    const base: TerraceState = {
      ...withRooms(),
      searchedRoomProps: ['f1-apt-1a:bed', 'f2-room-2a:stove'],
      failedRoomPropsToday: ['f1-apt-1a:dresser', 'f2-room-2a:fridge'],
    };

    const calm = applyFloorNightReset(base, 'clear');
    expect(calm.state.searchedRoomProps).toEqual(['f1-apt-1a:bed', 'f2-room-2a:stove']);
    expect(calm.state.failedRoomPropsToday).toEqual([]);

    const windy = applyFloorNightReset(base, 'wind');
    expect(windy.state.roomLayouts).toEqual({});
    expect(windy.state.searchedRoomProps).toEqual([]);
    expect(windy.state.failedRoomPropsToday).toEqual([]);
  });
});
