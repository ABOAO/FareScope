"use strict";

const { validate, cabins } = require("../assets/fares");
const { sites, linkFor } = require("../assets/sites");
const { available } = require("./exact-fares");

// These are observations of public pages, never confirmed itineraries. Do not
// infer the return flight, number of stops or total duration from an outbound.
const providers = ["JL", "JX", "CX", "KE"].map(code => sites.find(site => site.carrierCode === code));
const names = providers.map(site => site.name);
const clean = text => text.replace(/\s+/g, " ").trim();
const chineseDate = date => date.replace("-", "年").replace("-", "月") + "日";
const shortDate = date => chineseDate(date).slice(2);
const amount = text => Number(text.replaceAll(",", ""));
const blocked = text => /驗證碼|確認要求確實|verify you are human|access denied|unusual traffic|captcha/i.test(text.slice(0, 550));

function correctForm({ origin, destination, departure, returnDate }, code, { text, inputs }) {
  const format = date => code === "JL" ? chineseDate(date) : code === "KE" ? shortDate(date) :
    code === "CX" ? date.split("-").reverse().join("/") : date.replaceAll("-", "/");
  const form = text.split("來回 expand_more ")[1]?.slice(0, 320);
  if (!form || !/^1 (乘客|旅客), 經濟艙 /.test(form)) return false;
  const start = form.indexOf(format(departure));
  if (start < 0 || form.indexOf(format(returnDate), start + 1) < 0) return false;
  return [origin, destination].every((airport, i) =>
    new RegExp("\\b" + airport + "\\b").test(inputs?.[i] || ""));
}

function jal(query, { text }) {
  // Only a complete fare card may supply the amount. The headline can refer
  // to another pair of dates, even when the booking form itself is correct.
  const card = /\(([A-Z]{3})\)\s*前往 [^()]{1,60}\(([A-Z]{3})\) (\d{4}年\d\d月\d\d日) - (\d{4}年\d\d月\d\d日) 價格低至 TWD\s*(\d{1,3}(?:,\d{3})*)\s*\* 搜尋於： [^/]{1,35} 來回 \/ 經濟艙 立即預訂/g;
  const offers = [];
  for (const [, from, to, out, back, price] of text.matchAll(card)) {
    if (from === query.origin && to === query.destination &&
        out === chineseDate(query.departure) && back === chineseDate(query.returnDate)) {
      offers.push({ price: amount(price), details: "日航官網近期查詢的來回經濟艙起價，請重新確認可訂機位及轉機次數。" });
    }
  }
  return offers;
}

// Korean Air shows the same kind of recent search card. The page states the
// amount is an estimate for one adult, including fuel surcharge and tax.
function korean(query, { text }) {
  if (!text.includes("顯示金額為1位成人包含燃油附加費與稅金的預測金額")) return [];
  const card = /\(([A-Z]{3})\)\s*至 [^()]{1,60}\(([A-Z]{3})\) (\d\d年\d\d月\d\d日) - (\d\d年\d\d月\d\d日) 最低價格 TWD\s*(\d{1,3}(?:,\d{3})*)\s*\* 有人看過 [^/]{1,35} 來回 \/ 經濟艙 立即訂票/g;
  const offers = [];
  for (const [, from, to, out, back, price] of text.matchAll(card)) {
    if (from === query.origin && to === query.destination &&
        out === shortDate(query.departure) && back === shortDate(query.returnDate)) {
      offers.push({ price: amount(price), taxes: "含稅",
        details: "大韓航空官網近期查詢的 1 位成人來回經濟艙預估價，含燃油附加費與稅金。請重新確認可訂機位及轉機次數。" });
    }
  }
  return offers;
}

