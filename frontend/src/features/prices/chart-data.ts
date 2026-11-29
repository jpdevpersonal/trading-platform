import type { CandlestickData, HistogramData } from "lightweight-charts";
import type { DailyBar } from "../../lib/daily-prices";

function plotNumber(decimal: string) {
  const value = Number(decimal);
  if (!Number.isFinite(value)) throw new Error("Daily value is outside the chart's numeric range.");
  return value;
}

export function dailyChartData(rows: readonly DailyBar[]) {
  const candles: CandlestickData<string>[] = [];
  const volumes: HistogramData<string>[] = [];
  // The saved snapshot is newest first. Only the chart needs oldest first.
  for (const { tradingDate: time, open, high, low, close, volume } of rows.toReversed()) {
    candles.push({ time, open: plotNumber(open), high: plotNumber(high), low: plotNumber(low), close: plotNumber(close) });
    const value = plotNumber(volume);
    volumes.push(value === 0 ? { time, value, color: "transparent" } : { time, value });
  }
  return { candles, volumes };
}
