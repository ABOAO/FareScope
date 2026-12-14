"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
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

test("manifest limits the bridge to FareScope and grants only the two public search hosts", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["scripting"]);
  assert.deepEqual(manifest.host_permissions, ["https://www.google.com/*", "https://www.travel4u.com.tw/*"]);
  assert.deepEqual(manifest.content_scripts.map(script => script.matches), [["https://aboao.github.io/FareScope/*"]]);
  assert.equal(manifest.content_scripts[0].all_frames, false);
  assert.equal(manifest.externally_connectable, undefined);
});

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
  const context = {
    document: { addEventListener: listen, visibilityState: "visible", getElementById: id => controls[id],
      dispatchEvent: event => events.push(event) },
    window: { addEventListener: listen }, performance: { now: () => now }, setTimeout: () => {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    chrome: { runtime: { sendMessage: async data => { sent.push(plain(data)); return { offers: [], sources: [] }; } } }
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
  assert.deepEqual(plain(b.events.at(-1)), { type: "farescope:result", detail: { requestId: "abc-1", offers: [], sources: [] } });
  b.enter();
  await b.request();
  assert.equal(b.sent.length, 2);
});

function channel() {
  const callbacks = new Set();
  return { addListener: fn => callbacks.add(fn), removeListener: fn => callbacks.delete(fn),
    send: (...args) => [...callbacks].map(fn => fn(...args))[0] };
}

function worker({ changeTab, readResult } = {}) {
  const created = [], removed = [], scripts = [];
  const runtime = { id: sender.id, onMessage: channel() };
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
      const name = target.tabId === 10 ? "Google 航班" : "山富旅遊";
      const result = {
        offers: [{ ...query, seller: name, cabin: "經濟艙", price: 35000, airline: "測試航空",
          outboundOnly: true, outboundStops: 0, url: "https://invalid.example/", unrelated: "ignored" }],
        sources: [{ name, status: "ok", count: 1 }]
      };
      return [{ result: readResult?.(result, target.tabId) ?? result }];
    }
  };
  let clock = 0;
  const ctx = vm.createContext({
    URL, URLSearchParams, btoa,
    Date: class extends Date { static now() { return clock; } },
    setTimeout: (fn, ms) => { clock += ms; queueMicrotask(fn); },
    chrome: { runtime, tabs, scripting },
    importScripts: (...files) => { for (const file of files) vm.runInContext(source(file), ctx); }
  });
  vm.runInContext(source("extension/worker.js"), ctx);
  return { created, removed, scripts, extractor: ctx.VisibleFares.extract, send: runtime.onMessage.send,
    request: () => new Promise(resolve => runtime.onMessage.send(message, sender, result => resolve(plain(result)))) };
}

test("the worker refuses unrelated pages, frames, hidden tabs, bad dates, injected URLs and invalid party sizes", () => {
  const w = worker();
  for (const patch of [{ frameId: 1 }, { id: "other" }, { tab: { ...sender.tab, active: false } },
    { url: "https://aboao.github.io/Other/" }, { url: "http://aboao.github.io/FareScope/" }]) {
    assert.equal(w.send(message, { ...sender, ...patch }, assert.fail), false);
  }
  for (const patch of [{ departure: "2095-02-31" }, { adults: 0 }, { cabin: "X" }, { destination: "XXX/path" },
    { expectedUrl: "https://invalid.example/" }]) {
    assert.equal(w.send({ ...message, query: { ...query, ...patch } }, sender, assert.fail), false);
  }
  assert.deepEqual(w.created, []);
});

test("the worker opens only the two generated background URLs, serializes requests and closes owned tabs", async () => {
  const w = worker();
  const request = w.request();
  const second = await w.request();
  assert.deepEqual(second.sources.map(s => s.status), ["busy", "busy"]);
  const result = await request;
  const expected = ["google", "travel4u"].map(id => linkFor(sites.find(site => site.id === id), query).url);
  assert.deepEqual(w.created.map(t => t.url), expected);
  assert.ok(w.created.every(t => !t.active && t.windowId === 2));
  assert.ok(w.scripts.every(s => s.func === w.extractor && s.world === "ISOLATED"));
  assert.deepEqual(w.scripts.map(s => s.args[0].expectedUrl), expected);
  assert.deepEqual(result.offers.map(o => o.url), expected);
  assert.ok(result.offers.every(o => o.price === 35000 && !o.unrelated));
  assert.deepEqual(w.removed.sort(), [10, 11]);
});

test("verification, changed routes and tabs taken over by the user are never read or closed", async () => {
  for (const changeTab of [
    tab => ({ ...tab, url: "https://www.google.com/sorry/index" }),
    tab => ({ ...tab, url: "https://www.travel4u.com.tw/member/login" }),
    tab => ({ ...tab, url: tab.url.replace("tfs=", "tfs=changed").replace("adult=1", "adult=2") }),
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
  assert.deepEqual(result.sources.map(s => s.status), ["ok", "blocked"]);
  assert.equal(result.offers.length, 1);
  assert.equal(w.scripts.length, 3);
});

test("repeated empty results stop after the bounded wait and only the two search tabs are cleaned up", async () => {
  const w = worker({ readResult: result => ({
    offers: [], sources: [{ ...result.sources[0], count: 0, status: "empty" }]
  }) });
  const result = await w.request();
  assert.deepEqual(result.sources.map(s => s.status), ["empty", "empty"]);
  assert.ok(w.scripts.length > 2 && w.scripts.length <= 108);
  assert.deepEqual(w.removed.sort(), [10, 11]);
});
