"use strict";

// Reproduce a Pages cache miss with the real client and no external traffic.
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { chromium } = require("playwright-core");
const { pack } = require("../assets/archive");

const root = "https://aboao.github.io/FareScope/";
const trip = root + "?trip=TPE-SFO-20270301-20270331-1-economy-all-airline";
const now = "2026-12-15T02:00:00Z";
const archive = pack([{ departure: "2027-03-01", returnDate: "2027-03-30", price: 22000, readAt: now,
  kind: "reference", airline: "中華航空", seller: "中華航空", cabin: "經濟艙", url: "https://flights.china-airlines.com/" }], [], now);
const ezfly = "https://ed.ezfly.com/ProdWAIR4/api/proxy/query";
const line = "https://travel.line.me/content-api/flights/tickets:search";

function ezReply(body) {
  const legs = body.SEARCHLEG.map((leg, i) => ({ LEG_GROUP: i + 1, SEGMENT_LIST: [{
    DEPT_AIRPORT_CODE: leg.DepCityOrAirport, ARR_AIRPORT_CODE: leg.ArrCityOrAirport, DEP_DATE: leg.SEARCHDEPDATE,
    DEP_TIME: "1420", FLIGHT_TIME: 720, AIRLINE: "BR", AIRLINE_NAME: "長榮航空", FLIGHT_NUMBER: "00" + (i + 1),
    SERVICE_CLASS: "Economy"
  }] }));
  return { RESPONSE_SUMMARY: { IsSuccess: true }, WAIRPACKAGE_LIST: [{ LEG: legs,
    GRAND_TOTAL_PRICE: body.ADULT * 28000, PRICE: [{ PAX_TYPE: "ADULT", TKT_PRICE: 24000, TAX: 4000 }] }] };
}

function lineReply(body) {
  const [out, back] = body.flightSegments;
  const itineraryInfo = body.flightSegments.map(leg => [{ departAirport: leg.fromAirport, arriveAirport: leg.toAirport,
    marketingAirline: "UA", marketingAirlineName: "聯合航空", flightNumber: "872", clsType: 1 }]);
  return { success: true, data: { status: "UpdatesComplete",
    query: ["TPE", "SFO", "SFO", "TPE"].map(airportCode => ({ airportCode })),
    items: [{ itineraryInfo, sellCurrCode: "TWD", totalFare: 29000 * body.numOfAdult,
      departTime: out.departDate + "T16:35:00", returnDepartTime: back.departDate + "T12:15:00" }] } };
}

