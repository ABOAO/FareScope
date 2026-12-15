"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { build } = require("../scripts/build-gas");
const gas = require("../assets/gas");

const script = build();
const endpoint = "https://script.google.com/macros/s/FareScope_Test-1234567890/exec";
const schema = "farescope-v1";
const trip = { origin: "TPE", destination: "YUL", departure: "2095-12-28", returnDate: "2096-01-01",
  cabin: "economy", adults: 1, direct: false };
const fields = query => Object.fromEntries(new URLSearchParams(query));
const status = (result, name) => result.sources.find(row => row.name === name)?.status;
const response = (code, html = "") => ({ getResponseCode: () => code, getContentText: () => html });

// Run the exact combined Code.gs, with no external calls or Google account.
// All mutable state is scoped to one simulated deployment.
function deployment() {
  const state = {
    date: "2095-12-20", cache: new Map(), ttl: [], properties: new Map(), formats: [],
    lockAvailable: true, locked: false, releases: 0, batches: [], fetch: () => response(503)
  };
  const services = {
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: text => ({ setMimeType: type => ({ text, type }) })
    },
    Utilities: { formatDate(date, zone, pattern) {
      state.formats.push([zone, pattern]);
      return state.date;
    } },
    LockService: { getScriptLock: () => ({
      tryLock() { state.locked = state.lockAvailable; return state.locked; },
      releaseLock() { state.locked = false; ++state.releases; }
    }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => state.properties.get(key) ?? null,
      setProperty(key, value) { state.properties.set(key, value); }
    }) },
    CacheService: { getScriptCache: () => ({
      get: key => state.cache.get(key) ?? null,
      put(key, value, ttl) {
        if (state.cacheFull) throw new Error("cache full");
        state.ttl.push(ttl);
        state.cache.set(key, value);
      }
    }) },
    UrlFetchApp: { fetchAll(jobs) {
      state.batches.push({ jobs: JSON.parse(JSON.stringify(jobs)), locked: state.locked,
        reserved: state.budget()?.used });
      if (state.offline) throw new Error("transport failure");
      return jobs.map(({ url }) => state.fetch(url));
    } }
  };
  const ctx = vm.createContext(services, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(script, ctx);
  state.context = ctx;
  state.budget = () => JSON.parse(state.properties.get("fareBudget") || "null");
  state.get = (parameter, duplicates = {}) => {
    const parameters = Object.fromEntries(Object.entries(parameter).map(([key, value]) => [key, [value]]));
    const out = ctx.doGet({ parameter, parameters: { ...parameters, ...duplicates } });
    assert.equal(out.type, "application/json");
    const data = JSON.parse(out.text);
    assert.equal(data.schema, schema);
    return data;
  };
  state.search = changes => state.get(fields({ ...trip, ...changes }));
  return state;
}

function airlinePage(tenant = "ac", destination = "YUL") {
  const base = { __typename: "Fare", originAirportCode: "TPE", destinationAirportCode: destination,
    departureDate: trip.departure, returnDate: trip.returnDate, totalPrice: 28100, flightType: "ROUND_TRIP",
    travelClass: "ECONOMY", currencyCode: "TWD" };
  const fares = [base, { ...base, departureDate: "2095-12-29", totalPrice: 29500 },
    { ...base, returnDate: "2096-01-02", totalPrice: 21800 },
    { ...base, travelClass: "BUSINESS", totalPrice: 79500 }];
  const props = { pageProps: { tenant, apolloState: { data: { cards: { fares } } } } };
  return '<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({ props }) + "</script>";
}

test("generated web app handles health without contacting providers or spending quota", async () => {
  assert.equal(build(), script);
  const app = deployment();
  const signal = new AbortController().signal;
  await gas.check(endpoint, signal, async (url, options) => {
    assert.equal(url, endpoint + "?health=1");
    assert.equal(options.signal, signal);
    return Response.json(app.get(Object.fromEntries(new URL(url).searchParams)));
  });
  assert.deepEqual(app.get({ health: "1" }), { schema, ok: true });
  const repeated = app.get({ health: "1" }, { health: ["1", "1"] });
  assert.equal(repeated.error, "invalid");
  assert.equal(app.batches.length, 0);
  assert.equal(app.properties.size, 0);
});

