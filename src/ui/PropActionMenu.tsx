import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { ResourceId } from '../game/types/game.ts';
import type { AssignableStationId, StationConfig } from '../game/data/scenes/types.ts';
import type { DayPhase, Weather } from '../game/types/game.ts';
import { RESOURCE_MAP } from '../game/data/resources.ts';
import { canAfford } from '../game/engine/progression.ts';
import {
  AXE_CRAFT_COST,
  nextStationTier,
  nextUnlockedStationTier,
  stationTierConfig,
  barrelCollect,
  planterHarvest,
} from '../game/engine/stations.ts';
import type { ContainerMenuRequest, SceneStationState, StationMenuAction } from '../game/renderer/shelterScene.ts';
import { playClick, playHover, playLocked } from '../game/audio/soundEngine.ts';
import { anchoredMenuStyle, useKeepInView } from './keepInView.ts';

export type { StationMenuAction };

export interface PropActionMenuProps {
  station: StationConfig;
  anchor: { x: number; y: number };
  dayPhase: DayPhase;
  /** Rain adds a bonus to the barrel's yield */
  weather: Weather;
  stationState: SceneStationState;
  resources: Record<ResourceId, number>;
  onAction: (stationId: string, action: StationMenuAction) => boolean;
  onClose: () => void;
}

const MENU_HALF_WIDTH = 185;
const FLIP_BELOW_Y = 148;

/** Close on Escape or a pointer press outside the menu */
function useMenuDismiss(rootRef: RefObject<HTMLDivElement | null>, onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, [rootRef, onClose]);
}

/** Anchor above the prop (or below it near the top of the screen), kept on-screen */
function menuStyle(anchor: { x: number; y: number }): CSSProperties {
  return anchoredMenuStyle(anchor, MENU_HALF_WIDTH, FLIP_BELOW_Y, 62, 10);
}

function CostInline({
  cost,
  resources,
}: {
  cost: Partial<Record<ResourceId, number>>;
  resources: Record<ResourceId, number>;
}) {
  const entries = Object.entries(cost) as [ResourceId, number][];
  if (entries.length === 0) return null;
  return (
    <span className="ows-prop-menu__cost">
      {entries.map(([id, n]) => (
        <span key={id} className={(resources[id] ?? 0) < n ? 'ows-cost-short' : undefined}>
          {n}
          {RESOURCE_MAP[id]?.emoji}
        </span>
      ))}
    </span>
  );
}

function missingHint(
  cost: Partial<Record<ResourceId, number>>,
  resources: Record<ResourceId, number>,
): string {
  const missing = (Object.entries(cost) as [ResourceId, number][])
    .filter(([id, n]) => (resources[id] ?? 0) < n)
    .map(([id, n]) => `${n - (resources[id] ?? 0)} ${RESOURCE_MAP[id]?.emoji ?? id}`);
  return missing.length ? `Need ${missing.join(' ')} more` : '';
}

function formatYields(gains: Partial<Record<ResourceId, number>>): string {
  return (Object.entries(gains) as [ResourceId, number][])
    .filter(([, v]) => v > 0)
    .map(([id, v]) => `+${v}${RESOURCE_MAP[id]?.emoji ?? id}`)
    .join(' ');
}

/**
 * PropActionMenu — Compact, frosted in-world contextual pill anchored above
 * a clicked rooftop station or empty blueprint spot.
 */
