/** The toolbar's opacity sliders, as a value and as a URL param.
 *
 *  Each slider holds two percentages — the page at rest and the page with
 *  something lit — so a link carries both, as `idle-selected` (`dim=70-30`).
 *  A pair at its defaults is left out, which keeps an ordinary link clean; a
 *  reader opening such a link sees their own stored sliders. */

/* The slider's bounds and step, mirrored by the `min`/`max`/`step` on the range
   inputs in the template and by the `--fill` calc in styles.scss
   (`.dim-slider-input`). */
const DIM_OPACITY_MIN = 10;
const DIM_OPACITY_MAX = 100;
const DIM_OPACITY_STEP = 10;

/** A slider's two values, as percentages inside its bounds. */
export interface DimOpacities {
  idle: number;
  selected: number;
}

const PAIR = /^(\d+)-(\d+)$/;

/** Onto the slider's scale. Rounding matters as much as the bounds: a value
 *  stored under a finer step, or typed into a link, would otherwise show its own
 *  number in the label while the input snaps elsewhere. */
export function clampDimOpacity(value: number): number {
  const stepped = Math.round(value / DIM_OPACITY_STEP) * DIM_OPACITY_STEP;
  return Math.min(DIM_OPACITY_MAX, Math.max(DIM_OPACITY_MIN, stepped));
}

/** The pair a link asks for, else `fallback` for a missing or malformed param. */
export function readOpacityParam(raw: string | null, fallback: DimOpacities): DimOpacities {
  const match = raw ? PAIR.exec(raw) : null;
  if (!match) return fallback;
  return { idle: clampDimOpacity(Number(match[1])), selected: clampDimOpacity(Number(match[2])) };
}

/** The param for a pair, or null when it sits at its defaults. */
export function writeOpacityParam(value: DimOpacities, defaults: DimOpacities): string | null {
  if (value.idle === defaults.idle && value.selected === defaults.selected) return null;
  return `${value.idle}-${value.selected}`;
}