function starlux(query, { booking, resultUrl }) {
  const url = new URL(resultUrl);
  if (url.origin !== "https://www.starlux-airlines.com" || url.pathname !== "/zh-TW/booking/search-result" ||
      url.searchParams.get("trip") !== "round-trip" ||
      !booking.includes("去程顯示之票價產品價格為「去回程最低票價組合」")) return [];
  const flight = /\b(JX\d{2,4}) 航班資訊 \d+ 小時 \d+ 分鐘 (\d{4}年\d\d?月\d\d?日) (\d\d:\d\d) ([A-Z]{3}) \d{4}年\d\d?月\d\d?日 (\d\d:\d\d) ([A-Z]{3}) [^起]{0,65}?經濟艙 \1-經濟艙 TWD (\d{1,3}(?:,\d{3})*) 起/g;
  const offers = [];
  for (const [, number, date, leave, from, arrive, to, price] of booking.matchAll(flight)) {
    if (from === query.origin && to === query.destination &&
        date.replace(/(\d+)(?=[月日])/g, n => n.padStart(2, "0")) === chineseDate(query.departure)) {
      offers.push({
        price: amount(price), outboundOnly: true, outboundStops: null, returnStops: null,
        departureTime: query.departure + " " + leave,
        details: "星宇官網去回程最低票價組合。去程 " + number + " " + leave + " " + from + " → " +
          arrive + " " + to + "，回程航司、班次與最終金額待確認。"
      });
    }
  }
  return offers;
}

function cathay(query, { booking, resultUrl }) {
  const url = new URL(resultUrl);
  const expected = {
    origin: query.origin, dest: query.destination, departureDate: query.departure, returnDate: query.returnDate,
    adult: "1", child: "0", infant: "0", cabin: "Y"
  };
  if (url.origin !== "https://book.cathaypacific.com" || url.pathname !== "/tsp/zh_TW/flight-selection" ||
      !Object.entries(expected).every(([key, value]) => url.searchParams.get(key) === value) ||
      !booking.includes("顯示的價格是每位成人的來回票價") || !booking.includes("排序和篩選 經濟客艙 ")) return [];
  // Skip the calendar and mixed-cabin columns. Require the first cabin
  // amount immediately following a concrete flight, never a nearby date.
  const flight = /(\d\d:\d\d) ([A-Z]{3}) \d+h \d+m (\d\d:\d\d) ([A-Z]{3}) (於[A-Z]{3}轉機|直飛) (CX\d{2,4}(?: CX\d{2,4})?) 檢視資料 由 TWD\s*(\d{1,3}(?:,\d{3})*)(?=\s)/g;
  const offers = [];
  for (const [, leave, from, arrive, to, transfer, number, price] of booking.matchAll(flight)) {
    if (from === query.origin && to === query.destination) {
      offers.push({
        price: amount(price), outboundOnly: true, outboundStops: transfer === "直飛" ? 0 : 1, returnStops: null,
        departureTime: query.departure + " " + leave,
        details: "國泰官網每人來回起價。去程 " + number + " " + leave + " " + from + " → " +
          arrive + " " + to + "，" + transfer + "。回程航司、班次與最終金額待確認。"
      });
    }
  }
  return offers;
}

async function readPortal(page, site, query, url) {
  const response = await page.goto(url, { waitUntil: "commit", timeout: 14000 });
  if (!response?.ok()) return { status: [403, 429].includes(response?.status()) ? "blocked" : "error" };
  const code = site.carrierCode;
  await page.waitForFunction(({origin, destination}) => {
    const inputs = Array.from(document.querySelectorAll("input")).filter(input => input.getClientRects().length);
    return /access denied|captcha|驗證碼/i.test(document.title) ||
      (document.body?.innerText.includes("來回") && inputs[0]?.value.includes(origin) &&
       inputs[1]?.value.includes(destination));
  }, {origin: query.origin, destination: query.destination}, { timeout: 12000 });
  const info = {
    text: clean(await page.locator("body").innerText()),
    inputs: await page.locator("input:visible").evaluateAll(elements => elements.slice(0, 2).map(el => el.value))
  };
  if (new URL(page.url()).origin !== new URL(site.url).origin || blocked(info.text)) return { status: "blocked" };
  if (!correctForm(query, code, info)) return { status: "unsupported" };
  if (code === "JL") return info;
  if (code === "KE") {
    // Unrelated cards show first. Wait for this date pair or the no-fare note.
    const dates = shortDate(query.departure) + " - " + shortDate(query.returnDate) + " 最低價格";
    await page.waitForFunction(dates => {
      const text = (document.body?.innerText || "").replace(/\s+/g, " ");
      return text.includes(dates) || text.includes("未找到符合您設定條件的價格");
    }, dates, { timeout: 10000 }).catch(() => {});
    return { ...info, text: clean(await page.locator("body").innerText()) };
  }
  // Only submit the prefilled public search. No flights are selected and no
  // traveller or order details are entered. Never persist the redirected URL.
  const button = code === "JX" ? "搜尋" : "搜索航班";
  await page.getByRole("button", { name: button, exact: true }).first().click({ timeout: 5000 });
  await page.waitForFunction(code => {
    const text = document.body?.innerText || "";
    return /驗證碼|Access Denied|沒有可用的航班|找不到符合/.test(text) ||
      (code === "JX" ? text.includes("去回程最低票價組合") && text.includes("航班資訊") : text.includes("檢視資料"));
  }, code, { timeout: 25000 });
  return { ...info, booking: clean(await page.locator("body").innerText()), resultUrl: page.url() };
}

