"use strict";

importScripts("assets/fares.js", "assets/airports.js", "assets/sites.js", "assets/visible-fares.js",
  "assets/agency-fares.js");

// Each search page is fixed. ezTravel, KAYAK and Wego put the search in the path.
// KAYAK needs longer for a fresh search, so it starts with the first tabs.
const providers = [
  { id: "google", name: "Google 航班", page: /^https:\/\/www\.google\.com\/travel\/flights\/search$/ },
  { id: "travel4u", name: "山富旅遊", page: /^https:\/\/www\.travel4u\.com\.tw\/flight\/search\/$/ },
  { id: "kayak", name: "KAYAK", limit: 55000,
    page: /^https:\/\/www\.tw\.kayak\.com\/flights\/[A-Z]{3}-[A-Z]{3}\/\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d(?:\/(?:premium|business|first))?(?:\/\d{1,2}adults)?$/ },
  { id: "trip", name: "Trip.com", page: /^https:\/\/tw\.trip\.com\/flights\/showfarefirst$/ },
  { id: "eztravel", name: "易遊網 ezTravel", page: /^https:\/\/flight\.eztravel\.com\.tw\/tickets-roundtrip-[A-Z]{3}-[A-Z]{3}\/$/ },
  { id: "lion", name: "雄獅旅遊", page: /^https:\/\/flight\.liontravel\.com\/search$/ },
  { id: "wego", name: "Wego 與我旅遊", limit: 40000,
    page: /^https:\/\/www\.wego\.tw\/flights\/searches\/[A-Z]{3}-[A-Z]{3}-\d{4}-\d\d-\d\d:[A-Z]{3}-[A-Z]{3}-\d{4}-\d\d-\d\d\/[a-z_]+\/\d{1,2}a:0c:0i$/ }
];
const empty = (name, status) => ({ offers: [], sources: [{ name, status, count: 0 }] });
const pause = () => new Promise(resolve => setTimeout(resolve, 800));
// Open only a few background tabs at a time, and stop starting new ones
// after the overall limit. The FareScope page waits a little longer.
const parallel = 4;
const tabLimit = 38000;
const overallLimit = 110000;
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

// Keep just the parsed public flight fields. The return link is always
// rebuilt locally, with no URL additions from a loaded browser tab.
function clean(row, query, name, url) {
  if (!Fares.sameTrip(row, query) || row.adults !== query.adults ||
      row.cabin !== Fares.cabins[query.cabin] || row.seller !== name ||
      !Number.isSafeInteger(row.price) || row.price <= 0 || row.price > 99999999 ||
      (query.direct && (row.outboundOnly ? row.outboundStops : row.stops) !== 0)) return null;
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
  return offer;
}

function accepted(result, query, name, url) {
  if (result?.sources?.[0]?.name !== name) return empty(name, "error");
  const status = result.sources[0].status;
  if (status !== "ok") return empty(name, status === "blocked" ? "blocked" : "empty");
  const offers = result.offers.map(row => clean(row, query, name, url)).filter(Boolean);
  return { offers, sources: [{ name, status: offers.length ? "ok" : "empty", count: offers.length }] };
}

async function readTab({ id, name, page, limit = tabLimit }, query, caller, until) {
  const site = FareSites.sites.find(item => item.id === id);
  const { url } = FareSites.linkFor(site, query);
  const expected = new URL(url);
  if (!page.test(expected.origin + expected.pathname)) return empty(name, "error");
  if (caller.closed || Date.now() >= until) return empty(name, "error");

  let tabId;
  let takenOver = false;
  const activated = info => { if (info.tabId === tabId) takenOver = true; };
  chrome.tabs.onActivated.addListener(activated);
  const deadline = Math.min(Date.now() + limit, until);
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

// Agencies answer the same anonymous search their result page makes. No
// cookies are sent and the result link is rebuilt from the packaged sites.
// Some agency APIs refuse requests from an extension. Only the local server asks those.
const agencies = AgencyFares.agencies.filter(agency => agency.browser !== false);
const agencyNames = agencies.map(agency => agency.name);

async function readAgencies(query, caller) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  const watch = setInterval(() => { if (caller.closed) controller.abort(); }, 1000);
  try {
    const found = await AgencyFares.search(query, {
      signal: controller.signal, only: agencies.map(agency => agency.id),
      fetchImpl: (url, init = {}) => fetch(url, { ...init, credentials: "omit", cache: "no-store", signal: controller.signal })
    });
    const parts = found.sources.map(source => {
      const site = FareSites.sites.find(item => item.name === source.name);
      const url = site && FareSites.linkFor(site, query).url;
      const offers = source.status === "ok" && url ? found.offers
        .map(row => row.seller === source.name && clean(row, query, source.name, url)).filter(Boolean) : [];
      const status = offers.length ? "ok" : source.status === "ok" ? "empty" : source.status;
      return { offers, source: { name: source.name, status, count: offers.length } };
    });
    return { offers: parts.flatMap(p => p.offers), sources: parts.map(p => p.source) };
  } catch {
    return { offers: [], sources: agencyNames.map(name => empty(name, "error").sources[0]) };
  } finally {
    clearTimeout(timer);
    clearInterval(watch);
  }
}

const sourceNames = () => [...providers.map(p => p.name), ...agencyNames];

function trusted(sender) {
  return sender?.id === chrome.runtime.id && sender.frameId === 0 && sender.tab?.active === true &&
    typeof sender.url === "string" && sender.url.startsWith("https://aboao.github.io/FareScope/");
}

// One lookup per connection. Each site's results are posted as soon as it
// finishes, then all of them once more. Closing FareScope stops the reads.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "lookup" || !trusted(port.sender)) { port.disconnect(); return; }
  const sender = port.sender;
  let started = false;
  const post = message => { try { port.postMessage(message); } catch { /* FareScope tab is gone. */ } };
  port.onMessage.addListener(message => {
    if (started) return;
    started = true;
    const query = message?.type === "lookup" ? message.query : null;
    if (!query || typeof query !== "object" ||
        Object.keys(query).sort().join() !== "adults,cabin,departure,destination,direct,origin,returnDate" ||
        Fares.validate(query)) { port.disconnect(); return; }
    if (running) {
      post({ type: "done", offers: [], sources: sourceNames().map(name => empty(name, "busy").sources[0]) });
      return;
    }
    running = true;
    const caller = { windowId: sender.tab.windowId, closed: false };
    const closed = id => { if (id === sender.tab.id) caller.closed = true; };
    port.onDisconnect.addListener(() => { caller.closed = true; });
    chrome.tabs.onRemoved.addListener(closed);
    const until = Date.now() + overallLimit;
    const done = [];
    const deliver = (index, found) => {
      done[index] = found;
      if (!caller.closed && found.sources.length) post({ type: "partial", offers: found.offers, sources: found.sources });
    };
    let next = 0;
    const tabs = async () => {
      while (next < providers.length) {
        const index = next++;
        deliver(index, await readTab(providers[index], query, caller, until));
      }
    };
    Promise.all([
      readAgencies(query, caller).then(found => deliver(providers.length, found)),
      ...Array.from({ length: Math.min(parallel, providers.length) }, tabs)
    ]).catch(() => {}).finally(() => {
      running = false;
      chrome.tabs.onRemoved.removeListener(closed);
      const all = [...providers.map((p, i) => done[i] || empty(p.name, "error")),
        done[providers.length] || { offers: [], sources: agencyNames.map(name => empty(name, "error").sources[0]) }];
      post({ type: "done", offers: all.flatMap(r => r.offers), sources: all.flatMap(r => r.sources) });
    });
  });
});
