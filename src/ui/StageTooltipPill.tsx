import { useLayoutEffect, useRef, useState } from 'react';
import { clampTooltipPosition, uiScaleFor, uiTextScaleFor } from '../game/engine/stageFit.ts';

export interface StageTooltipPillProps {
  text: string;
  anchorX: number;
  anchorTopY: number;
  anchorBottomY?: number;
  viewW: number;
  viewH: number;
  className?: string;
}

/**
 * Crisp DOM hover tooltip pill clamped inside the viewport and clear of the top HUD row.
 * Measures its rendered box after mount/text changes so far-left and far-right spots never clip.
 */
export default function StageTooltipPill({
  text,
  anchorX,
  anchorTopY,
  anchorBottomY,
  viewW,
  viewH,
  className = 'ows-stage-tooltip',
}: StageTooltipPillProps) {
  const pillRef = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const uiScale = uiScaleFor(viewW, viewH);
  const textScale = uiTextScaleFor(uiScale);

  useLayoutEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const w = el.offsetWidth * textScale;
    const h = el.offsetHeight * textScale;
    setSize((prev) => (prev && Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5 ? prev : { w, h }));
  }, [text, textScale, viewW, viewH]);

  const fallbackW = Math.min(viewW - 24, (text.length * 7.5 + 24) * textScale);
  const fallbackH = 30 * textScale;
  const pos = clampTooltipPosition({
    anchorX,
    anchorTopY,
    anchorBottomY,
    pillWidth: size?.w ?? fallbackW,
    pillHeight: size?.h ?? fallbackH,
    viewW,
    viewH,
    uiScale,
  });

  return (
    <span
      ref={pillRef}
      role="tooltip"
      className={className}
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
      }}
    >
      {text}
    </span>
  );
}