test("doGet requires exactly seven unique scalar fields and Taipei-valid dates", () => {
  const app = deployment(), ok = fields(trip);
  const { returnDate, ...oneWay } = ok;
  for (const args of [
    {}, oneWay, { health: "1", origin: "TPE" }, { ...ok, callback: "test" },
    { ...ok, url: "https://example.org/" }, { ...ok, origin: "tpe" }, { ...ok, destination: "TPE" },
    { ...ok, departure: "2095-12-19" }, { ...ok, returnDate: "2095-12-27" },
    { ...ok, returnDate: "2096-02-30" }, { ...ok, cabin: "unknown" },
    { ...ok, adults: "0" }, { ...ok, adults: "10" }, { ...ok, adults: "1.0" },
    { ...ok, direct: "1" }, { ...ok, direct: true }
  ]) assert.equal(app.get(args).error, "invalid", JSON.stringify(args));
  assert.equal(app.get(ok, { cabin: ["economy", "business"] }).error, "invalid");
  assert.ok(app.formats.length > 0);
  for (const format of app.formats) assert.deepEqual(format, ["Asia/Taipei", "yyyy-MM-dd"]);
  assert.equal(app.batches.length, 0);
  assert.equal(app.budget(), null);
});

test("only known public hosts are fetched, with redirects disabled, after releasing the quota lock", () => {
  const app = deployment();
  const data = app.search({ destination: "SFO" });
  assert.equal(data.sources.length, 10);
  assert.equal(app.batches.length, 1);
  const [{ jobs, locked, reserved }] = app.batches;
  assert.equal(jobs.length, 10);
  assert.equal(locked, false);
  assert.equal(reserved, jobs.length);
  assert.equal(app.releases, 1);
  assert.deepEqual(new Set(jobs.map(job => new URL(job.url).hostname)), new Set(Object.values(gas.hosts)));
  for (const job of jobs) {
    assert.equal(new URL(job.url).protocol, "https:");
    assert.equal(job.method, "get");
    assert.equal(job.followRedirects, false);
    assert.equal(job.muteHttpExceptions, true);
    assert.equal(job.escaping, false);
    assert.ok(job.timeoutSeconds > 0);
  }
  const bad = deployment();
  bad.context.gasRequests = () => [{ name: "加拿大航空", url: "https://example.org/flights/" }];
  assert.equal(bad.search().error, "unavailable");
  assert.equal(bad.batches.length, 0);
  assert.equal(bad.budget(), null);
});

test("route caches reuse all dates but filter each response by actual days, stops, and cabin", () => {
  const app = deployment();
  app.fetch = () => response(200, airlinePage());
  const first = app.search();
  assert.deepEqual(first.offers.map(o => o.price), [28100]);
  assert.equal(first.offers[0].kind, "reference");
  assert.equal(first.offers[0].readAt, first.readAt);
  assert.equal(status(first, "加拿大航空"), "ok");
  assert.equal(status(first, "GoCarry"), "unsupported");
  assert.deepEqual(app.search({ departure: "2095-12-29", adults: 4 }).offers.map(o => o.price), [29500]);
  assert.deepEqual(app.search({ returnDate: "2096-01-02" }).offers.map(o => o.price), [21800]);
  const direct = app.search({ direct: true });
  assert.deepEqual(direct.offers, []);
  assert.equal(status(direct, "加拿大航空"), "empty");
  assert.deepEqual(app.search().offers, first.offers);
  assert.equal(app.batches.length, 1);
  assert.deepEqual(app.ttl, [600]);
  assert.equal(app.budget().used, 1);
  assert.deepEqual(app.search({ cabin: "business" }).offers.map(o => o.price), [79500]);
  assert.equal(app.batches.length, 2);
  assert.equal(app.budget().used, 2);
});

test("GoCarry cache separates dates, adult counts and direct filters, with no calls for unsupported queries", () => {
  const app = deployment();
  app.fetch = url => {
    const params = new URL(url).searchParams;
    const direct = params.has("direct_only") ?
      '<select name="direct_only"><option>不限</option><option value="1" selected>只看直飛</option></select>' : "";
    return response(200, '<input name="trip_mode" value="roundtrip" checked>' + direct +
      "出發：TPE 目的地：KHH 人數：" + params.get("passengers") + " 人 共 0 筆");
  };
  const read = changes => status(app.search({ destination: "KHH", ...changes }), "GoCarry");
  assert.equal(read({ adults: 9 }), "adults");
  assert.equal(read({ cabin: "business" }), "cabin");
  assert.equal(app.batches.length, 0);
  for (const changes of [{}, { adults: 2 }, { direct: true }, { departure: "2095-12-29" }, { returnDate: "2096-01-02" }]) {
    assert.equal(read(changes), "empty");
    assert.equal(read(changes), "empty");
  }
  assert.equal(app.cache.size, 5);
  assert.equal(app.budget().used, 5);
});

