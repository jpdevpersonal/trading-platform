import { expect, test } from "@playwright/test";
import type { PriceHistory } from "../../src/lib/daily-prices";
import { expectAlignedBars } from "./assert-chart";

const sample = "50000000-0000-0000-0000-000000000001";
const msft = "20000000-0000-0000-0000-000000000002";
const filters = `instrument=${sample}&from=2026-10-30&to=2026-11-06`;

test("saved details remain usable without a canvas context", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(`/price-history?${filters}`);
  await expect(page.getByText(/Chart unavailable/)).toBeVisible();
  await expect(page.getByRole("table").getByRole("rowheader")).toHaveCount(3);
  await expect(page.getByText(/Last successful refresh for this stock:/)).toContainText("2026-11-28T15:00:00Z");
  await expect(page.getByRole("figure").locator("canvas")).toHaveCount(0);
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(page).toHaveURL("http://localhost:3000/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`/price-history?${filters}`);
  await expect(page.getByText(/Chart unavailable/)).toBeVisible();
  expect(errors).toEqual([]);
});

for (const timezoneId of ["America/Los_Angeles", "Pacific/Auckland"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });
    test("reads only saved sessions across DST, selection, resize, reload and retry", async ({ page }) => {
      const errors: string[] = [];
      const reads: string[] = [];
      // Capture the real time-axis and pane labels painted by Chromium in each timezone.
      await page.addInitScript(() => {
        const paint = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
          if (text === "Volume" || /^\d{4}-\d\d-\d\d$/.test(text)) this.canvas.dataset.chartLabel = text;
          return paint.call(this, text, ...args);
        };
      });
      page.on("pageerror", error => errors.push(error.message));
      // Strict Mode can start and abort a mount read; only a finished GET supplied data.
      page.on("requestfinished", req => {
        const url = new URL(req.url());
        if (url.port === "5080" && url.pathname.endsWith("/daily-prices")) reads.push(url.search);
      });
      page.on("request", req => {
        const url = new URL(req.url());
        const localApi = url.origin === "http://localhost:5080" &&
          /^\/api\/v1\/(?:health|instruments(?:\/[\da-f-]+(?:\/daily-prices)?)?)$/.test(url.pathname);
        const localPageOrAsset = url.origin === "http://localhost:3000" &&
          (["/", "/price-history", "/favicon.ico"].includes(url.pathname) || url.pathname.startsWith("/_next/"));
        if ((!localApi && !localPageOrAsset) || req.method() !== "GET") {
          errors.push(`${req.method()} ${url.origin}${url.pathname}`);
        }
      });
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().includes(`${sample}/daily-prices?`)),
        page.goto(`/price-history?${filters}`),
      ]);
      expect(response.status()).toBe(200);
      const saved: PriceHistory = await response.json();
      const chart = page.getByRole("figure", { name: "Daily price and volume" });
      const table = page.getByRole("table");
      const listing = page.getByRole("combobox", { name: "Listing" });
      const from = page.getByLabel("From (inclusive)");
      const to = page.getByLabel("To (inclusive)");
      const region = page.getByRole("region", { name: "Scrollable daily prices" });
      const dates = ["2026-11-06", "2026-11-02", "2026-10-30"];
      await expect(table.getByRole("rowheader")).toHaveText(dates);
      expect(saved.items.map(row => row.tradingDate)).toEqual(dates);
      for (const row of saved.items) {
        await expect(table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: row.tradingDate }) })
          .getByRole("cell")).toHaveText([row.open, row.high, row.low, row.close, row.volume]);
      }
      await expectAlignedBars(chart, 3, [0, 2]);
      await expect(chart.getByRole("link", { name: "TradingView, Inc." })).toBeVisible();
      await page.setViewportSize({ width: 360, height: 800 });
      await expectAlignedBars(chart, 3, [0, 2]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByRole("status")).toHaveText("Saved daily prices loaded.");
      for (const target of [listing, from, to, region]) {
        for (let step = 0; step < 35 && !await target.evaluate(el => el === document.activeElement); step++) {
          await page.keyboard.press("Tab");
        }
        await expect(target).toBeFocused();
        await expect(target).toHaveCSS("outline-style", "solid");
      }
      await page.keyboard.press("End");
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => region.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      expect(reads).toHaveLength(1);
      await to.fill("2026-10-30");
      await expect(table.getByRole("rowheader")).toHaveText(["2026-10-30"]);
      await expectAlignedBars(chart, 1, [0]);
      await expect(chart.locator('canvas[data-chart-label="2026-10-30"]')).toBeVisible();
      await expect(chart.locator('canvas[data-chart-label="Volume"]')).toBeVisible();
      await expect(page.getByText(/Last successful refresh for this stock:/))
        .toHaveText(/2026-11-28T15:00:00Z \(UTC\), range 2026-10-30 to 2026-11-06/);
      await expect(page.getByText("Latest trading date in this view: 2026-10-30")).toBeVisible();
      const url = page.url();
      await page.reload();
      await expectAlignedBars(chart, 1, [0]);
      await expect(listing).toHaveValue(sample);
      await expect(from).toHaveValue("2026-10-30");
      await expect(to).toHaveValue("2026-10-30");
      expect(page.url()).toBe(url);
      expect(reads).toHaveLength(3);

      await page.getByRole("button", { name: "Next listings" }).click();
      await listing.selectOption(msft);
      await expect(page.getByRole("heading", { name: /Microsoft/ })).toBeVisible();
      await expect(table.getByRole("cell", { name: "587.5", exact: true })).toBeVisible();
      await expectAlignedBars(chart, 1, [0]);
      await to.fill("2026-10-29");
      await expect(page.getByRole("button", { name: "Retry saved prices" })).toBeVisible();
      await expect(chart).toHaveCount(0);
      await expect(table).toHaveCount(0);
      const [retry] = await Promise.all([
        page.waitForResponse(r => r.url().includes(`${msft}/daily-prices?`)),
        page.getByRole("button", { name: "Retry saved prices" }).click(),
      ]);
      expect(retry.status()).toBe(400);
      await to.fill("2026-11-06");
      await expectAlignedBars(chart, 1, [0]);
      await from.fill("2026-11-01");
      await expect(page.getByText(/No saved rows in this range/)).toBeVisible();
      await expect(chart).toHaveCount(0);
      await expect(table).toHaveCount(0);
      await page.getByRole("button", { name: "Previous listings" }).click();
      await listing.selectOption({ label: "S-01 · XAAA · USD · Sample" });
      await expect(page.getByText(/No imports yet/)).toBeVisible();
      await expect(chart).toHaveCount(0);
      await expect(table).toHaveCount(0);
      await listing.selectOption(sample);
      await expectAlignedBars(chart, 2, [1]);
      await page.getByRole("link", { name: "Back to Dashboard" }).click();
      await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
      await page.goBack();
      await expectAlignedBars(chart, 2, [1]);
      await expect(chart).toHaveCount(1);
      expect(errors).toEqual([]);
    });
  });
}
