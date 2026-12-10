// Touch-target helpers. They only extend the pressable area (hitSlop); they never change layout or style.
export const MIN_TOUCH_TARGET = 44;

export type HitSlop = { top: number; bottom: number; left: number; right: number };

/** hitSlop that grows a width x height box up to the 44pt minimum, capped so neighbours are not swallowed. */
export function hitSlopFor(width: number, height: number, min = MIN_TOUCH_TARGET, cap = 12): HitSlop {
  const grow = (size: number) => Math.min(cap, Math.max(0, Math.ceil((min - size) / 2)));
  const horizontal = grow(width);
  const vertical = grow(height);
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}

export const HIT_SLOP_BUTTON: HitSlop = { top: 10, bottom: 10, left: 10, right: 10 };
export const HIT_SLOP_LINK: HitSlop = { top: 12, bottom: 12, left: 12, right: 12 };
