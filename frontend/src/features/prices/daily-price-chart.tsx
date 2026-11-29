"use client";

import { useEffect, useRef, useState } from "react";
import type { IChartApi, Time } from "lightweight-charts";
import type { DailyBar } from "../../lib/daily-prices";
import { dailyChartData } from "./chart-data";

export function DailyPriceChart({ rows }: { rows: readonly DailyBar[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [failedRows, setFailedRows] = useState<readonly DailyBar[]>();
  const unavailable = failedRows === rows;

  useEffect(() => {
    const host = container.current!;
    let disposed = false;
    let chart: IChartApi | undefined;

    function removeChart() {
      chart?.remove(); // Also disconnects the library's autoSize observer.
      chart = undefined;
      host.replaceChildren();
    }

    import("lightweight-charts").then(({ createChart, CandlestickSeries, HistogramSeries, createTextWatermark }) => {
      if (disposed) return;
      const { candles, volumes } = dailyChartData(rows);
      // The library first paints on an animation frame, outside this setup error boundary.
      if (!document.createElement("canvas").getContext("2d")) throw new Error("2D canvas unavailable.");
      chart = createChart(host, {
        autoSize: true,
        layout: { attributionLogo: false, panes: { enableResize: false, separatorColor: "#94a3b8" } },
        timeScale: {
          lockVisibleTimeRangeOnResize: true, tickMarkMaxCharacterLength: 10,
          tickMarkFormatter: (time: Time) => typeof time === "string" ? time : null,
        },
      });
      const price = chart.addSeries(CandlestickSeries, {
        upColor: "#0f766e", downColor: "#b45309", borderVisible: false,
        wickUpColor: "#0f766e", wickDownColor: "#b45309", priceLineVisible: false, lastValueVisible: false,
      });
      const volume = chart.addSeries(HistogramSeries, {
        color: "#475569", base: 0, priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false,
      }, 1);
      price.setData(candles);
      volume.setData(volumes);
      price.getPane().setStretchFactor(2);
      createTextWatermark(volume.getPane(), {
        horzAlign: "left", vertAlign: "top", lines: [{ text: "Volume", fontSize: 13, color: "#334155" }],
      });
      // Pad short ranges with space (not invented dates) so bars stay readable.
      if (rows.length < 8) {
        const center = (rows.length - 1) / 2;
        chart.timeScale().setVisibleLogicalRange({ from: center - 4, to: center + 4 });
      } else {
        chart.timeScale().fitContent();
      }
    }).catch(() => {
      if (disposed) return;
      removeChart();
      setFailedRows(rows);
    });

    return () => { disposed = true; removeChart(); };
  }, [rows]);

  return <figure className="mt-5" aria-labelledby="daily-chart-title">
    <h3 id="daily-chart-title" className="font-semibold">Daily price and volume</h3>
    <figcaption className="mb-2 text-sm">Candlesticks above, volume below. Only saved trading dates are shown. Exact values are in the table.</figcaption>
    <div ref={container} hidden={unavailable} aria-hidden="true" className="h-80 w-full" />
    {unavailable && <p role="status">Chart unavailable. Saved prices are still available in the table.</p>}
    <p className="mt-1 text-xs">TradingView Lightweight Charts™ · Copyright © 2025 <a href="https://www.tradingview.com/" className="text-teal-800 underline">TradingView, Inc.</a></p>
  </figure>;
}