async function check(page) {
  await page.clock.setFixedTime(new Date(now));
  page.setDefaultTimeout(5000);
  const errors = [], calls = [];
  let pause, offline = false, limited = false, missingArchive = false;
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = req.url();
    if (url.startsWith(root) && req.method() === "GET") {
      const file = new URL(url).pathname.slice("/FareScope/".length) || "index.html";
      if (missingArchive && file === "assets/reference.js") return route.abort();
      if (file === "assets/reference.js") return route.fulfill({ contentType: "application/javascript",
        body: "globalThis.FareData = " + JSON.stringify({ routes: { "TPE-SFO": archive } }) });
      return route.fulfill({ path: resolve(__dirname, "..", file) });
    }
    if (req.method() !== "POST" || ![ezfly, line].includes(url)) {
      errors.push(url);
      return route.abort();
    }
    const body = req.postDataJSON();
    calls.push({ url, body });
    if (req.headers().referer) errors.push("unexpected referrer");
    if (pause && url === line) await pause;
    if (offline && url === ezfly) return route.abort();
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (limited && url === line) return route.fulfill({ status: 429, headers });
    return route.fulfill({ json: url === ezfly ? ezReply(body) : lineReply(body), headers });
  });
  const ready = () => page.locator("#search:enabled").waitFor();
  const chart = () => page.locator("#price-chart").innerText();
  for (const url of [root, root + "?trip=invalid", trip.replace("20270331", "20270330")]) {
    await page.goto(url);
    await ready();
  }
  assert.match(await chart(), /22,000/);
  assert.equal(calls.length, 0);

  await page.goto(trip);
  await ready();
  assert.deepEqual(calls.map(c => c.url).sort(), [ezfly, line]);
  assert.deepEqual(calls.find(c => c.url === line).body.flightSegments, [
    { fromAirport: "TPE", toAirport: "SFO", departDate: "2027-03-01" },
    { fromAirport: "SFO", toAirport: "TPE", departDate: "2027-03-31" }
  ]);
  assert.match(await chart(), /28,000/);
  assert.match(await chart(), /29,000/);
  assert.doesNotMatch(await chart(), /22,000/);
  assert.match(await page.locator("#ticket a.ticket-action").getAttribute("href"), /^https:\/\/ea\.ezfly\.com\//);
  assert.ok(await page.locator("#load-error").isHidden());
  await page.reload();
  await ready();
  assert.match(await chart(), /28,000/);
  assert.equal(calls.length, 2, "reloading should reuse the tab's matching fares");

  // An archived single-person price cannot answer a two-person request.
  await page.goto(trip.replace("20270331-1", "20270330-2"));
  await ready();
  assert.match(await chart(), /56,000/);
  assert.equal(calls.length, 4);
  await page.locator("#return-date").fill("2027-04-02");
  await page.locator("#adults").selectOption("3");
  assert.equal(calls.length, 4, "editing the form must not search");

  let release;
  pause = new Promise(resolve => { release = resolve; });
  const started = [ezfly, line].map(url => page.waitForRequest(url));
  await page.locator("#search").click();
  const [search] = await Promise.all(started);
  assert.equal(search.postDataJSON().ADULT, 3);
  await page.locator("#price-chart").getByText(/84,000/).waitFor();
  assert.ok(await page.locator("#search").isDisabled(), "LINE is still pending");
  await page.locator("#return-date").fill("2027-04-03");
  release();
  await ready();
  assert.ok(await page.locator("#empty").isVisible());
  assert.equal(calls.length, 6);
  await page.locator("#search").click();
  await ready();
  assert.match(await chart(), /84,000/);
  assert.match(await page.locator("#ticket").innerText(), /2027\/04\/03/);

  // A rate limit plus a network failure must not be presented as zero flights.
  offline = limited = true;
  await page.goto(trip.replace("20270331", "20270404"));
  await ready();
  assert.match(await page.locator("#empty").innerText(), /暫時無法/);
  assert.match(await page.locator("#statuses").textContent(), /LINE 旅遊.*已達查詢上限/);
  assert.ok(await page.locator("#flexible").isVisible());
  assert.equal(calls.length, 10);
  offline = false;
  await page.locator("#empty").getByRole("button", { name: "重新查詢" }).click();
  await ready();
  assert.match(await chart(), /28,000/);
  assert.doesNotMatch(await chart(), /29,000/);
  assert.match(await page.locator("#progress").innerText(), /LINE 旅遊.*已達查詢上限/);
  assert.equal(calls.length, 12);

  // A missing archive shouldn't prevent a lookup or erase it on retry.
  missingArchive = true;
  limited = false;
  await page.goto(trip.replace("20270331", "20270405"));
  await ready();
  assert.ok(await page.locator("#archive-error").isVisible());
  assert.match(await chart(), /29,000/);
  missingArchive = false;
  await page.locator("#retry-archive").click();
  await page.locator("#flexible").waitFor();
  assert.match(await chart(), /29,000/);
  assert.equal(calls.length, 14);

  // Even with an extension and an optional endpoint configured, a shared
  // link may only start the two public searches. Both fixtures are economy.
  await page.addInitScript(() => {
    sessionStorage.setItem("FareScope.gas.endpoint", "https://script.google.com/macros/s/fallback-test-123456/exec");
    document.addEventListener("farescope:probe", () => document.dispatchEvent(new Event("farescope:ready")));
    document.addEventListener("farescope:query", () => { throw Error("unexpected extension search"); });
  });
  await page.goto(trip.replace("economy-all-airline", "business-direct-seller"));
  await ready();
  assert.equal(calls.length, 16);
  const searchBody = calls.slice(-2).find(c => c.url === line).body;
  assert.deepEqual([searchBody.cabinClass, searchBody.maxTransferCount], [3, 0]);
  assert.match(await page.locator("#empty").innerText(), /尚無符合條件/);
  assert.ok(await page.locator("#comparison").isHidden());
  assert.deepEqual(errors, []);
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await check(await browser.newPage({ locale: "zh-TW", timezoneId: "Asia/Taipei", reducedMotion: "reduce" }));
    console.log("FareScope Pages fallback checks passed");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
