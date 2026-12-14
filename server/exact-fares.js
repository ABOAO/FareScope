"use strict";

const { existsSync } = require("node:fs");
const { validate } = require("../assets/fares");
const { linkFor, sites } = require("../assets/sites");
const { extract } = require("../assets/visible-fares");

const names = { travel4u: "山富旅遊", google: "Google 航班" };
const empty = (id, status) => ({ offers: [], sources: [{ name: names[id], status, count: 0 }] });

function available() {
  try { require.resolve("playwright-core"); } catch { return false; }
  if (process.platform === "darwin") return existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  if (process.platform === "win32") {
    return ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].some(key =>
      process.env[key] && existsSync(process.env[key] + "/Google/Chrome/Application/chrome.exe"));
  }
  return existsSync("/opt/google/chrome/chrome");
}

async function preview(page, id, query) {
  const response = await page.goto(query.expectedUrl, { waitUntil: "commit", timeout: 14000 });
  if (!response?.ok()) return empty(id, [403, 429].includes(response?.status()) ? "blocked" : "error");
  const status = await page.waitForFunction(({ site, url }) => {
    const expected = new URL(url);
    if (location.origin !== expected.origin || location.pathname !== expected.pathname ||
        /驗證碼|異常情況|確認要求確實|challenge|verification|just a moment|captcha/i.test(document.title) ||
        document.querySelector('iframe[title*="captcha" i], .g-recaptcha')?.getClientRects().length) return "blocked";
    const selector = site === "google" ? 'main, [role="main"]' : ".flight-wrap, .searched-info-summarize";
    const body = Array.from(document.querySelectorAll(selector)).filter(node => node.getClientRects().length)
      .map(node => node.innerText).join(" ");
    if (/查無符合|找不到符合|沒有符合|找不到任何航班/.test(body)) return "empty";
    if (site === "google" ? body.includes("來回票價") : body.includes("選擇去程")) return "ok";
    return false;
  }, { site: id, url: query.expectedUrl }, { polling: 450, timeout: id === "google" ? 15000 : 30000 });
  const state = await status.jsonValue();
  if (state !== "ok") return empty(id, state);
  if (id === "travel4u" && query.direct) {
    const direct = page.getByText(/^直飛\s*\(\d+\)$/).first();
    if (await direct.isVisible()) {
      await direct.click({ timeout: 2000 });
      await page.locator(".flight-wrap").filter({ hasText: "直飛" }).first().waitFor({ timeout: 2600 });
    }
  }
  const initial = await page.evaluate(extract, query);
  if (id !== "travel4u" || !initial.offers.length) return initial.sources.length ? initial : empty(id, "error");
  return previewReturns(page, query, initial);
}

async function previewReturns(page, query, initial) {
  // Preview the return list for one matching outbound, never select or book a return.
  const first = initial.offers[0];
  // A two-digit month/day in the same line is not an airline flight number.
  const flight = first.details.match(/\b(?:[A-Z][A-Z0-9]|\d[A-Z])-\d{1,4}(?=\s*\/)/)?.[0];
  if (!flight) return initial;
  try {
    const card = page.locator(".flight-wrap").filter({
      hasText: new RegExp(flight + "\\s*/\\s*" + first.cabin)
    }).first();
    await card.getByText("選擇去程", { exact: true }).click({ timeout: 2500 });
    await page.getByText("選擇回程", { exact: true }).first().waitFor({ timeout: 5000 });
    const paired = await page.evaluate(extract, query);
    if (!paired.offers.length) return initial;
    const rest = initial.offers.filter(o => !paired.offers.some(p => o.price === p.price &&
      o.departureTime === p.departureTime && p.details.startsWith(o.details.split("\n")[0])));
    const offers = [...paired.offers, ...rest];
    return { offers, sources: [{ name: names.travel4u, status: "ok", count: offers.length }] };
  } catch {
    return initial;
  }
}

async function search(query, { providers = Object.keys(names), fetchImpl = globalThis.fetch, signal } = {}) {
  const ids = [...new Set(providers.filter(id => Object.hasOwn(names, id)))];
  const allEmpty = status => ({ offers: [], sources: ids.flatMap(id => empty(id, status).sources) });
  if (!ids.length || validate(query, "")) return allEmpty("unsupported");
  const deadline = AbortSignal.timeout(45000);
  signal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  signal.throwIfAborted();
  let browser;
  const stop = () => browser?.close().catch(() => {});
  try {
    const native = fetchImpl === globalThis.fetch;
    if (native) {
      if (!available()) return allEmpty("unsupported");
      const { chromium } = require("playwright-core");
      browser = await chromium.launch({ channel: "chrome", headless: true, chromiumSandbox: true, timeout: 7000 });
      signal.throwIfAborted();
      signal.addEventListener("abort", stop, { once: true });
    }
    const results = await Promise.all(ids.map(async id => {
      const { url } = linkFor(sites.find(site => site.id === id), query);
      const scoped = { ...query, expectedUrl: url };
      let context;
      try {
        // The injectable reader supplies a rendered document in offline tests.
        if (!native) return extract(scoped, await fetchImpl(url, { signal, credentials: "omit" }));
        context = await browser.newContext({ locale: "zh-TW", timezoneId: "Asia/Taipei", acceptDownloads: false });
        return await preview(await context.newPage(), id, scoped);
      } catch {
        return empty(id, "error");
      } finally {
        await context?.close().catch(() => {});
      }
    }));
    return { offers: results.flatMap(r => r.offers), sources: results.flatMap(r => r.sources) };
  } catch {
    return allEmpty("error");
  } finally {
    signal.removeEventListener("abort", stop);
    await stop();
  }
}

module.exports = { search, available, previewReturns };