export default function PropActionMenu({
  station,
  anchor,
  dayPhase,
  weather,
  stationState,
  resources,
  onAction,
  onClose,
}: PropActionMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useMenuDismiss(rootRef, onClose);
  useKeepInView(rootRef, anchor.x, anchor.y);

  const tier = stationState.tiers[station.id] ?? 0;
  const currentCfg = stationTierConfig(station, tier);
  const rawNextCfg = nextStationTier(station, tier);
  const nextCfg = nextUnlockedStationTier(station, tier, stationState.terraceStage);
  const stageLockedNext = rawNextCfg && !nextCfg ? rawNextCfg : null;
  const busy = stationState.pending !== null;

  const style = menuStyle(anchor);

  const trigger = (action: StationMenuAction) => {
    if (onAction(station.id, action)) {
      playClick();
      onClose();
    } else {
      playLocked();
    }
  };

  /* Empty blueprint spot (tier 0) */
  if (!currentCfg && nextCfg) {
    const affordable = canAfford(nextCfg.cost, resources);
    const hint = affordable ? `Craft ${nextCfg.name}` : missingHint(nextCfg.cost, resources);
    return (
      <div
        ref={rootRef}
        className="ows-prop-menu"
        style={style}
        role="dialog"
        aria-label={`Craft ${nextCfg.name}`}
      >
        <div className="ows-prop-menu__title">
          <span>{station.icon}</span>
          <span>{nextCfg.name}</span>
        </div>
        <div className="ows-prop-menu__actions">
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--upgrade"
            disabled={!affordable || busy}
            title={hint}
            onMouseEnter={affordable && !busy ? playHover : undefined}
            onClick={() => trigger('upgrade')}
          >
            <span>Craft {nextCfg.name}</span>
            <CostInline cost={nextCfg.cost} resources={resources} />
          </button>
        </div>
        {!affordable && <p className="ows-prop-menu__hint">{hint}</p>}
      </div>
    );
  }

  /* Built station */
  const nextAffordable = nextCfg ? canAfford(nextCfg.cost, resources) : false;
  const upgradeHint = nextCfg
    ? nextAffordable
      ? `Upgrade to ${nextCfg.name}`
      : `${nextCfg.name} — ${missingHint(nextCfg.cost, resources)}`
    : '';

  const renderPrimaryButtons = () => {
    switch (station.id) {
      case 'sewing':
        return (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--primary"
            disabled={busy}
            onMouseEnter={!busy ? playHover : undefined}
            onClick={() => trigger('primary')}
          >
            <span>🧵 Mend</span>
          </button>
        );
      case 'workbench': {
        if (stationState.hasAxe) {
          return (
            <button
              type="button"
              className="ows-prop-menu__btn"
              disabled
              title="Axe crafted — break down wooden crates and clear boarded doors"
            >
              <span>🪓 Axe crafted ✓</span>
            </button>
          );
        }
        const axeAffordable = canAfford(AXE_CRAFT_COST, resources);
        const axeHint = axeAffordable
          ? 'Craft Axe to chop wooden crates & unboard doors'
          : missingHint(AXE_CRAFT_COST, resources);
        return (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--primary"
            disabled={!axeAffordable || busy}
            title={axeHint}
            onMouseEnter={axeAffordable && !busy ? playHover : undefined}
            onClick={() => trigger('craft-axe')}
          >
            <span>🔨 Craft Axe</span>
            <CostInline cost={AXE_CRAFT_COST} resources={resources} />
          </button>
        );
      }
      case 'grill':
        return (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--primary"
            disabled={busy}
            onMouseEnter={!busy ? playHover : undefined}
            onClick={() => trigger('primary')}
          >
            <span>🍳 Cook</span>
          </button>
        );
      case 'planter': {
        const ready = stationState.planterReady;
        const yields = formatYields(planterHarvest(tier));
        return (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--primary"
            disabled={!ready || busy}
            title={ready ? `Harvest ${yields}` : 'Growing — ready tomorrow'}
            onMouseEnter={ready && !busy ? playHover : undefined}
            onClick={() => trigger('primary')}
          >
            <span>{ready ? `🌱 Harvest ${yields}` : 'Growing — ready tomorrow'}</span>
          </button>
        );
      }
      case 'barrel': {
        const ready = stationState.barrelReady;
        const rainy = weather === 'rain';
        const yields = formatYields(barrelCollect(tier, weather));
        const label = rainy ? `🌧️ Rain-filled — Collect ${yields}` : `💧 Collect ${yields}`;
        return (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--primary"
            disabled={!ready || busy}
            title={ready ? (rainy ? `Rain-filled — collect ${yields}` : `Collect ${yields}`) : 'Filling — ready tomorrow'}
            onMouseEnter={ready && !busy ? playHover : undefined}
            onClick={() => trigger('primary')}
          >
            <span>{ready ? label : 'Filling — ready tomorrow'}</span>
          </button>
        );
      }
      case 'shelter': {
        const isNight = dayPhase === 'night';
        return (
          <>
            <button
              type="button"
              className="ows-prop-menu__btn ows-prop-menu__btn--primary"
              disabled={busy}
              title={isNight ? 'Sleep until morning' : 'Sit and read (+25 Stamina)'}
              onMouseEnter={!busy ? playHover : undefined}
              onClick={() => trigger('primary')}
            >
              <span>{isNight ? '🌙 Sleep' : '📖 Rest & Read'}</span>
            </button>
            <div className="ows-prop-menu__utility">
              <button
                type="button"
                className={`ows-prop-menu__btn ows-prop-menu__btn--brass${stationState.shelterFlipX ? ' ows-prop-menu__btn--brass-active' : ''}`}
                disabled={busy}
                aria-pressed={stationState.shelterFlipX}
                title={stationState.shelterFlipX ? 'Flip orientation (facing left)' : 'Flip orientation (facing right)'}
                onMouseEnter={!busy ? playHover : undefined}
                onClick={() => {
                  if (onAction('shelter', 'flip')) playClick();
                  else playLocked();
                }}
              >
                <svg className="ows-flip-icon" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
                  <line x1="10" y1="3" x2="10" y2="17" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 2" opacity="0.65" />
                  <polygon points="8,5 3,14 8,14" fill="currentColor" opacity="0.9" />
                  <polygon points="12,5 17,14 12,14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
                <span>Flip</span>
                <span className="ows-flip-dir" aria-hidden="true">
                  {stationState.shelterFlipX ? '◀' : '▶'}
                </span>
              </button>
              {stationState.terraceStage >= 3 && (
                <button
                  type="button"
                  className="ows-prop-menu__btn"
                  disabled={busy}
                  title="Move shelter to another corner"
                  onMouseEnter={!busy ? playHover : undefined}
                  onClick={() => trigger('move')}
                >
                  <span>📍 Move</span>
                </button>
              )}
            </div>
          </>
        );
      }
      case 'firepit': {
        if (!stationState.fireLit) {
          const hasTimber = (resources.timber ?? 0) >= 1;
          const rainyBlocked = weather === 'rain' && tier < 4;
          return (
            <button
              type="button"
              className={rainyBlocked ? 'ows-prop-menu__btn' : 'ows-prop-menu__btn ows-prop-menu__btn--primary'}
              disabled={!hasTimber || busy}
              title={
                rainyBlocked
                  ? "It's too wet to light an open fire right now."
                  : hasTimber
                    ? 'Light fire pit (1 🪵)'
                    : 'Need 1 🪵 more'
              }
              onMouseEnter={hasTimber && !busy ? playHover : undefined}
              onClick={() => trigger('primary')}
            >
              <span>🔥 Light</span>
              <CostInline cost={{ timber: 1 }} resources={resources} />
            </button>
          );
        }
        return (
          <>
            <button
              type="button"
              className="ows-prop-menu__btn ows-prop-menu__btn--primary"
              disabled={busy}
              title="Sit beside the warm fire"
              onMouseEnter={!busy ? playHover : undefined}
              onClick={() => trigger('sit')}
            >
              <span>🔥 Sit</span>
            </button>
            <button
              type="button"
              className="ows-prop-menu__btn"
              disabled={busy}
              title="Extinguish fire to save timber"
              onMouseEnter={!busy ? playHover : undefined}
              onClick={() => trigger('extinguish')}
            >
              <span>Extinguish</span>
            </button>
          </>
        );
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className="ows-prop-menu"
      style={style}
      role="dialog"
      aria-label={`${currentCfg?.name ?? station.id} actions`}
    >
      <div className="ows-prop-menu__title">
        <span>{station.icon}</span>
        <span>{currentCfg?.name}</span>
      </div>

      <div className="ows-prop-menu__actions">
        {renderPrimaryButtons()}

        {nextCfg && (
          <button
            type="button"
            className="ows-prop-menu__btn ows-prop-menu__btn--upgrade"
            disabled={!nextAffordable || busy}
            title={upgradeHint}
            onMouseEnter={nextAffordable && !busy ? playHover : undefined}
            onClick={() => trigger('upgrade')}
          >
            <span>Upgrade to {nextCfg.name}</span>
            <CostInline cost={nextCfg.cost} resources={resources} />
          </button>
        )}
      </div>

      {station.id === 'firepit' && !stationState.fireLit && weather === 'rain' && tier < 4 && (
        <p className="ows-prop-menu__hint">It's too wet to light an open fire right now.</p>
      )}
      {station.id === 'firepit' && tier >= 4 && (
        <p className="ows-prop-menu__hint">Sheltered stone hood keeps the flame lit in rain & wind.</p>
      )}
      {station.id === 'workbench' && !stationState.hasAxe && !canAfford(AXE_CRAFT_COST, resources) && (
        <p className="ows-prop-menu__hint">Craft Axe — {missingHint(AXE_CRAFT_COST, resources)}</p>
      )}
      {nextCfg && !nextAffordable && (
        <p className="ows-prop-menu__hint">{upgradeHint}</p>
      )}
      {stageLockedNext && (
        <p className="ows-prop-menu__hint">Restore the terrace further to unlock {stageLockedNext.name}</p>
      )}
    </div>
  );
}

export interface SlotBuildMenuProps {
  /** Stations not yet placed in any slot, in display order */
  stations: readonly StationConfig[];
  anchor: { x: number; y: number };
  resources: Record<ResourceId, number>;
  busy: boolean;
  /** Returns false if the scene couldn't start the build */
  onPick: (stationId: AssignableStationId) => boolean;
  onClose: () => void;
}

/**
 * SlotBuildMenu — opened from an empty "Build here" spot: one row per station
 * that hasn't been placed yet (icon, Tier 1 name, cost; dimmed when unaffordable).
 */
export function SlotBuildMenu({ stations, anchor, resources, busy, onPick, onClose }: SlotBuildMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useMenuDismiss(rootRef, onClose);
  useKeepInView(rootRef, anchor.x, anchor.y);

  return (
    <div
      ref={rootRef}
      className="ows-prop-menu"
      style={menuStyle(anchor)}
      role="dialog"
      aria-label="Choose what to build here"
    >
      <div className="ows-prop-menu__title">
        <span>🧰</span>
        <span>Build here</span>
      </div>
      <div className="ows-prop-menu__actions">
        {stations.map((station) => {
          const first = station.tiers[0];
          const id = station.assignableId;
          if (!first || !id) return null;
          const affordable = canAfford(first.cost, resources);
          const hint = affordable ? `Build ${first.name} here` : `${first.name} — ${missingHint(first.cost, resources)}`;
          return (
            <button
              key={station.id}
              type="button"
              className="ows-prop-menu__btn ows-prop-menu__btn--upgrade"
              disabled={!affordable || busy}
              title={hint}
              aria-label={hint}
              onMouseEnter={affordable && !busy ? playHover : undefined}
              onClick={() => {
                if (onPick(id)) {
                  playClick();
                  onClose();
                } else {
                  playLocked();
                }
              }}
            >
              <span>
                {station.icon} {first.name}
              </span>
              <CostInline cost={first.cost} resources={resources} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface ContainerActionMenuProps {
  menu: ContainerMenuRequest;
  anchor: { x: number; y: number };
  busy: boolean;
  onConfirm: (hotspotId: string, action: 'search' | 'clean' | 'chop') => boolean;
  onClose: () => void;
}

/** Floating Search / Clean / Break Down card anchored above a rooftop container */
export function ContainerActionMenu({ menu, anchor, busy, onConfirm, onClose }: ContainerActionMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useMenuDismiss(rootRef, onClose);
  useKeepInView(rootRef, anchor.x, anchor.y);

  const actionIcon = menu.action === 'clean' ? '🧹' : menu.action === 'chop' ? '🪓' : '🔍';

  return (
    <div
      ref={rootRef}
      className="ows-prop-menu"
      style={menuStyle(anchor)}
      role="dialog"
      aria-label={`${menu.title} — actions`}
    >
      <div className="ows-prop-menu__title">
        <span>{menu.icon}</span>
        <span>{menu.title}</span>
      </div>
      <div className="ows-prop-menu__actions">
        <button
          type="button"
          className="ows-prop-menu__btn ows-prop-menu__btn--primary"
          disabled={busy}
          onMouseEnter={busy ? undefined : playHover}
          onClick={() => {
            if (onConfirm(menu.hotspotId, menu.action)) {
              playClick();
              onClose();
            } else {
              playLocked();
            }
          }}
        >
          <span>
            {actionIcon} {menu.actionLabel}
          </span>
        </button>
      </div>
    </div>
  );
}
