import { expect, type Locator } from "@playwright/test";

// Inspect the painted plot, not just the presence of the library's canvases.
export async function expectAlignedBars(figure: Locator, count: number, nonzero: number[]) {
  await expect.poll(() => figure.evaluate((element, nonzero) => {
    type Run = { center: number; top: number; width: number };
    const candles: Run[] = [];
    const volumes: Run[] = [];
    for (const canvas of element.querySelectorAll("canvas")) {
      const box = canvas.getBoundingClientRect();
      if (box.width < element.clientWidth / 2 || !canvas.width || !canvas.height) continue;
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      for (const [runs, colors] of [
        [candles, [0x0f766e, 0xb45309]], [volumes, [0x475569]],
      ] as const) {
        let start = -1;
        for (let x = 0; x <= canvas.width; x++) {
          let painted = false;
          for (let i = x * 4; x < canvas.width && i < pixels.length; i += canvas.width * 4) {
            const rgb = pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2];
            if (pixels[i + 3] === 255 && colors.some(color => color === rgb)) { painted = true; break; }
          }
          if (painted && start < 0) start = x;
          if (!painted && start >= 0) {
            const scale = box.width / canvas.width;
            runs.push({ center: box.left + (start + x) / 2 * scale, top: box.top, width: (x - start) * scale });
            start = -1;
          }
        }
      }
    }
    return {
      candles: candles.length, volumes: volumes.length,
      readable: candles.every(bar => bar.width >= 3),
      aligned: nonzero.every((day, i) => volumes[i]?.top > candles[day]?.top &&
        Math.abs(volumes[i].center - candles[day].center) <= 2),
    };
  }, nonzero)).toEqual({ candles: count, volumes: nonzero.length, readable: true, aligned: true });
}
