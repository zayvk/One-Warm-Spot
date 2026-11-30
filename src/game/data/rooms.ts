/* ───── Apartment room interiors: 20 painted room templates, horizontal mirroring & helpers (pure) ───── */

import { assetUrl } from '../engine/assetUrl.ts';
import type { StageSafeArea } from '../engine/stageFit.ts';
import type { ResourceId } from '../types/game.ts';
import type { DownstairsFloorId } from './floors.ts';

/** Random source returning a float in [0, 1) — injectable for deterministic tests */
export type RoomRng = () => number;

export type RoomType = 'bedroom' | 'kitchen' | 'living' | 'study';

export const ROOM_TYPES: readonly RoomType[] = ['bedroom', 'kitchen', 'living', 'study'];

export const ROOM_NAMES: Record<RoomType, string> = {
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  living: 'Living Room',
  study: 'Study',
};

export type RoomVariantId =
  | 'bedroom-1'
  | 'bedroom-2'
  | 'bedroom-3'
  | 'bedroom-4'
  | 'bedroom-5'
  | 'kitchen-1'
  | 'kitchen-2'
  | 'kitchen-3'
  | 'kitchen-4'
  | 'kitchen-5'
  | 'living-1'
  | 'living-2'
  | 'living-3'
  | 'living-4'
  | 'living-5'
  | 'study-1'
  | 'study-2'
  | 'study-3'
  | 'study-4'
  | 'study-5';

/** Action pose performed by the traveler right before inspecting a room hotspot */
export type RoomActionPose = 'peek' | 'search' | 'reach' | 'fix';

/** Mini-game wired to a room hotspot (covers all 7 puzzles across the 20 rooms) */
export type RoomPuzzleId =
  | 'connect-wires'
  | 'tic-tac-toe'
  | 'dots-and-lines'
  | 'jigsaw'
  | 'find-the-object'
  | 'safe-dial'
  | 'hit-the-nail';

export const ROOM_PUZZLE_IDS: readonly RoomPuzzleId[] = [
  'connect-wires',
  'tic-tac-toe',
  'dots-and-lines',
  'jigsaw',
  'find-the-object',
  'safe-dial',
  'hit-the-nail',
];

export const ROOM_ACTION_POSES: readonly RoomActionPose[] = ['peek', 'search', 'reach', 'fix'];

/** Painted room interiors share the 1376×768 stage as the floors */
export const ROOM_ART_W = 1376;
export const ROOM_ART_H = 768;

/** Grounded front floor strip Y position (stage fraction) */
export const ROOM_FLOOR_Y = 0.87;

/** Anatomical height multipliers calibrated so crouching/kneeling heads & packs stay proportional */
export const ROOM_POSE_HEIGHT_SCALE: Record<'idle' | 'walk' | RoomActionPose, number> = {
  idle: 1.0,
  walk: 1.0,
  reach: 1.0,
  fix: 1.0,
  search: 0.68,
  peek: 0.54,
};

/** Walkable interior floor rectangle (stage fractions, padded inward from walls/viewport edges) */
export const ROOM_FLOOR_BOUNDS = {
  xMin: 0.16,
  xMax: 0.84,
  yMin: 0.745,
  yMax: 0.955,
} as const;

export interface RoomLightRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomHotspot {
  id: string;
  /** Player-facing name (hover tag, mini-game title, toasts) */
  label: string;
  /** Normalized bounding box [0..1] in the unmirrored painting */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Normalized X along the clear front floor strip where the traveler stops */
  standX: number;
  /** Pose the traveler strikes upon walking up to this furniture */
  actionPose: RoomActionPose;
  /** Scavenging mini-game launched after the pose beat */
  puzzle: RoomPuzzleId;
  /** Salvage awarded on winning the mini-game */
  reward: Partial<Record<ResourceId, number>>;
}

export interface RoomTemplate {
  variantId: RoomVariantId;
  roomType: RoomType;
  /** Player-facing room type name (banner, header) */
  name: string;
  image: string;
  /** Which side of the unmirrored painting has the sunlit window */
  windowSide: 'left' | 'right';
  /** Where the window light falls in the unmirrored painting, for drifting dust motes */
  light: RoomLightRect;
  /** 4–5 clickable furniture hotspots aligned to this painting */
  hotspots: readonly RoomHotspot[];
}

export interface GeneratedRoomLayout {
  doorId: string;
  roomType: RoomType;
  variantId: RoomVariantId;
  mirrored: boolean;
}

