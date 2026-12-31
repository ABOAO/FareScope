"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { files: bundleFiles } = require("../scripts/bundle-extension");
const { sites, linkFor } = require("../assets/sites");
const manifest = require("../extension/manifest.json");

const root = path.resolve(__dirname, "..");
const source = file => fs.readFileSync(path.join(root, file), "utf8");
const query = {
  origin: "TPE", destination: "LAX", departure: "2095-12-28", returnDate: "2096-01-01",
  adults: 1, cabin: "economy", direct: false
};
const sender = {
  id: "extension", tab: { id: 1, active: true, windowId: 2 }, frameId: 0,
  url: "https://aboao.github.io/FareScope/"
};
const message = { type: "lookup", query };
const plain = data => JSON.parse(JSON.stringify(data));

test("manifest limits the bridge to FareScope and grants only the public search hosts", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["scripting"]);
  assert.deepEqual(manifest.host_permissions, ["https://www.google.com/*", "https://www.travel4u.com.tw/*",
    "https://tw.trip.com/*", "https://flight.eztravel.com.tw/*", "https://flight.liontravel.com/*",
    "https://www.tw.kayak.com/*", "https://www.wego.tw/*",
    "https://www.funtime.com.tw/*", "https://travel.line.me/*", "https://ed.ezfly.com/*"]);
  assert.deepEqual(manifest.content_scripts.map(script => script.matches), [["https://aboao.github.io/FareScope/*"]]);
  assert.equal(manifest.content_scripts[0].all_frames, false);
  assert.equal(manifest.externally_connectable, undefined);
});

// A fake runtime port. The worker side answers with one partial result and
// then the final one, the way the extension posts them.
function fakePort(name, sender, onPost) {
  const listeners = { message: new Set(), disconnect: new Set() };
  const port = {
    name, sender, posted: [], disconnected: false,
    onMessage: { addListener: fn => listeners.message.add(fn) },
    onDisconnect: { addListener: fn => listeners.disconnect.add(fn) },
    postMessage(data) { port.posted.push(plain(data)); onPost?.(data); },
    disconnect() { port.disconnected = true; },
    deliver: data => [...listeners.message].forEach(fn => fn(data)),
    close: () => [...listeners.disconnect].forEach(fn => fn())
  };
  return port;
}