test("quota respects its exact boundary, cache hits, lock contention and the next Taipei day", () => {
  const app = deployment();
  app.properties.set("fareBudget", JSON.stringify({ date: app.date, used: 4999 }));
  app.fetch = () => response(200, airlinePage());
  assert.equal(status(app.search(), "加拿大航空"), "ok");
  assert.equal(app.budget().used, 5000);
  assert.equal(status(app.search({ cabin: "business" }), "加拿大航空"), "busy");
  assert.equal(status(app.search(), "加拿大航空"), "ok");
  assert.equal(app.batches.length, 1);
  assert.equal(app.releases, 2);
  assert.equal(app.locked, false);
  app.date = "2095-12-21";
  app.lockAvailable = false;
  assert.equal(status(app.search({ cabin: "business" }), "加拿大航空"), "busy");
  assert.equal(app.releases, 2);
  app.lockAvailable = true;
  assert.equal(status(app.search({ cabin: "business" }), "加拿大航空"), "ok");
  assert.deepEqual(app.budget(), { date: app.date, used: 1 });
});

test("a failed quota reservation releases the lock and prevents an unmetered fetch", () => {
  const app = deployment();
  app.context.PropertiesService.getScriptProperties = () => { throw new Error("temporarily unavailable"); };
  assert.deepEqual(app.search(), { schema, error: "unavailable" });
  assert.equal(app.releases, 1);
  assert.equal(app.locked, false);
  assert.equal(app.batches.length, 0);
});

test("HTTP, malformed HTML and transport failures preserve successful offers without caching errors", () => {
  const app = deployment();
  app.fetch = url => {
    const host = new URL(url).hostname;
    if (host === gas.hosts.星宇航空) return response(200, airlinePage("jx", "SFO"));
    if (host === gas.hosts.國泰航空) return response(403);
    if (host === gas.hosts.全日空) return response(429);
    if (host === gas.hosts.加拿大航空) return response(200, "temporary outage");
    return response(302);
  };
  const first = app.search({ destination: "SFO" });
  assert.equal(status(first, "星宇航空"), "ok");
  assert.equal(status(first, "國泰航空"), "blocked");
  assert.equal(status(first, "全日空"), "busy");
  assert.equal(status(first, "加拿大航空"), "error");
  assert.equal(status(first, "GoCarry"), "error");
  assert.equal(first.sources.length, 10);
  assert.equal(first.offers.length, 1);
  assert.equal(app.cache.size, 1);
  app.offline = true;
  const retry = app.search({ destination: "SFO" });
  assert.deepEqual(retry.offers, first.offers);
  assert.equal(retry.sources.filter(s => s.status === "error").length, 9);
  assert.equal(app.budget().used, 19);
  app.offline = false;
  app.cacheFull = true;
  app.fetch = () => response(200, airlinePage());
  assert.equal(app.search().offers.length, 1);
  assert.equal(app.cache.size, 1);
});

test("the client calls only a deployed HTTPS web app and forwards only the seven travel fields", async () => {
  assert.equal(gas.valid(endpoint), true);
  let calls = 0;
  const fail = () => { calls++; throw new Error("unexpected network"); };
  for (const url of [null, "", endpoint.replace("https:", "http:"), endpoint.replace("/exec", "/dev"),
    endpoint.replace("script.google.com", "example.org"), endpoint + "?health=1", endpoint + "#section",
    "https://script.google.com/macros/s/short/exec"]) {
    assert.equal(gas.valid(url), false);
    await assert.rejects(gas.check(url, undefined, fail), /網址/);
  }
  await assert.rejects(gas.search(endpoint, { ...trip, adults: 10 }, undefined, fail), /行程/);
  assert.equal(calls, 0);
  const app = deployment(), signal = new AbortController().signal;
  app.fetch = () => response(200, airlinePage());
  const read = async (query, expected) => gas.search(endpoint, query, signal, async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, endpoint);
    assert.equal([...parsed.searchParams].length, 7);
    assert.deepEqual(Object.fromEntries(parsed.searchParams), fields(expected));
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.cache, "no-store");
    return Response.json(app.get(Object.fromEntries(parsed.searchParams)));
  });
  const { cabin, adults, ...minimum } = trip;
  const result = await read({ ...minimum, note: "private", callback: "ignored" }, trip);
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].cabin, "經濟艙");
  assert.deepEqual((await read({ ...minimum, adults: undefined, cabin: undefined }, trip)).offers, result.offers);
  const business = { ...trip, cabin: "business", adults: 3 };
  const group = await read(business, business);
  assert.equal(group.offers[0].price, 79500);
  assert.equal(group.offers[0].adults, 1);
  assert.equal(group.offers[0].cabin, "商務艙");
  const direct = { ...trip, direct: true };
  assert.deepEqual((await read(direct, direct)).offers, []);
});

