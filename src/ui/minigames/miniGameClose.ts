import { useEffect, useRef } from 'react';

/**
 * Closing a mini-game (× or Escape). Before the game ends it simply cancels; once it has
 * ended it reports the result exactly like Continue — so a win is never thrown away and a
 * loss on a once-a-day spot can't be dodged by closing the card.
 */
export function miniGameClose(finished: boolean, finish: () => void, cancel: () => void): () => void {
  return finished ? finish : cancel;
}

/** Escape runs the latest `close` (registered once; the handler always sees current state) */
export function useMiniGameEscape(close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export interface RoomEscapeGuardInput {
  key: string;
  repeat?: boolean;
  hasActivePuzzle: boolean;
  hasOpenDialog: boolean;
}

/**
 * Guard for room-level Escape handling: only exit the apartment room back to the hallway
 * when no mini-game (`activePuzzle`) or dialog modal is open (and ignore key auto-repeat).
 */
export function shouldExitRoomOnEscape({
  key,
  repeat = false,
  hasActivePuzzle,
  hasOpenDialog,
}: RoomEscapeGuardInput): boolean {
  if (key !== 'Escape' || repeat) return false;
  return !hasActivePuzzle && !hasOpenDialog;
}
