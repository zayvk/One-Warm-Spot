import { describe, expect, it, vi } from 'vitest';
import {
  miniGameClose,
  shouldExitRoomOnEscape,
  shouldHandleMiniGameEscape,
} from '../../../ui/minigames/miniGameClose.ts';
import { applyEdgeMove, createDotsState, dotsStatus } from '../dotsAndBoxes.ts';

describe('closing a mini-game card', () => {
  it('cancels while the game is still running', () => {
    const finish = vi.fn();
    const cancel = vi.fn();
    miniGameClose(false, finish, cancel)();
    expect(cancel).toHaveBeenCalledOnce();
    expect(finish).not.toHaveBeenCalled();
  });

  it('reports the result once the game has ended, so a loss or a win is never dodged', () => {
    const finish = vi.fn();
    const cancel = vi.fn();
    miniGameClose(true, finish, cancel)();
    expect(finish).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
  });
});

describe('room Escape key guard (shouldExitRoomOnEscape)', () => {
  it('never exits the room while an active puzzle is open (even if DOM dialog check lags)', () => {
    expect(
      shouldExitRoomOnEscape({ key: 'Escape', hasActivePuzzle: true, hasOpenDialog: false }),
    ).toBe(false);
    expect(
      shouldExitRoomOnEscape({ key: 'Escape', hasActivePuzzle: true, hasOpenDialog: true }),
    ).toBe(false);
  });

  it('never exits the room when another modal dialog is open or on key repeat', () => {
    expect(
      shouldExitRoomOnEscape({ key: 'Escape', hasActivePuzzle: false, hasOpenDialog: true }),
    ).toBe(false);
    expect(
      shouldExitRoomOnEscape({ key: 'Escape', repeat: true, hasActivePuzzle: false, hasOpenDialog: false }),
    ).toBe(false);
  });

  it('ignores non-Escape keys and exits only when no mini-game or modal is open', () => {
    expect(
      shouldExitRoomOnEscape({ key: 'Enter', hasActivePuzzle: false, hasOpenDialog: false }),
    ).toBe(false);
    expect(
      shouldExitRoomOnEscape({ key: 'Escape', hasActivePuzzle: false, hasOpenDialog: false }),
    ).toBe(true);
  });

  it('closes Dots & Lines cleanly via Escape even mid-game during an AI ("Thinking…") turn', () => {
    const s1 = applyEdgeMove(createDotsState('cozy'), { dir: 'h', row: 0, col: 0 })!.state;
    expect(s1.turn).toBe('cpu');
    expect(dotsStatus(s1)).toBe('playing');

    const finish = vi.fn();
    const cancel = vi.fn();
    expect(shouldHandleMiniGameEscape('Escape', false, false)).toBe(true);
    expect(shouldHandleMiniGameEscape('Escape', true, false)).toBe(false);
    expect(shouldHandleMiniGameEscape('Escape', false, true)).toBe(false);
    miniGameClose(dotsStatus(s1) !== 'playing', finish, cancel)();
    expect(cancel).toHaveBeenCalledOnce();
    expect(finish).not.toHaveBeenCalled();
  });
});