async function search(query, { signal = AbortSignal.timeout(45000), fetchImpl = globalThis.fetch } = {}) {
  const output = (name, status, offers = []) => ({ source: { name, status, count: offers.length }, offers });
  const empty = status => ({ offers: [], sources: names.map(name => output(name, status).source) });
  if (validate(query, "") || query.direct || (query.adults ?? 1) !== 1 ||
      (query.cabin ?? "economy") !== "economy" || !["TPE", "TSA", "KHH", "RMQ"].includes(query.origin)) {
    return empty("unsupported");
  }
  const { origin, destination, departure, returnDate } = query;
  const native = fetchImpl === globalThis.fetch;
  const pending = providers.map(site => ({ site, ...linkFor(site, query) }));
  if (!pending.some(item => item.fields.includes("艙等"))) return empty("unsupported");
  let browser;
  const stop = () => browser?.close().catch(() => {});
  const results = [];
  async function lookup({ site, url, fields }) {
    const { carrierCode: code, name } = site;
    if (!fields.includes("艙等")) return output(name, "unsupported");
    let context;
    try {
      signal.throwIfAborted();
      let info;
      if (native) {
        context = await browser.newContext({ locale: "zh-TW", timezoneId: "Asia/Taipei", acceptDownloads: false });
        info = await readPortal(await context.newPage(), site, query, url);
      } else {
        // Offline tests supply visible text and the two airport fields.
        info = await fetchImpl(url, { signal, credentials: "omit" });
      }
      if (info.status) return output(name, info.status);
      if (blocked(info.text) || blocked(info.booking || "")) return output(name, "blocked");
      if (!correctForm(query, code, info)) return output(name, "unsupported");
      const parse = { JL: jal, JX: starlux, CX: cathay, KE: korean }[code];
      const best = parse(query, info).filter(x => Number.isSafeInteger(x.price) && x.price > 0)
        .sort((a, b) => a.price - b.price)[0];
      if (!best) return output(name, "empty");
      return output(name, "ok", [{
        ...best, kind: "reference", seller: name, airline: name, carrierCodes: [code],
        origin, destination, departure, returnDate, adults: 1, cabin: cabins.economy, stops: null,
        duration: null, url, readAt: new Date().toISOString()
      }]);
    } catch {
      return output(name, "error");
    } finally {
      await context?.close().catch(() => {});
    }
  }
  async function worker() {
    while (pending.length) results.push(await lookup(pending.shift()));
  }
  try {
    signal.throwIfAborted();
    if (native) {
      if (!available()) return empty("unsupported");
      const { chromium } = require("playwright-core");
      browser = await chromium.launch({ channel: "chrome", headless: true, chromiumSandbox: true, timeout: 7000 });
      signal.throwIfAborted();
      signal.addEventListener("abort", stop, { once: true });
    }
    await Promise.all([worker(), worker()]);
    results.sort((a, b) => names.indexOf(a.source.name) - names.indexOf(b.source.name));
    return { offers: results.flatMap(row => row.offers), sources: results.map(row => row.source) };
  } catch {
    return empty("error");
  } finally {
    signal.removeEventListener("abort", stop);
    await stop();
  }
}

module.exports = { search, names };