function bridge() {
  const sent = [], events = [], handlers = {};
  const listen = (name, fn) => { handlers[name] = fn; };
  const form = { contains: node => node === controls.adults };
  const controls = {
    "filters-form": form, search: { form, contains: node => node === controls.search },
    origin: { value: query.origin }, destination: { value: query.destination },
    "departure-date": { value: query.departure }, "return-date": { value: query.returnDate },
    "direct-only": { checked: false }, adults: { value: "1" }, cabin: { value: "economy" }
  };
  let now = 0;
  const connect = ({ name }) => {
    const port = fakePort(name, null, data => {
      sent.push(plain(data));
      port.deliver({ type: "partial", offers: [], sources: [{ name: "Trip.com", status: "empty", count: 0 }] });
      port.deliver({ type: "done", offers: [], sources: [] });
    });
    return port;
  };
  const context = {
    document: { addEventListener: listen, visibilityState: "visible", getElementById: id => controls[id],
      dispatchEvent: event => events.push(event) },
    window: { addEventListener: listen }, performance: { now: () => now }, setTimeout: () => {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    chrome: { runtime: { connect } }
  };
  vm.runInNewContext(source("extension/bridge.js"), context);
  return {
    sent, events, expire: () => { now += 2001; },
    click: (trusted, onSearch = true) => handlers.click({
      type: "click", button: 0, isTrusted: trusted, target: onSearch ? controls.search : form
    }),
    enter: () => handlers.keydown({ type: "keydown", key: "Enter", target: controls.adults, isTrusted: true }),
    probe: () => handlers["farescope:probe"](),
    request: (patch = {}) => handlers["farescope:query"]({ detail: { requestId: "abc-1", query: { ...query, ...patch } } })
  };
}

test("probe, synthetic clicks, unrelated controls, changed inputs and expired gestures never start a search", async () => {
  const b = bridge();
  b.probe();
  assert.equal(b.events[0].type, "farescope:ready");
  await b.request();
  b.click(false);
  await b.request();
  b.click(true, false);
  await b.request();
  b.click(true);
  await b.request({ adults: 3 });
  b.expire();
  await b.request();
  assert.equal(b.sent.length, 0);
  b.click(true);
  await b.request({ url: "https://invalid.example/" });
  await b.request();
  assert.deepEqual(b.sent, [message]);
  assert.deepEqual(plain(b.events.slice(-2)), [
    { type: "farescope:partial", detail: { requestId: "abc-1", offers: [],
      sources: [{ name: "Trip.com", status: "empty", count: 0 }] } },
    { type: "farescope:result", detail: { requestId: "abc-1", offers: [], sources: [] } }
  ]);
  b.enter();
  await b.request();
  assert.equal(b.sent.length, 2);
});

function channel() {
  const callbacks = new Set();
  return { addListener: fn => callbacks.add(fn), removeListener: fn => callbacks.delete(fn),
    send: (...args) => [...callbacks].map(fn => fn(...args))[0] };
}

const hosts = { "www.google.com": "Google 航班", "www.travel4u.com.tw": "山富旅遊", "tw.trip.com": "Trip.com",
  "flight.eztravel.com.tw": "易遊網 ezTravel", "flight.liontravel.com": "雄獅旅遊", "www.tw.kayak.com": "KAYAK",
  "www.wego.tw": "Wego 與我旅遊" };
const tabSites = ["google", "travel4u", "kayak", "trip", "eztravel", "lion", "wego"];

function worker({ changeTab, readResult, fetchImpl, readSource = source, quote = query, fixedDate } = {}) {
  const created = [], removed = [], scripts = [], fetched = [];
  const runtime = { id: sender.id, onConnect: channel() };
  const tabs = {
    onActivated: channel(), onRemoved: channel(),
    async create(options) {
      const id = created.length + 10;
      created.push({ ...options, status: "complete", id });
      return { id };
    },
    async get(id) {
      const tab = created.find(t => t.id === id);
      return changeTab?.(tab, tabs) ?? tab;
    },
    async remove(id) { removed.push(id); }
  };
  const scripting = {
    async executeScript({ target, world, func, args }) {
      scripts.push({ target, world, func, args });
      const name = hosts[new URL(created.find(t => t.id === target.tabId).url).host];
      const result = {
        offers: [{ ...quote, seller: name, cabin: "經濟艙", price: 35000, airline: "測試航空",
          outboundOnly: true, outboundStops: 0, url: "https://invalid.example/", unrelated: "ignored" }],
        sources: [{ name, status: "ok", count: 1 }]
      };
      return [{ result: readResult?.(result, target.tabId) ?? result }];
    }
  };
  let clock = 0;
  const ctx = vm.createContext({
    URL, URLSearchParams, btoa, AbortController,
    Date: class extends Date {
      constructor(...args) { super(...(args.length || !fixedDate ? args : [fixedDate])); }
      static now() { return clock; }
    },
    // Short pauses advance the clock at once. Long safety timers never fire here.
    setTimeout: (fn, ms) => { if (ms < 10000) { clock += ms; queueMicrotask(fn); } return 0; },
    clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    fetch: async (url, init) => { fetched.push({ url, init }); return fetchImpl ? fetchImpl(url, init) : new Response("", { status: 500 }); },
    chrome: { runtime, tabs, scripting },
    importScripts: (...files) => { for (const file of files) vm.runInContext(readSource(file), ctx); }
  });
  vm.runInContext(readSource("extension/worker.js"), ctx);
  const connect = (patch = {}) => {
    const port = fakePort("lookup", { ...sender, ...patch });
    runtime.onConnect.send(port);
    return port;
  };
  return { created, removed, scripts, fetched, ctx, connect, extractor: ctx.VisibleFares.extract,
    request: (data = message) => new Promise(resolve => {
      const port = fakePort("lookup", sender, posted => {
        if (posted.type === "done") resolve({ ...plain(posted), partials: port.posted.filter(p => p.type === "partial") });
      });
      runtime.onConnect.send(port);
      port.deliver(data);
    }) };
}

test("the worker refuses unrelated pages, frames, hidden tabs, bad dates, injected URLs and invalid party sizes", () => {
  const w = worker();
  for (const patch of [{ frameId: 1 }, { id: "other" }, { tab: { ...sender.tab, active: false } },
    { url: "https://aboao.github.io/Other/" }, { url: "http://aboao.github.io/FareScope/" }]) {
    assert.equal(w.connect(patch).disconnected, true);
  }
  const named = fakePort("other", sender);
  w.ctx.chrome.runtime.onConnect.send(named);
  assert.equal(named.disconnected, true);
  for (const patch of [{ departure: "2095-02-31" }, { adults: 0 }, { cabin: "X" }, { destination: "XXX/path" },
    { expectedUrl: "https://invalid.example/" }]) {
    const port = w.connect();
    port.deliver({ ...message, query: { ...query, ...patch } });
    assert.equal(port.disconnected, true);
  }
  assert.deepEqual(w.created, []);
});

test("the worker opens only the generated background URLs, streams each site, serializes requests and closes owned tabs", async () => {
  const w = worker();
  const request = w.request();
  const second = await w.request();
  assert.ok(second.sources.length >= tabSites.length && second.sources.every(s => s.status === "busy"));
  const result = await request;
  const expected = tabSites.map(id => linkFor(sites.find(site => site.id === id), query).url);
  assert.deepEqual(w.created.map(t => t.url), expected);
  assert.ok(w.created.every(t => !t.active && t.windowId === 2));
  assert.ok(w.scripts.every(s => s.func === w.extractor && s.world === "ISOLATED"));
  assert.deepEqual(w.scripts.map(s => s.args[0].expectedUrl), expected);
  assert.deepEqual(result.offers.map(o => o.url), expected);
  assert.ok(result.offers.every(o => o.price === 35000 && !o.unrelated));
  assert.deepEqual(result.sources.slice(0, tabSites.length).map(s => s.name), tabSites.map(id => sites.find(s => s.id === id).name));
  assert.deepEqual(result.partials.flatMap(p => p.offers).map(o => o.url).sort(), [...expected].sort());
  assert.deepEqual(w.removed.sort((a, b) => a - b), tabSites.map((_, i) => 10 + i));
});

test("verification, changed routes and tabs taken over by the user are never read or closed", async () => {
  for (const changeTab of [
    tab => ({ ...tab, url: "https://www.google.com/sorry/index" }),
    tab => ({ ...tab, url: "https://www.travel4u.com.tw/member/login" }),
    tab => ({ ...tab, url: tab.url.replace("tfs=", "tfs=changed").replace("adult=1", "adult=2").replace("adults=1", "adults=2")
      .replace("Adt=1", "Adt=2").replace("sort=price", "sort=best") }),
    tab => ({ ...tab, active: true }),
    (tab, tabs) => { tabs.onActivated.send({ tabId: tab.id }); return tab; }
  ]) {
    const w = worker({ changeTab });
    assert.deepEqual((await w.request()).offers, []);
    assert.deepEqual(w.scripts, []);
    assert.deepEqual(w.removed, []);
  }
});

test("the worker retries loading results and preserves an independent blocked status", async () => {
  let calls = 0;
  const w = worker({ readResult: (result, id) => {
    if (id === 10 && ++calls > 1) return result;
    return { offers: [], sources: [{ name: result.sources[0].name, status: id === 10 ? "empty" : "blocked", count: 0 }] };
  } });
  const result = await w.request();
  assert.deepEqual(result.sources.slice(0, tabSites.length).map(s => s.status), ["ok", ...tabSites.slice(1).map(() => "blocked")]);
  assert.equal(result.offers.length, 1);
  assert.equal(w.scripts.length, tabSites.length + 1);
});

test("repeated empty results stop after the bounded wait and only the search tabs are cleaned up", async () => {
  const w = worker({ readResult: result => ({
    offers: [], sources: [{ ...result.sources[0], count: 0, status: "empty" }]
  }) });
  const result = await w.request();
  assert.deepEqual(result.sources.slice(0, tabSites.length).map(s => s.status), tabSites.map(() => "empty"));
  assert.ok(w.scripts.length > tabSites.length && w.scripts.length <= tabSites.length * 48);
  assert.deepEqual(w.removed.sort((a, b) => a - b), tabSites.map((_, i) => 10 + i));
});

test("closing FareScope stops opening tabs and posts nothing more than the final result", async () => {
  const w = worker({ changeTab: (tab, tabs) => { tabs.onRemoved.send(sender.tab.id); return tab; } });
  const result = await w.request();
  assert.deepEqual(result.offers, []);
  assert.deepEqual(result.partials, []);
});

// Test the actual user-downloadable binary, not just copies of its source.
const zip = path.join(root, "assets/farescope-extension.zip");
const zipPath = file => file.replace(/^extension\//, "");
const zipSource = file => execFileSync("unzip", ["-p", zip, zipPath(file)], { encoding: "utf8" });
test("downloadable extension exactly contains current allowlisted sources", () => {
  const entries = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split(/\r?\n/);
  assert.deepEqual(entries, bundleFiles);
  for (const file of bundleFiles) {
    const from = file.startsWith("assets/") ? file : "extension/" + file;
    assert.equal(zipSource(from), source(from), "stale packaged source: " + file);
  }
});
test("distributed extension accepts SFO local March 14, rejects March 13 at fixed UTC time", async () => {
  const local = { ...query, origin: "SFO", destination: "TPE",
    departure: "2027-03-14", returnDate: "2027-03-21" };
  const w = worker({ readSource: zipSource, quote: local, fixedDate: "2027-03-15T04:30:00Z" });
  const rejected = w.connect();
  rejected.deliver({ ...message, query: { ...local, departure: "2027-03-13" } });
  assert.equal(rejected.disconnected, true);
  assert.equal(w.created.length, 0);
  assert.equal(w.fetched.length, 0);
  const result = await w.request({ ...message, query: local });
  assert.ok(w.created.length > 0);
  assert.ok(result.offers.some(offer => offer.origin === "SFO" && offer.departure === local.departure && offer.price === 35000));
});
