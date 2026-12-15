"use strict";

// Browser regression check for file:// and the published subdirectory.
// No search leaves the page and no API or partner key is required.
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const { today } = require("../assets/fares");
const { encode } = require("../assets/trip");
const { sites } = require("../assets/sites");

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const published = process.argv.includes("--published");
    const root = published ? "https://aboao.github.io/FareScope/" : pathToFileURL(resolve(__dirname, "../index.html")).href;
    const page = await browser.newPage({ locale: "zh-TW", timezoneId: "Asia/Taipei", reducedMotion: "reduce" });
    // Load only the deployed static files. Shared links and the search button
    // can both start live searches. Exercise those separately with fixtures.
    if (published) await page.route("**/*", route => {
      const req = route.request();
      return req.method() === "GET" && req.url().startsWith(root) ? route.continue() : route.abort();
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => { if (response.status() >= 400) errors.push(response.url()); });
    const field = id => page.locator("#" + id);
    const click = id => field(id).click();
    const future = offset => new Date(Date.parse(today()) + offset * 86400000).toISOString().slice(0, 10);
    const trip = { origin: "TPE", destination: "LAX", departure: future(13), returnDate: future(17), view: "seller" };
    const legacy = "?" + new URLSearchParams(trip);
    const compact = encode({ ...trip, adults: 1, cabin: "economy", direct: false }, "seller");
    for (const link of [legacy, legacy.replaceAll("&", "\\&"), compact]) {
      await page.goto(root + link);
      assert.equal(await field("results").getAttribute("aria-busy"), "false");
      assert.equal(await field("destination").getAttribute("value"), "LAX");
      assert.equal(await field("departure-date").inputValue(), trip.departure);
      assert.equal(await field("return-date").inputValue(), trip.returnDate);
      assert.equal(await field("by-seller").getAttribute("aria-pressed"), "true");
      assert.ok(await field("load-error").isHidden());
      assert.ok(await field("archive-error").isHidden());
      await page.locator("#search:enabled").waitFor();
      const rows = await page.locator("#price-chart .chart-row").count();
      await click("search");
      await page.locator("#search:enabled").waitFor();
      assert.equal(await field("by-seller").getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#price-chart .chart-row").count(), rows);
      if (published) assert.equal(new URL(page.url()).search, compact);
    }
    console.log(await field("progress").innerText(), await field("site-count").innerText());
    await click("more-sites");
    assert.equal(await page.locator(".site").count(), sites.length);
    await field("site-search").fill("長榮");
    assert.match(await field("sites").innerText(), /長榮航空/);
    await click("destination");
    await field("airport-search").fill("SFO");
    await field("airport-search").press("Enter");
    assert.equal(await field("destination").getAttribute("value"), "SFO");
    await field("adults").selectOption("3");
    await field("cabin").selectOption("business");
    await click("open-quote");
    await field("seller").fill("測試");
    await field("airline").fill("長榮航空");
    await field("amount").fill("99000");
    await page.locator("#quote-form [type=submit]").click();
    assert.match(await field("price-chart").innerText(), /99,000/);
    assert.ok(await field("export-xlsx").isEnabled());
    for (const width of [1440, 1024, 901, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + "px");
    }
    await page.locator("#price-chart .chart-row").first().click();
    assert.ok(await field("mobile-details").isVisible());
    await click("details-close");
    await field("return-date").fill(future(18));
    assert.doesNotMatch(await field("price-chart").innerText(), /99,000/);
    assert.deepEqual(errors, []);
    console.log("FareScope browser checks passed", root);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
