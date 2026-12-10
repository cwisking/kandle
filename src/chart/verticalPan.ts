import type { Chart } from 'klinecharts';
import { CANDLE_PANE, priceAxisCallbacks, setPanOffset } from './priceRange';

export { shiftRange } from './priceRange';
/** Pixels the pointer must travel before a drag counts as a vertical pan. */
const THRESHOLD = 3;

export interface VerticalPan {
  /** Back to the automatic price range. */
  reset(): void;
  /** Current shift as a fraction of the visible price range. */
  offset(): number;
  /** Tell the pan that a drawing is being dragged so it stays out of the way. */
  setOverlayBusy(busy: boolean): void;
  dispose(): void;
}

/**
 * TradingView style panning: dragging the plot up or down moves the chart without
 * changing the price scale. Dragging sideways still scrolls time. Double click
 * the price axis to go back to the automatic range.
 */
export function enableVerticalPan(chart: Chart, host: HTMLElement): VerticalPan {
  let offset = 0;
  let overlayBusy = false;
  let startY = 0;
  let lastY = 0;
  let active = false;
  let panning = false;

  setPanOffset(chart, 0);
  chart.overrideYAxis({ paneId: CANDLE_PANE, ...priceAxisCallbacks(chart) });
  const refresh = (): void => {
    setPanOffset(chart, offset);
    chart.resize();
  };

  const inBox = (e: MouseEvent, part: 'main' | 'yAxis'): boolean => {
    const box = chart.getSize(CANDLE_PANE, part);
    if (!box) return false;
    const host_ = host.getBoundingClientRect();
    const x = e.clientX - host_.left;
    const y = e.clientY - host_.top;
    return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
  };

  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || !inBox(e, 'main')) return;
    active = true;
    panning = false;
    startY = lastY = e.clientY;
  };
  const move = (e: PointerEvent): void => {
    if (!active || overlayBusy || !(e.buttons & 1)) return;
    if (!panning) {
      if (Math.abs(e.clientY - startY) < THRESHOLD) return;
      panning = true;
    }
    const height = chart.getSize(CANDLE_PANE, 'main')?.height ?? 0;
    if (height <= 0) return;
    offset += (e.clientY - lastY) / height;
    lastY = e.clientY;
    refresh();
  };
  const up = (): void => {
    active = false;
    panning = false;
  };
  const dbl = (e: MouseEvent): void => {
    if (offset === 0 || !inBox(e, 'yAxis')) return;
    offset = 0;
    refresh();
  };

  host.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  host.addEventListener('dblclick', dbl);

  return {
    reset() {
      if (offset === 0) return;
      offset = 0;
      refresh();
    },
    offset: () => offset,
    setOverlayBusy(busy) {
      overlayBusy = busy;
    },
    dispose() {
      host.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      host.removeEventListener('dblclick', dbl);
    },
  };
}
