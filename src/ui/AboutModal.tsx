import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playHover } from '../game/audio/soundEngine.ts';
import { UI_ASSETS } from '../game/data/media.ts';

export interface AboutModalProps {
  onClose: () => void;
}

const HOW_TO_PLAY = [
  'Click anywhere on the floor to walk there.',
  'Click things left behind to search boxes, clear weeds, light the fire, or build.',
  'Rest by your shelter as Day turns to Dusk, then sleep through the Night.',
];

export default function AboutModal({ onClose }: AboutModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const crestImgRef = useRef<HTMLImageElement>(null);
  const [crestVisible, setCrestVisible] = useState(false);

  /* Promote into the browser Top Layer (`#top-layer`) so no Title/HUD layer can paint over or wash out the card */
  useLayoutEffect(() => {
    const img = crestImgRef.current;
    if (img?.complete && img.naturalWidth > 0) setCrestVisible(true);

    const el = dialogRef.current;
    if (!el) return;
    if (typeof el.showModal === 'function') {
      if (!el.open) el.showModal();
      return () => {
        if (el.open) el.close();
      };
    }
    el.setAttribute('open', '');
    return undefined;
  }, []);

  /* Close on Escape (capture phase ensures About closes before any background listener) */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const modal = (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ows-about-title"
      className="ows-about-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={onClose}
    >
      {/* Modal panel */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="ows-modal-card ows-about ows-about-card"
        style={{
          background: '#fbf6ee',
          backgroundColor: '#fbf6ee',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          opacity: 1,
          border: '1.5px solid var(--terra-200)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: '0 14px 42px rgba(61, 56, 50, 0.34)',
        }}
      >
        {/* Crest header (collapses emblem box cleanly if unavailable so the heading never sits indented) */}
        <div className={`ows-about-crest${crestVisible ? '' : ' ows-about-crest--no-icon'}`}>
          <img
            ref={crestImgRef}
            src={UI_ASSETS.logoEmblem}
            alt=""
            width={52}
            height={52}
            draggable={false}
            onLoad={() => setCrestVisible(true)}
            onError={() => setCrestVisible(false)}
            style={
              crestVisible
                ? { flexShrink: 0, filter: 'drop-shadow(0 2px 6px rgba(48, 38, 30, 0.25))' }
                : { position: 'absolute', width: 0, height: 0, opacity: 0, pointerEvents: 'none' }
            }
          />
          <h2
            id="ows-about-title"
            style={{
              fontFamily: 'var(--font-game-title)',
              color: 'var(--charcoal)',
              lineHeight: 1.15,
              margin: 0,
              padding: 0,
              textIndent: 0,
            }}
          >
            One Warm Spot
          </h2>
        </div>

        {/* Story and tips stack on tall screens, sit side by side on short landscape phones */}
        <div className="ows-about-story">
          <p>
            The sky went quiet after the fall, and everyone kept moving. You climbed an old
            apartment stairwell, found a sunlit rooftop with a cold fire ring and a sagging
            tarp—and decided to stay.
          </p>

          <p>
            <strong>One Warm Spot</strong> is a calm, solo shelter-restoration game. There are
            no timers to fear, no raids, and no wrong pace—just gather what's left behind,
            build a warmer shelter, and watch the sky turn.
          </p>
        </div>

        <div className="ows-about-tips">
          <h3
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.05rem',
              color: 'var(--terra-600)',
              marginBottom: 'var(--space-sm)',
            }}
          >
            How to play
          </h3>
          <ul style={{ paddingLeft: 'var(--space-lg)', color: 'var(--charcoal)' }}>
            {HOW_TO_PLAY.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>

        <div className="ows-about-footer">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>One Warm Spot · v0.1</span>
          <button
            onClick={onClose}
            onMouseEnter={playHover}
            onFocus={playHover}
            style={{
              background: 'var(--accent)',
              color: '#fff',
              padding: 'var(--space-sm) var(--space-lg)',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
