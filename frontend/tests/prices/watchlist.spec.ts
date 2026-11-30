import { expect, test, type Locator, type Page } from "@playwright/test";
import { defaultPriceRange, type InstrumentPage, type PriceHistory } from "../../src/lib/daily-prices";
import type { Watchlist } from "../../src/lib/watchlist";
import { expectAlignedBars } from "./assert-chart";

const api = "http://localhost:5080/api/v1";
const msft = "20000000-0000-0000-0000-000000000002";

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 80 && !await target.evaluate(element => element === document.activeElement); step++)
    await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS("outline-style", "solid");
}

async function activate(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

for (const width of [1280, 360]) {
  test(`durable keyboard watchlist, later-page saved history and empty history at ${width}px`, async ({ page, request, browser }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    const catalogue: InstrumentPage = await (await request.get(`${api}/instruments`)).json();
    const sample = catalogue.items.find(stock => stock.symbol === "S-01")!;
    expect(sample.isSample).toBe(true);
    for (const id of [sample.id, msft]) expect((await request.delete(`${api}/watchlist/items/${id}`)).status()).toBe(204);
    const writes: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", req => {
      const url = new URL(req.url());
      if (!["http://localhost:3000", "http://localhost:5080"].includes(url.origin))
        errors.push(`Unexpected origin: ${url.origin}`);
      if (req.method() !== "GET") writes.push(`${req.method()} ${url.pathname}`);
      if (req.headers().authorization) errors.push("Unexpected authorization header");
    });

    await page.goto("/");
    await activate(page, page.getByRole("main").getByRole("link", { name: "Watchlists", exact: true }));
    await expect(page).toHaveURL("/watchlists");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Watchlists");
    await expect(page.getByRole("navigation").getByRole("link", { name: "Watchlists" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Back to Dashboard" })).toBeVisible();
    const members = page.getByRole("region", { name: "Your watchlist" });
    await expect(members.getByText(/Your watchlist is empty/)).toBeVisible();
    const selector = page.getByRole("combobox", { name: "Catalogue listing" });
    await expect(selector).toBeEnabled();
    await tabTo(page, selector);
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(selector).toHaveValue(sample.id);
    await activate(page, page.getByRole("button", { name: "Add S-01 / XAAA" }));
    await expect(members.getByRole("listitem")).toHaveCount(1);
    await expect(members.getByText("S-01 / XAAA / USD / Sample")).toBeVisible();
    await activate(page, page.getByRole("button", { name: "Next listings" }));
    await expect(page.getByRole("status", { name: "Catalogue status" })).toHaveText("Catalogue page 2 loaded.");
    await tabTo(page, selector);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(selector).toHaveValue(msft);
    await activate(page, page.getByRole("button", { name: "Add MSFT / XNAS" }));
    await expect(members.getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("status", { name: "Watchlist status" })).toHaveText("Membership checked: MSFT / XNAS is watched.");
    const expectedMembers: Watchlist = await (await request.get(`${api}/watchlist`)).json();
    expect(expectedMembers.items.map(stock => stock.id)).toEqual([sample.id, msft]);
    await page.reload();
    await expect(members.getByRole("listitem")).toHaveCount(2);
    expect(writes).toEqual([`PUT /api/v1/watchlist/items/${sample.id}`, `PUT /api/v1/watchlist/items/${msft}`]);

    const open = members.getByRole("link", { name: "Open MSFT / XNAS price history" });
    await expect(open).toHaveAttribute("href", `/price-history?instrument=${msft}`);
    const defaults = defaultPriceRange();
    const initialRead = page.waitForResponse(async response => response.url().includes(`${msft}/daily-prices?`)
      && await response.finished() === null);
    await activate(page, open);
    expect((await initialRead).status()).toBe(200);
    await expect(page.getByRole("combobox", { name: "Listing" })).toHaveValue(msft);
    await expect(page.getByRole("combobox", { name: "Listing" })).toContainText("MSFT");
    await expect(page.getByLabel("From (inclusive)")).toHaveValue(defaults.from);
    await expect(page.getByLabel("To (inclusive)")).toHaveValue(defaults.to);
    await page.getByLabel("From (inclusive)").fill("2026-10-30");
    const savedRead = page.waitForResponse(async response => {
      const url = new URL(response.url());
      return url.pathname.endsWith(`${msft}/daily-prices`) && url.searchParams.get("to") === "2026-10-30"
        && await response.finished() === null;
    });
    await page.getByLabel("To (inclusive)").fill("2026-10-30");
    const saved: PriceHistory = await (await savedRead).json();
    expect(saved.instrumentId).toBe(msft);
    expect(saved.items).toHaveLength(1);
    const row = saved.items[0];
    await expect(page.getByRole("table").getByRole("rowheader")).toHaveText([row.tradingDate]);
    await expect(page.getByRole("table").getByRole("cell")).toHaveText([row.open, row.high, row.low, row.close, row.volume]);
    await expectAlignedBars(page.getByRole("figure", { name: "Daily price and volume" }), 1, [0]);
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Listing" })).toHaveValue(msft);
    await expect(page.getByRole("table").getByRole("rowheader")).toHaveText(["2026-10-30"]);
    await page.goBack();
    await expect(page).toHaveURL("/watchlists");
    await expect(members.getByRole("listitem")).toHaveCount(2);
    await activate(page, members.getByRole("link", { name: "Open S-01 / XAAA price history" }));
    await expect(page.getByRole("combobox", { name: "Listing" })).toHaveValue(sample.id);
    await expect(page.getByLabel("From (inclusive)")).toHaveValue(defaults.from);
    await expect(page.getByText(/No imports yet/)).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await page.goBack();
    await expect(members.getByRole("listitem")).toHaveCount(2);
    expect(writes).toHaveLength(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await activate(page, members.getByRole("button", { name: "Remove MSFT / XNAS" }));
    await expect(members.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Reload watchlist" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Reload watchlist" })).toHaveCSS("outline-style", "solid");
    const fresh = await browser.newContext({ viewport: { width, height: 800 } });
    try {
      const reopened = await fresh.newPage();
      await reopened.goto("http://localhost:3000/watchlists");
      const list = reopened.getByRole("region", { name: "Your watchlist" });
      await expect(list.getByRole("listitem")).toHaveCount(1);
      await expect(list.getByRole("link", { name: "Open S-01 / XAAA price history" })).toBeVisible();
      const persisted: Watchlist = await (await request.get(`${api}/watchlist`)).json();
      expect(persisted.items).toEqual([sample]);
    } finally {
      await fresh.close();
    }
    await activate(page, page.getByRole("button", { name: "Next listings" }));
    await expect(page.getByRole("status", { name: "Catalogue status" })).toHaveText("Catalogue page 2 loaded.");
    await tabTo(page, selector);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await activate(page, page.getByRole("button", { name: "Add MSFT / XNAS" }));
    await expect(members.getByRole("listitem")).toHaveCount(2);
    const readded: Watchlist = await (await request.get(`${api}/watchlist`)).json();
    expect(readded).toEqual(expectedMembers);
    expect(writes).toEqual([
      `PUT /api/v1/watchlist/items/${sample.id}`, `PUT /api/v1/watchlist/items/${msft}`,
      `DELETE /api/v1/watchlist/items/${msft}`, `PUT /api/v1/watchlist/items/${msft}`,
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    for (const id of [sample.id, msft]) expect((await request.delete(`${api}/watchlist/items/${id}`)).status()).toBe(204);
  });
}
