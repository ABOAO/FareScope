"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const FareCompare = require("../assets/compare");

test("both chart groupings label the quote behind each bar, not the route batch", () => {
  function node(tag, className, value = "") {
    return { tag, className, value, children: [], dataset: {}, attrs: {}, style: { setProperty() {} },
      classList: { add() {}, toggle() {} }, setAttribute(k,v) { this.attrs[k] = v; },
      append(...items) { this.children.push(...items); }, prepend(...items) { this.children.unshift(...items); },
      replaceChildren(...items) { this.children = items; } };
  }
  const elements = new Map();
  const $ = id => { if (!elements.has(id)) elements.set(id, node("div")); return elements.get(id); };
  const leaves = x => [x.value, ...x.children.flatMap(leaves)].filter(Boolean).join(" ");
  const context = vm.createContext({ FareCompare, FarePlaces: { byCode: new Map() },
    window: { matchMedia: () => ({ matches: false, addEventListener() {} }) } });
  vm.runInContext(readFileSync(join(__dirname, "../assets/chart.js"), "utf8"), context);
  const draw = context.setupComparison({ $, node, icon: () => node("i"),
    button: (title, click, cls) => Object.assign(node("button", cls, title), { click }),
    link: (url, label) => node("a", "", label), price: n => "NT$ " + n, stopText: () => "",
    observed: item => item.readAt + " 讀取", openQuote() {} });
  const old = { seller: "全日空", airline: "ANA", price: 9000, kind: "reference", retained: true, readAt: "2026-12-15 16:24" };
  const fresh = { seller: "星宇航空", airline: "Starlux", price: 12000, kind: "reference", readAt: "2026-12-16 16:58" };
  const trip = { origin: "TPE", destination: "KIX", departure: "2027-01-07", returnDate: "2027-01-12", adults: 1 };
  draw([old, fresh], trip, false, true);
  for (const group of ["airline", "seller"]) {
    $("by-" + group).onclick();
    const [retained, current] = $("price-chart").children;
    assert.match(leaves(retained), /沿用舊價 · 2026-12-15 16:24 讀取/);
    assert.doesNotMatch(leaves(retained), /2026-12-16/);
    assert.doesNotMatch(leaves(current), /沿用舊價/);
    assert.match(leaves($("ticket")), /沿用舊價 · 2026-12-15 16:24 讀取/);
  }
  draw([{ ...old, retained: false, readAt: fresh.readAt }, fresh], trip, false, true);
  assert.doesNotMatch(leaves($("price-chart")), /沿用舊價/);
});