test("frontend rejects failed HTTP, non-JSON, wrong schema, errors and invalid result shapes", async () => {
  for (const fetchImpl of [
    async () => new Response("", { status: 503 }), async () => new Response("<html>unavailable</html>"),
    async () => Response.json({ schema: "unknown", offers: [], sources: [] }),
    async () => Response.json({ schema, error: "invalid" }),
    async () => Response.json({ schema, offers: {}, sources: [] }),
    async () => Response.json({ schema, offers: [], sources: null })
  ]) await assert.rejects(gas.search(endpoint, trip, undefined, fetchImpl));
  await assert.rejects(gas.check(endpoint, undefined, async () => Response.json({ schema, ok: "true" })));
});

test("frontend accepts only fresh same-trip references from a matching successful source", async () => {
  const seller = "加拿大航空", url = "https://www.aircanada.com/zh-tw/flights-from-taipei-to-montr%C3%A9al";
  const base = { ...trip, seller, url, kind: "reference", airline: seller, carrierCodes: ["AC", 7, "bad"],
    readAt: new Date().toISOString(), price: 28100, cabin: "經濟艙", stops: 0, details: "x".repeat(560) };
  const read = (offers, sources, q = trip) => gas.search(endpoint, q, undefined,
    async () => Response.json({ schema, sources, offers }));
  const success = [{ name: seller, status: "ok" }];
  const malformed = [
    { seller: [seller] }, { seller: "星宇航空" }, { url: "https://example.org/" },
    { url: url.replace("https://", "http://") }, { url: url.replace(".com/", ".com.example.org/") },
    { kind: "live" }, { adults: 2 }, { cabin: false }, { cabin: "商務艙" }, { cabin: undefined },
    { origin: "TSA" }, { destination: "SEA" }, { departure: "2095-12-29" }, { returnDate: "2096-01-02" },
    { price: -1 }, { price: 12.3 }, { price: "28100" }, { stops: -1 }, { airline: {} },
    { readAt: "unknown" }, { readAt: new Date(Date.now() - 16 * 60000).toISOString() },
    { readAt: new Date(Date.now() + 16 * 60000).toISOString() }
  ];
  const { offers } = await read([null, base, ...malformed.map(change => ({ ...base, ...change }))], success);
  assert.equal(offers.length, 1);
  assert.deepEqual(offers[0].carrierCodes, ["AC"]);
  assert.equal(offers[0].details.length, 500);
  assert.equal(offers[0].url, url);
  assert.equal(offers[0].kind, "reference");
  for (const sources of [[], [{ name: seller, status: "error" }], [{ name: seller, status: "other" }]]) {
    const data = await read([base], sources);
    assert.deepEqual(data.offers, []);
    assert.equal(status(data, seller), "error");
  }
  const nonDirect = [{ ...base, stops: 1 }, { ...base, stops: null }];
  assert.equal((await read(nonDirect, success)).offers.length, 2);
  assert.deepEqual((await read(nonDirect, success, { ...trip, direct: true })).offers, []);
  assert.equal((await read([{ ...base, cabin: null }], success)).offers.length, 1);
  assert.deepEqual((await read([{ ...base, cabin: null }], success, { ...trip, cabin: "business" })).offers, []);
});

test("frontend keeps each leg's departure time only when it falls on that leg's travel date", async () => {
  const seller = "GoCarry", url = "https://cheapfly.gocarry.tw/snapshot/12?passengers=1";
  const base = { ...trip, seller, url, kind: "reference", airline: "酷航 (TR)", cabin: null, stops: null,
    readAt: new Date().toISOString(), price: 7739, departureTime: "2095-12-28 14:25", returnTime: "2096-01-01 19:45" };
  const read = async row => (await gas.search(endpoint, trip, undefined,
    async () => Response.json({ schema, sources: [{ name: seller, status: "ok" }], offers: [row] }))).offers[0];
  const kept = await read(base);
  assert.equal(kept.departureTime, "2095-12-28 14:25");
  assert.equal(kept.returnTime, "2096-01-01 19:45");
  for (const [departureTime, returnTime] of [["2095-12-29 14:25", "2096-01-02 19:45"], ["2095-12-28 24:00", "2096-01-01"],
    [{ toString: () => "2095-12-28 14:25" }, "2096-01-01 19:45<script>"]]) {
    const dropped = await read({ ...base, departureTime, returnTime });
    assert.equal(dropped.price, 7739);
    assert.equal(dropped.departureTime, undefined);
    assert.equal(dropped.returnTime, undefined);
  }
});
