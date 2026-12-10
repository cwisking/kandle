/**
 * Time left until the current candle closes, shown under the last price on the price axis.
 *
 * The engine draws the extra line (candle.priceMark.last.extendTexts) and redraws it every
 * second; the text comes from the chart's formatExtendText, which knows the chart's period.
 */
import type { CandleLastPriceMarkExtendTextStyle, Chart, Period } from 'klinecharts';

const PERIOD_MS: Record<string, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
};

/** Length of one bar in milliseconds, or null for periods without a fixed length (months, years). */
export function periodMs(period: Pick<Period, 'type' | 'span'> | null | undefined): number | null {
  if (!period) return null;
  const unit = PERIOD_MS[period.type];
  return unit ? unit * period.span : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 0:42 under a minute, 59:59 under an hour, 23:59:59 under a day, then 3d 04:12:09. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

/**
 * Countdown text for the bar that opened at barStart. Empty, so nothing is drawn, when that
 * bar has already closed: a quiet market, replay, or imported history.
 */
export function countdownText(barStart: number, period: Pick<Period, 'type' | 'span'> | null | undefined, now = Date.now()): string {
  const length = periodMs(period);
  if (length === null) return '';
  const left = barStart + length - now;
  if (left <= 0 || left > length) return '';
  return formatCountdown(left);
}

/** The line under the last price. Its background follows the price label's up or down colour. */
export const COUNTDOWN_TEXT: CandleLastPriceMarkExtendTextStyle = {
  show: true,
  position: 'below_price',
  updateInterval: 1000,
  style: 'fill',
  color: '#ffffff',
  size: 11,
  family: 'Helvetica Neue',
  weight: 'normal',
  paddingLeft: 4,
  paddingRight: 4,
  paddingTop: 2,
  paddingBottom: 3,
  borderColor: 'transparent',
  borderStyle: 'solid',
  borderSize: 0,
  borderDashedValue: [2, 2],
  borderRadius: 2,
};

/** Makes the chart's last-price line show the countdown for its own period. */
export function enableCandleCountdown(chart: Chart): void {
  chart.setFormatter({
    formatExtendText: ({ type, data }) => (type === 'last_price' ? countdownText(data.timestamp, chart.getPeriod()) : ''),
  });
}
