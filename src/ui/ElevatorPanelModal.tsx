import { useEffect, useRef } from 'react';
import {
  ELEVATOR_STOPS,
  isFloorUnlockedForStage,
  lockedFloorHint,
  type BuildingFloorId,
} from '../game/data/floors.ts';
import type { TerraceStage } from '../game/data/media.ts';
import { playClick, playHover } from '../game/audio/soundEngine.ts';

export interface ElevatorPanelModalProps {
  /** The floor the traveler is on (shown lit, not selectable) */
  current: BuildingFloorId;
  /** Rooftop terrace restoration stage (governs which building floors the lift can reach) */
  terraceStage?: TerraceStage;
  onSelect: (floor: BuildingFloorId) => void;
  onClose: () => void;
}

/**
 * Antique brass lift panel: one round glowing button per stop (R, 4, 3, 2, 1).
 * Unreachable floors stay dimmed with a quiet lock hint until the rooftop is restored further.
 * Closes on Cancel, a click outside the panel, or Escape.
 */
export default function ElevatorPanelModal({
  current,
  terraceStage = 1,
  onSelect,
  onClose,
}: ElevatorPanelModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    /* Start keyboard users on the first floor they can travel to */
    panelRef.current?.querySelector<HTMLButtonElement>('.ows-lift-btn:not(:disabled)')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="ows-lift-overlay"
      onPointerDown={(e) => {
        if (!panelRef.current?.contains(e.target as Node)) onClose();
      }}
    >
      <div ref={panelRef} className="ows-lift-panel" role="dialog" aria-modal="true" aria-label="Elevator — choose a floor">
        <div className="ows-lift-panel__plate">
          <span className="ows-lift-panel__screw" aria-hidden="true" />
          <span className="ows-lift-panel__title">Elevator</span>
          <span className="ows-lift-panel__screw" aria-hidden="true" />
        </div>

        <ul className="ows-lift-panel__stops">
          {ELEVATOR_STOPS.map((stop) => {
            const isCurrent = stop.id === current;
            const unlocked = isFloorUnlockedForStage(stop.id, terraceStage);
            const isLocked = !unlocked && stop.id !== 'R';
            const disabled = isCurrent || isLocked;
            const lockHint = isLocked && stop.id !== 'R' ? lockedFloorHint(stop.id) : null;
            return (
              <li key={stop.id}>
                <button
                  type="button"
                  className={`ows-lift-btn ${isCurrent ? 'ows-lift-btn--current' : ''} ${isLocked ? 'ows-lift-btn--locked' : ''}`}
                  disabled={disabled}
                  title={lockHint ?? undefined}
                  aria-label={
                    isCurrent
                      ? `${stop.label} (current floor)`
                      : lockHint
                        ? `${stop.label} — ${lockHint}`
                        : `Ride to ${stop.label}`
                  }
                  onMouseEnter={disabled ? undefined : playHover}
                  onClick={() => {
                    if (disabled) return;
                    playClick();
                    onSelect(stop.id);
                  }}
                >
                  <span className="ows-lift-btn__disc" aria-hidden="true">
                    {stop.button}
                  </span>
                  <span className="ows-lift-btn__main">
                    <span className="ows-lift-btn__label">{stop.label}</span>
                    {lockHint && <span className="ows-lift-btn__hint">{lockHint}</span>}
                  </span>
                  {isCurrent && <span className="ows-lift-btn__current">Current</span>}
                  {isLocked && (
                    <span className="ows-lift-btn__lock" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                        <rect x="3.5" y="7.2" width="9" height="6.8" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
                        <path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 5 0v1.9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <button type="button" className="ows-lift-panel__cancel" onClick={onClose} onMouseEnter={playHover}>
          Cancel
        </button>
      </div>
    </div>
  );
}