export interface EffectiveRoomView {
  template: RoomTemplate;
  windowSide: 'left' | 'right';
  light: RoomLightRect;
  hotspots: readonly RoomHotspot[];
}

export const MIN_ROOM_HOTSPOTS = 4;
export const MAX_ROOM_HOTSPOTS = 5;

const roundCoord = (n: number): number => Math.round(n * 1000) / 1000;

const hotspot = (
  id: string,
  label: string,
  x: number,
  y: number,
  w: number,
  h: number,
  standX: number,
  actionPose: RoomActionPose,
  puzzle: RoomPuzzleId,
  reward: Partial<Record<ResourceId, number>>,
): RoomHotspot => ({
  id,
  label,
  x,
  y,
  w,
  h,
  standX,
  actionPose,
  puzzle,
  reward,
});

const template = (
  variantId: RoomVariantId,
  roomType: RoomType,
  windowSide: 'left' | 'right',
  light: RoomLightRect,
  hotspots: readonly RoomHotspot[],
): RoomTemplate => ({
  variantId,
  roomType,
  name: ROOM_NAMES[roomType],
  image: assetUrl(`/source/rooms/room-${variantId}.webp`),
  windowSide,
  light,
  hotspots,
});

export const ROOM_TEMPLATES: readonly RoomTemplate[] = [
  /* ───── Bedrooms (5) ───── */
  template('bedroom-1', 'bedroom', 'left', { x: 0.08, y: 0.1, w: 0.44, h: 0.65 }, [
    hotspot('bed', 'Iron Bed', 0.09, 0.47, 0.35, 0.4, 0.38, 'search', 'find-the-object', { cloth: 2, seeds: 1 }),
    hotspot('nightstand', 'Bedside Table', 0.45, 0.46, 0.095, 0.3, 0.44, 'peek', 'tic-tac-toe', {
      cloth: 1,
      seeds: 1,
      scrap: 1,
    }),
    hotspot('wardrobe', 'Old Wardrobe', 0.565, 0.22, 0.205, 0.5, 0.78, 'reach', 'safe-dial', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('suitcase', 'Battered Suitcase', 0.565, 0.735, 0.145, 0.14, 0.5, 'search', 'dots-and-lines', {
      cloth: 2,
      scrap: 1,
    }),
    hotspot('shelf', 'Corner Shelf', 0.805, 0.57, 0.145, 0.22, 0.79, 'reach', 'jigsaw', { timber: 2, cloth: 1 }),
  ]),
  template('bedroom-2', 'bedroom', 'right', { x: 0.52, y: 0.08, w: 0.44, h: 0.68 }, [
    hotspot('dresser', 'Chest of Drawers', 0.055, 0.23, 0.24, 0.61, 0.33, 'fix', 'hit-the-nail', {
      timber: 2,
      cloth: 1,
    }),
    hotspot('bed', 'Patchwork Bed', 0.32, 0.4, 0.41, 0.4, 0.44, 'search', 'find-the-object', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('locker', 'Metal Locker', 0.745, 0.23, 0.15, 0.53, 0.77, 'reach', 'safe-dial', { scrap: 2, cloth: 1 }),
    hotspot('trunk', 'Steamer Trunk', 0.575, 0.64, 0.215, 0.245, 0.5, 'peek', 'dots-and-lines', {
      cloth: 2,
      timber: 1,
    }),
  ]),
  template('bedroom-3', 'bedroom', 'right', { x: 0.36, y: 0.08, w: 0.48, h: 0.68 }, [
    hotspot('wardrobe', 'Carved Wardrobe', 0.085, 0.19, 0.235, 0.65, 0.35, 'reach', 'safe-dial', {
      timber: 2,
      cloth: 1,
    }),
    hotspot('bed', 'Wooden Bed', 0.31, 0.51, 0.355, 0.31, 0.54, 'search', 'find-the-object', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('desk', 'Writing Desk', 0.685, 0.47, 0.205, 0.38, 0.66, 'peek', 'jigsaw', { seeds: 2, timber: 1 }),
    hotspot('suitcase', 'Stacked Suitcases', 0.84, 0.71, 0.145, 0.19, 0.82, 'search', 'tic-tac-toe', {
      cloth: 2,
      scrap: 1,
    }),
  ]),
  template('bedroom-4', 'bedroom', 'right', { x: 0.42, y: 0.04, w: 0.44, h: 0.68 }, [
    hotspot('bed', 'Iron Bed', 0.015, 0.36, 0.34, 0.5, 0.38, 'search', 'find-the-object', { cloth: 2, seeds: 1 }),
    hotspot('dresser', 'Chest of Drawers', 0.38, 0.35, 0.195, 0.37, 0.53, 'fix', 'hit-the-nail', {
      timber: 2,
      cloth: 1,
    }),
    hotspot('trunk', 'Old Trunk', 0.565, 0.575, 0.165, 0.19, 0.7, 'peek', 'dots-and-lines', {
      cloth: 1,
      timber: 1,
      scrap: 1,
    }),
    hotspot('bookshelf', 'Low Bookshelf', 0.815, 0.4, 0.17, 0.43, 0.8, 'reach', 'jigsaw', { timber: 2, food: 1 }),
  ]),
  template('bedroom-5', 'bedroom', 'left', { x: 0.18, y: 0.1, w: 0.42, h: 0.64 }, [
    hotspot('wardrobe', 'Painted Wardrobe', 0.015, 0.165, 0.225, 0.71, 0.27, 'fix', 'hit-the-nail', {
      timber: 2,
      cloth: 1,
    }),
    hotspot('bed', 'Iron Bed', 0.32, 0.39, 0.31, 0.44, 0.54, 'search', 'find-the-object', { cloth: 2, seeds: 1 }),
    hotspot('nightstand', 'Bedside Table', 0.635, 0.43, 0.08, 0.295, 0.62, 'peek', 'tic-tac-toe', {
      cloth: 1,
      seeds: 1,
      scrap: 1,
    }),
    hotspot('safe', 'Iron Safe', 0.705, 0.585, 0.075, 0.155, 0.69, 'peek', 'safe-dial', { scrap: 2, stone: 1 }),
    hotspot('suitcase', 'Leather Suitcases', 0.795, 0.615, 0.155, 0.22, 0.79, 'search', 'dots-and-lines', {
      cloth: 2,
      scrap: 1,
    }),
  ]),

  /* ───── Kitchens (5) ───── */
  template('kitchen-1', 'kitchen', 'right', { x: 0.52, y: 0.06, w: 0.46, h: 0.64 }, [
    hotspot('fridge', 'Rusty Fridge', 0.01, 0.32, 0.165, 0.59, 0.2, 'reach', 'tic-tac-toe', { food: 2, water: 1 }),
    hotspot('pantry', 'Tall Pantry', 0.175, 0.195, 0.13, 0.58, 0.29, 'reach', 'jigsaw', { food: 2, water: 1 }),
    hotspot('cupboard', 'Kitchen Cupboard', 0.3, 0.18, 0.2, 0.61, 0.45, 'fix', 'hit-the-nail', {
      timber: 2,
      food: 1,
    }),
    hotspot('table', 'Prep Table', 0.505, 0.49, 0.185, 0.3, 0.55, 'search', 'dots-and-lines', {
      food: 2,
      timber: 1,
    }),
    hotspot('stove', 'Rusty Gas Stove', 0.695, 0.46, 0.165, 0.33, 0.73, 'fix', 'connect-wires', {
      scrap: 2,
      food: 1,
    }),
  ]),
  template('kitchen-2', 'kitchen', 'left', { x: 0.06, y: 0.08, w: 0.42, h: 0.66 }, [
    hotspot('pantry', 'Tall Pantry', 0.225, 0.215, 0.175, 0.57, 0.36, 'reach', 'jigsaw', { food: 2, seeds: 1 }),
    hotspot('stove', 'Rusty Gas Stove', 0.425, 0.475, 0.14, 0.315, 0.54, 'fix', 'connect-wires', {
      scrap: 2,
      food: 1,
    }),
    hotspot('cupboard', 'Kitchen Cupboard', 0.57, 0.205, 0.215, 0.57, 0.62, 'fix', 'hit-the-nail', {
      timber: 2,
      food: 1,
    }),
    hotspot('table', 'Kitchen Table', 0.72, 0.545, 0.27, 0.42, 0.68, 'search', 'find-the-object', {
      food: 2,
      water: 1,
    }),
  ]),
  template('kitchen-3', 'kitchen', 'right', { x: 0.44, y: 0.1, w: 0.4, h: 0.62 }, [
    hotspot('fridge', 'Mint Fridge', 0.015, 0.31, 0.185, 0.6, 0.23, 'reach', 'connect-wires', { food: 2, water: 1 }),
    hotspot('cupboard', 'Kitchen Sink Cabinet', 0.32, 0.46, 0.24, 0.39, 0.49, 'fix', 'hit-the-nail', {
      water: 2,
      timber: 1,
    }),
    hotspot('table', 'Kitchen Table', 0.625, 0.56, 0.21, 0.34, 0.59, 'search', 'dots-and-lines', {
      food: 2,
      timber: 1,
    }),
    hotspot('pantry', 'Metal Pantry Locker', 0.805, 0.21, 0.18, 0.66, 0.78, 'reach', 'safe-dial', {
      scrap: 2,
      food: 1,
    }),
  ]),
  template('kitchen-4', 'kitchen', 'right', { x: 0.48, y: 0.08, w: 0.36, h: 0.64 }, [
    hotspot('stove', 'Rusty Gas Stove', 0.06, 0.47, 0.225, 0.44, 0.31, 'fix', 'connect-wires', {
      scrap: 2,
      food: 1,
    }),
    hotspot('cupboard', 'Kitchen Counter', 0.285, 0.5, 0.24, 0.37, 0.45, 'search', 'find-the-object', {
      food: 2,
      timber: 1,
    }),
    hotspot('trunk', 'Wooden Chest', 0.52, 0.64, 0.16, 0.21, 0.49, 'peek', 'tic-tac-toe', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('pantry', 'China Hutch', 0.68, 0.18, 0.17, 0.67, 0.71, 'reach', 'jigsaw', { food: 2, water: 1 }),
    hotspot('sink', 'Kitchen Sink', 0.85, 0.52, 0.145, 0.4, 0.82, 'fix', 'hit-the-nail', {
      water: 2,
      stone: 1,
    }),
  ]),
  template('kitchen-5', 'kitchen', 'left', { x: 0.05, y: 0.08, w: 0.4, h: 0.68 }, [
    hotspot('fridge', 'White Fridge', 0.15, 0.325, 0.15, 0.515, 0.28, 'reach', 'connect-wires', {
      food: 2,
      water: 1,
    }),
    hotspot('stove', 'Rusty Gas Stove', 0.3, 0.475, 0.155, 0.365, 0.43, 'fix', 'tic-tac-toe', {
      scrap: 2,
      food: 1,
    }),
    hotspot('cupboard', 'Kitchen Cupboard', 0.455, 0.505, 0.19, 0.335, 0.6, 'fix', 'hit-the-nail', {
      timber: 2,
      food: 1,
    }),
    hotspot('table', 'Kitchen Table', 0.645, 0.49, 0.195, 0.36, 0.66, 'search', 'find-the-object', {
      food: 2,
      scrap: 1,
    }),
    hotspot('safe', 'Cast-Iron Safe', 0.835, 0.625, 0.1, 0.235, 0.8, 'peek', 'safe-dial', {
      scrap: 2,
      stone: 1,
    }),
  ]),

  /* ───── Living Rooms (5) ───── */
  template('living-1', 'living', 'left', { x: 0.1, y: 0.1, w: 0.42, h: 0.64 }, [
    hotspot('bookshelf', 'Tall Bookshelf', 0.285, 0.22, 0.165, 0.52, 0.42, 'reach', 'jigsaw', {
      timber: 2,
      seeds: 1,
    }),
    hotspot('armchair', 'Armchair', 0.16, 0.515, 0.195, 0.345, 0.38, 'search', 'dots-and-lines', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('sofa', 'Worn Sofa', 0.415, 0.47, 0.355, 0.26, 0.41, 'search', 'find-the-object', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('table', 'Coffee Table', 0.445, 0.67, 0.255, 0.2, 0.42, 'search', 'tic-tac-toe', {
      food: 1,
      cloth: 1,
      scrap: 1,
    }),
    hotspot('tv', 'Old Television', 0.8, 0.455, 0.18, 0.43, 0.78, 'fix', 'connect-wires', { scrap: 3 }),
  ]),
  template('living-2', 'living', 'right', { x: 0.34, y: 0.08, w: 0.44, h: 0.62 }, [
    hotspot('armchair', 'Armchair', 0.04, 0.48, 0.21, 0.37, 0.29, 'search', 'find-the-object', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('sideboard', 'Sideboard', 0.25, 0.405, 0.245, 0.3, 0.42, 'fix', 'hit-the-nail', {
      timber: 2,
      scrap: 1,
    }),
    hotspot('trunk', 'Steamer Trunk', 0.455, 0.615, 0.2, 0.23, 0.42, 'peek', 'dots-and-lines', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('tv', 'Old Television', 0.755, 0.42, 0.185, 0.33, 0.74, 'fix', 'connect-wires', { scrap: 3 }),
  ]),
  template('living-3', 'living', 'right', { x: 0.56, y: 0.06, w: 0.42, h: 0.64 }, [
    hotspot('bookshelf', 'Tall Bookshelf', 0.01, 0.13, 0.26, 0.71, 0.29, 'reach', 'jigsaw', {
      timber: 2,
      seeds: 1,
    }),
    hotspot('sofa', 'Worn Sofa', 0.27, 0.45, 0.32, 0.33, 0.34, 'search', 'find-the-object', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('table', 'Coffee Table', 0.475, 0.625, 0.215, 0.215, 0.44, 'search', 'tic-tac-toe', {
      food: 1,
      cloth: 1,
      scrap: 1,
    }),
    hotspot('sideboard', 'Sideboard', 0.72, 0.49, 0.215, 0.295, 0.73, 'fix', 'hit-the-nail', {
      timber: 2,
      stone: 1,
    }),
  ]),
  template('living-4', 'living', 'left', { x: 0.08, y: 0.1, w: 0.42, h: 0.64 }, [
    hotspot('armchair', 'Armchair', 0.13, 0.485, 0.175, 0.315, 0.33, 'search', 'dots-and-lines', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('sofa', 'Worn Sofa', 0.305, 0.465, 0.285, 0.235, 0.5, 'search', 'find-the-object', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('tv', 'Old Television', 0.61, 0.445, 0.125, 0.255, 0.62, 'fix', 'connect-wires', { scrap: 3 }),
    hotspot('sideboard', 'Sideboard', 0.755, 0.49, 0.195, 0.335, 0.74, 'fix', 'hit-the-nail', {
      timber: 2,
      scrap: 1,
    }),
    hotspot('safe', 'Cast-Iron Safe', 0.89, 0.65, 0.1, 0.23, 0.83, 'peek', 'safe-dial', { scrap: 2, stone: 1 }),
  ]),
  template('living-5', 'living', 'right', { x: 0.48, y: 0.08, w: 0.44, h: 0.64 }, [
    hotspot('bookshelf', 'Tall Bookshelf', 0.01, 0.15, 0.18, 0.72, 0.22, 'reach', 'jigsaw', {
      timber: 2,
      seeds: 1,
    }),
    hotspot('sideboard', 'Sideboard', 0.22, 0.455, 0.26, 0.25, 0.4, 'fix', 'hit-the-nail', {
      timber: 2,
      scrap: 1,
    }),
    hotspot('sofa', 'Worn Sofa', 0.47, 0.46, 0.33, 0.32, 0.56, 'search', 'find-the-object', {
      cloth: 2,
      timber: 1,
    }),
    hotspot('table', 'Coffee Table', 0.615, 0.665, 0.225, 0.175, 0.57, 'search', 'tic-tac-toe', {
      food: 1,
      cloth: 1,
      scrap: 1,
    }),
    hotspot('tv', 'Old Television', 0.86, 0.48, 0.13, 0.35, 0.83, 'fix', 'connect-wires', { scrap: 3 }),
  ]),

  /* ───── Studies (5) ───── */
  template('study-1', 'study', 'left', { x: 0.08, y: 0.06, w: 0.42, h: 0.66 }, [
    hotspot('bookshelf', 'Bookshelf', 0.19, 0.18, 0.2, 0.35, 0.22, 'reach', 'jigsaw', { timber: 2, seeds: 1 }),
    hotspot('desk', 'Writing Desk', 0.255, 0.515, 0.275, 0.345, 0.46, 'peek', 'find-the-object', {
      timber: 1,
      scrap: 1,
      seeds: 1,
    }),
    hotspot('trunk', 'Old Trunk', 0.63, 0.565, 0.155, 0.195, 0.61, 'search', 'dots-and-lines', {
      timber: 2,
      cloth: 2,
    }),
    hotspot('cabinet', 'Filing Cabinet', 0.79, 0.38, 0.115, 0.385, 0.77, 'peek', 'tic-tac-toe', {
      scrap: 2,
      timber: 1,
    }),
    hotspot('safe', 'Cast-Iron Safe', 0.875, 0.59, 0.115, 0.24, 0.83, 'peek', 'safe-dial', {
      scrap: 2,
      stone: 1,
    }),
  ]),
  template('study-2', 'study', 'right', { x: 0.52, y: 0.08, w: 0.44, h: 0.66 }, [
    hotspot('bookshelf', 'Bookshelf', 0.03, 0.155, 0.195, 0.71, 0.25, 'reach', 'jigsaw', { timber: 2, seeds: 1 }),
    hotspot('trunk', 'Old Trunk', 0.228, 0.575, 0.195, 0.225, 0.38, 'search', 'dots-and-lines', {
      timber: 2,
      cloth: 2,
    }),
    hotspot('desk', 'Writing Desk', 0.46, 0.48, 0.275, 0.33, 0.51, 'peek', 'find-the-object', {
      timber: 1,
      scrap: 1,
      seeds: 1,
    }),
    hotspot('cabinet', 'Filing Cabinet', 0.735, 0.365, 0.115, 0.43, 0.73, 'peek', 'safe-dial', {
      scrap: 2,
      timber: 1,
    }),
  ]),
  template('study-3', 'study', 'left', { x: 0.06, y: 0.06, w: 0.4, h: 0.66 }, [
    hotspot('cabinet', 'Filing Cabinet', 0.145, 0.395, 0.135, 0.435, 0.3, 'peek', 'tic-tac-toe', {
      scrap: 2,
      timber: 1,
    }),
    hotspot('desk', 'Writing Desk', 0.28, 0.495, 0.265, 0.35, 0.47, 'peek', 'find-the-object', {
      timber: 1,
      scrap: 1,
      seeds: 1,
    }),
    hotspot('safe', 'Cast-Iron Safe', 0.545, 0.59, 0.1, 0.255, 0.54, 'peek', 'safe-dial', { scrap: 2, stone: 1 }),
    hotspot('bookshelf', 'Bookshelf', 0.65, 0.18, 0.245, 0.655, 0.72, 'reach', 'jigsaw', { timber: 2, seeds: 1 }),
  ]),
  template('study-4', 'study', 'right', { x: 0.48, y: 0.06, w: 0.42, h: 0.64 }, [
    hotspot('bookshelf', 'Bookshelf', 0.015, 0.105, 0.225, 0.705, 0.26, 'reach', 'jigsaw', {
      timber: 2,
      seeds: 1,
    }),
    hotspot('desk', 'Writing Desk', 0.24, 0.45, 0.29, 0.35, 0.43, 'fix', 'hit-the-nail', {
      timber: 2,
      scrap: 1,
    }),
    hotspot('armchair', 'Reading Armchair', 0.59, 0.405, 0.195, 0.37, 0.73, 'search', 'find-the-object', {
      cloth: 2,
      seeds: 1,
    }),
    hotspot('trunk', 'Old Trunk', 0.535, 0.65, 0.15, 0.18, 0.5, 'search', 'dots-and-lines', {
      timber: 2,
      cloth: 2,
    }),
    hotspot('safe', 'Cast-Iron Safe', 0.86, 0.575, 0.13, 0.355, 0.83, 'peek', 'safe-dial', {
      scrap: 2,
      stone: 1,
    }),
  ]),
  template('study-5', 'study', 'right', { x: 0.48, y: 0.08, w: 0.46, h: 0.66 }, [
    hotspot('bookshelf', 'Bookshelf', 0.04, 0.16, 0.225, 0.76, 0.28, 'reach', 'jigsaw', { timber: 2, seeds: 1 }),
    hotspot('cabinet', 'Filing Cabinet', 0.265, 0.365, 0.14, 0.43, 0.38, 'fix', 'hit-the-nail', {
      scrap: 2,
      timber: 1,
    }),
    hotspot('desk', 'Desk & Old Radio', 0.425, 0.425, 0.26, 0.35, 0.49, 'fix', 'connect-wires', {
      scrap: 2,
      timber: 1,
    }),
    hotspot('trunk', 'Old Trunk', 0.72, 0.585, 0.145, 0.22, 0.71, 'search', 'tic-tac-toe', {
      timber: 2,
      cloth: 2,
    }),
    hotspot('suitcase', 'Leather Suitcase', 0.795, 0.68, 0.14, 0.175, 0.79, 'search', 'find-the-object', {
      cloth: 2,
      scrap: 1,
    }),
  ]),
];

export const ROOM_VARIANT_IDS: readonly RoomVariantId[] = ROOM_TEMPLATES.map((t) => t.variantId);

export const ROOM_TEMPLATE_MAP: Readonly<Record<RoomVariantId, RoomTemplate>> = Object.fromEntries(
  ROOM_TEMPLATES.map((t) => [t.variantId, t]),
) as Record<RoomVariantId, RoomTemplate>;

export function isRoomType(v: unknown): v is RoomType {
  return typeof v === 'string' && (ROOM_TYPES as readonly string[]).includes(v);
}

export function isRoomVariantId(v: unknown): v is RoomVariantId {
  return typeof v === 'string' && v in ROOM_TEMPLATE_MAP;
}

export function getRoomTemplate(variantId: RoomVariantId): RoomTemplate {
  return ROOM_TEMPLATE_MAP[variantId];
}

export function mirrorWindowSide(side: 'left' | 'right', mirrored: boolean): 'left' | 'right' {
  if (!mirrored) return side;
  return side === 'left' ? 'right' : 'left';
}

export function mirrorHotspot(h: RoomHotspot, mirrored: boolean): RoomHotspot {
  if (!mirrored) return h;
  return {
    ...h,
    x: roundCoord(1 - h.x - h.w),
    standX: roundCoord(1 - h.standX),
  };
}

export function mirrorLightRect(light: RoomLightRect, mirrored: boolean): RoomLightRect {
  if (!mirrored) return light;
  return {
    ...light,
    x: roundCoord(1 - light.x - light.w),
  };
}

export function getEffectiveWindowSide(layout: Pick<GeneratedRoomLayout, 'variantId' | 'mirrored'>): 'left' | 'right' {
  return mirrorWindowSide(getRoomTemplate(layout.variantId).windowSide, layout.mirrored);
}

export function getEffectiveLightRect(layout: Pick<GeneratedRoomLayout, 'variantId' | 'mirrored'>): RoomLightRect {
  return mirrorLightRect(getRoomTemplate(layout.variantId).light, layout.mirrored);
}

export function getEffectiveRoomHotspots(
  layout: Pick<GeneratedRoomLayout, 'variantId' | 'mirrored'>,
): readonly RoomHotspot[] {
  const tpl = getRoomTemplate(layout.variantId);
  return layout.mirrored ? tpl.hotspots.map((h) => mirrorHotspot(h, true)) : tpl.hotspots;
}

export function resolveRoomView(layout: Pick<GeneratedRoomLayout, 'variantId' | 'mirrored'>): EffectiveRoomView {
  const tpl = getRoomTemplate(layout.variantId);
  return {
    template: tpl,
    windowSide: mirrorWindowSide(tpl.windowSide, layout.mirrored),
    light: mirrorLightRect(tpl.light, layout.mirrored),
    hotspots: layout.mirrored ? tpl.hotspots.map((h) => mirrorHotspot(h, true)) : tpl.hotspots,
  };
}

export function getRoomHotspot(
  variantId: RoomVariantId,
  hotspotId: string,
  mirrored = false,
): RoomHotspot | undefined {
  const found = getRoomTemplate(variantId).hotspots.find((h) => h.id === hotspotId);
  return found ? mirrorHotspot(found, mirrored) : undefined;
}

/** Horizontal direction (`+1` right, `-1` left) shadows cast away from the room's effective window */
export function roomShadowCastSign(windowSide: 'left' | 'right'): 1 | -1 {
  return windowSide === 'left' ? 1 : -1;
}

/**
 * Region of a room kept on screen at any window shape (stage fractions): the floor strip
 * plus every clickable furniture hotspot, so nothing clickable is ever cropped.
 */
export function roomSafeArea(layout: GeneratedRoomLayout): StageSafeArea {
  const area = { xMin: 0.14, xMax: 0.86, yMin: 0.2, yMax: 0.92 };
  for (const h of getEffectiveRoomHotspots(layout)) {
    area.xMin = Math.min(area.xMin, h.x);
    area.xMax = Math.max(area.xMax, h.x + h.w);
    area.yMin = Math.min(area.yMin, h.y);
    area.yMax = Math.max(area.yMax, h.y + h.h);
  }
  return {
    xMin: Math.max(0, roundCoord(area.xMin)),
    xMax: Math.min(1, roundCoord(area.xMax)),
    yMin: Math.max(0, roundCoord(area.yMin)),
    yMax: Math.min(1, roundCoord(area.yMax + 0.02)),
  };
}

function pickTemplate(pool: readonly RoomTemplate[], rng: RoomRng): RoomTemplate {
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

/**
 * A fresh room behind `doorId`: randomly selects one of the 20 painted room templates
 * and flips it horizontally 50% of the time for 40 unique room layouts.
 */
export function generateRoomLayout(
  doorId: string,
  rng: RoomRng = Math.random,
  roomTypeFilter?: RoomType,
): GeneratedRoomLayout {
  const pool = roomTypeFilter ? ROOM_TEMPLATES.filter((t) => t.roomType === roomTypeFilter) : ROOM_TEMPLATES;
  const tpl = pickTemplate(pool, rng);
  return {
    doorId,
    roomType: tpl.roomType,
    variantId: tpl.variantId,
    mirrored: rng() < 0.5,
  };
}

function isUnit(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

/** Checks whether a saved object matches the older shell+props `GeneratedRoomLayout` schema */
function isLegacyShellRoomLayout(o: Record<string, unknown>): o is { roomType: RoomType; props: unknown[] } {
  if (o.variantId !== undefined) return false;
  if (!isRoomType(o.roomType) || !Array.isArray(o.props)) return false;
  if (o.props.length < 1 || o.props.length > MAX_ROOM_HOTSPOTS) return false;
  return o.props.every((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const p = raw as Record<string, unknown>;
    return (
      typeof p.propId === 'string' &&
      typeof p.zoneId === 'string' &&
      isUnit(p.x) &&
      isUnit(p.y) &&
      isUnit(p.scale) &&
      p.scale > 0 &&
      typeof p.flipX === 'boolean'
    );
  });
}

/** Deterministic PRNG seeded from a string so migrating an old save stays pure & consistent */
function seededRngFromKey(key: string): RoomRng {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Validates a saved layout. Supports the current `{ variantId, roomType, mirrored }` schema,
 * and transparently upgrades valid legacy shell+props layouts (missing `variantId`) to a fresh
 * painted room template of the same room type. Rejects corrupted entries with `null`.
 */
export function parseRoomLayout(v: unknown, doorId: string, rng?: RoomRng): GeneratedRoomLayout | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;

  if (o.variantId !== undefined) {
    if (!isRoomVariantId(o.variantId)) return null;
    const tpl = ROOM_TEMPLATE_MAP[o.variantId];
    if (!isRoomType(o.roomType) || o.roomType !== tpl.roomType) return null;
    if (typeof o.mirrored !== 'boolean') return null;
    return {
      doorId,
      roomType: tpl.roomType,
      variantId: tpl.variantId,
      mirrored: o.mirrored,
    };
  }

  if (isLegacyShellRoomLayout(o)) {
    const legacySeed = `${doorId}:${o.roomType}:${o.props.length}`;
    return generateRoomLayout(doorId, rng ?? seededRngFromKey(legacySeed), o.roomType);
  }

  return null;
}

/** Back button copy returning from an apartment room into its hallway or lobby */
export function roomBackLabel(floor: DownstairsFloorId): string {
  return floor === 1 ? '← Back to Lobby' : `← Back to Floor ${floor}`;
}

/** Resets a room traveler's pose & walk frame cleanly back to idle while keeping their spot */
export function resetRoomTravelerPose<T extends { pose: string; walkFrame: number }>(
  actor: T,
): Omit<T, 'pose'> & { pose: 'idle' } {
  return { ...actor, pose: 'idle', walkFrame: 0 };
}

/** Traveler entry stance near the room doorway side (kept clear of the left frame edge) */
export function roomEntryPoint(): { x: number; y: number } {
  return { x: 0.21, y: ROOM_FLOOR_Y };
}

/** Traveler sprite height as a fraction of room stage height, with perspective depth & anatomical pose scaling */
export function roomTravelerScale(y: number, pose: 'idle' | 'walk' | RoomActionPose): number {
  const t = Math.max(0, Math.min(1, (y - 0.72) / 0.24));
  const standing = 0.39 * (0.88 + 0.36 * t);
  return Math.round(standing * ROOM_POSE_HEIGHT_SCALE[pose] * 10000) / 10000;
}

/** Stand target in front of a hotspot on the clear front floor strip, plus whether to face right toward it */
export function roomStandTarget(hotspotSpot: Pick<RoomHotspot, 'x' | 'w' | 'standX'>): {
  x: number;
  y: number;
  facingRight: boolean;
} {
  const x = roundCoord(Math.min(ROOM_FLOOR_BOUNDS.xMax, Math.max(ROOM_FLOOR_BOUNDS.xMin, hotspotSpot.standX)));
  const centerX = hotspotSpot.x + hotspotSpot.w / 2;
  return {
    x,
    y: ROOM_FLOOR_Y,
    facingRight: centerX >= x,
  };
}
