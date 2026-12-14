"use strict";

importScripts("assets/fares.js", "assets/airports.js", "assets/sites.js", "assets/visible-fares.js");

const providers = [
  { id: "google", name: "Google 航班", page: "https://www.google.com/travel/flights/search" },
  { id: "travel4u", name: "山富旅遊", page: "https://www.travel4u.com.tw/flight/search/" }
];
const empty = (name, status) => ({ offers: [], sources: [{ name, status, count: 0 }] });
const pause = () => new Promise(resolve => setTimeout(resolve, 800));
let running = false;

// Only the search page produced by the packaged link builder is eligible.
// A login, consent or verification redirect must never be inspected.
function sameSearch(href, expected) {
  if (!href) return false;
  const actual = new URL(href);
  if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) return false;
  for (const [key, value] of expected.searchParams) {
    if (actual.searchParams.getAll(key).length !== 1 || actual.searchParams.get(key) !== value) return false;
  }
  return true;
}

function accepted(result, query, name, url) {
  if (result?.sources?.[0]?.name !== name) return empty(name, "error");
  const status = result.sources[0].status;
  if (status !== "ok") return empty(name, status === "blocked" ? "blocked" : "empty");
  // Keep just the parsed public flight fields. The return link is always
  // rebuilt locally, with no URL additions from a loaded browser tab.
  const offers = [];
  for (const row of result.offers) {
    if (!Fares.sameTrip(row, query) || row.adults !== query.adults ||
        row.cabin !== Fares.cabins[query.cabin] || row.seller !== name ||
        !Number.isSafeInteger(row.price) || row.price <= 0 || row.price > 99999999 ||
        (query.direct && (row.outboundOnly ? row.outboundStops : row.stops) !== 0)) continue;
    const offer = { ...query, seller: name, url, cabin: row.cabin, cabinCode: query.cabin, price: row.price };
    for (const key of ["duration", "stops", "outboundStops", "returnStops"]) {
      offer[key] = Number.isInteger(row[key]) && row[key] >= 0 ? row[key] : null;
    }
    for (const key of ["airline", "departureTime", "returnTime", "details"]) {
      if (typeof row[key] === "string") offer[key] = row[key].slice(0, 600);
    }
    if (row.taxes === "含稅") offer.taxes = "含稅";
    if (row.outboundOnly === true) offer.outboundOnly = true;
    if (Array.isArray(row.carrierCodes)) {
      offer.carrierCodes = row.carrierCodes.filter(code => /^[A-Z0-9]{2}$/.test(code));
    }
    offers.push(offer);
  }
  return { offers, sources: [{ name, status: offers.length ? "ok" : "empty", count: offers.length }] };
}

async function readTab({ id, name, page }, query, caller) {
  const site = FareSites.sites.find(item => item.id === id);
  const { url, fields } = FareSites.linkFor(site, query);
  const expected = new URL(url);
  if (!fields.length || expected.origin + expected.pathname !== page) return empty(name, "error");

  let tabId;
  let takenOver = false;
  const activated = info => { if (info.tabId === tabId) takenOver = true; };
  chrome.tabs.onActivated.addListener(activated);
  const deadline = Date.now() + 42000;
  try {
    const opened = await chrome.tabs.create({ url, active: false, windowId: caller.windowId });
    tabId = opened.id;
    let last = empty(name, "error");
    while (Date.now() < deadline && !takenOver && !caller.closed) {
      await pause();
      const tab = await chrome.tabs.get(tabId);
      if (takenOver || caller.closed || tab.active || tab.pinned) return empty(name, "error");
      if (tab.status === "loading") continue;
      if (!sameSearch(tab.url, expected)) return empty(name, "blocked");
      const [read] = await chrome.scripting.executeScript({
        target: { tabId }, world: "ISOLATED", func: VisibleFares.extract,
        args: [{ ...query, expectedUrl: url }]
      });
      if (takenOver || caller.closed) return empty(name, "error");
      last = accepted(read?.result, query, name, url);
      if (last.sources[0].status !== "empty") break;
    }
    return last;
  } catch {
    return empty(name, "error");
  } finally {
    // Never remove a tab the user took over or navigated away from the search.
    try {
      if (tabId !== undefined && !takenOver) {
        const tab = await chrome.tabs.get(tabId);
        if (!takenOver && !tab.active && !tab.pinned && sameSearch(tab.pendingUrl || tab.url, expected)) {
          await chrome.tabs.remove(tabId);
        }
      }
    } catch { /* Tab already closed. */ }
    chrome.tabs.onActivated.removeListener(activated);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab?.active ||
      !sender.url?.startsWith("https://aboao.github.io/FareScope/") || message?.type !== "lookup") return false;
  const query = message.query;
  if (!query || Object.keys(query).sort().join() !== "adults,cabin,departure,destination,direct,origin,returnDate" ||
      Fares.validate(query)) return false;
  if (running) {
    respond({ offers: [], sources: providers.map(p => empty(p.name, "busy").sources[0]) });
    return false;
  }
  running = true;
  const caller = { windowId: sender.tab.windowId, closed: false };
  const closed = id => { if (id === sender.tab.id) caller.closed = true; };
  chrome.tabs.onRemoved.addListener(closed);
  Promise.all(providers.map(p => readTab(p, query, caller)))
    .then(results => respond({ offers: results.flatMap(r => r.offers), sources: results.flatMap(r => r.sources) }))
    .catch(() => respond({ offers: [], sources: providers.map(p => empty(p.name, "error").sources[0]) }))
    .finally(() => {
      running = false;
      chrome.tabs.onRemoved.removeListener(closed);
    });
  return true;
});
