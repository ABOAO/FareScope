"use strict";

// The extension is optional and installed by the visitor. Use only the fixed
// search URLs built locally, even if an untrusted script sends an event.
(() => {
  let active = false;
  document.addEventListener("farescope:ready", () => { active = true; });
  const probe = () => document.dispatchEvent(new CustomEvent("farescope:probe"));
  probe();
  window.addEventListener("load", probe);

  // Sites the extension reads in a background tab, and agencies it asks
  // with their own search request. Anything else in an event is ignored.
  const tabs = ["google", "travel4u", "kayak", "trip", "eztravel", "lion", "wego"];
  const agencies = ["funtime", "line", "ezfly"];
  const ids = [...tabs, ...agencies];

  // onPartial receives each site's results as soon as it finishes. The
  // promise resolves with all of them once every site is done.
  function search(query, signal, onPartial = () => {}) {
    return new Promise((resolve, reject) => {
      const requestId = Date.now().toString() + "-" + Math.random().toString(36).slice(2);
      const allowed = FareSites.sites.filter(site => ids.includes(site.id));
      function cleanup() {
        clearTimeout(timeout);
        document.removeEventListener("farescope:result", receive);
        document.removeEventListener("farescope:partial", partial);
        signal.removeEventListener("abort", cancel);
      }
      function read(detail) {
        if (detail?.requestId !== requestId || !Array.isArray(detail.offers) || !Array.isArray(detail.sources)) return null;
        const offers = [];
        for (const row of detail.offers) {
          const site = allowed.find(s => s.name === row?.seller);
          if (!site || !Fares.sameTrip(row, query) || !Fares.matches(row, query)) continue;
          offers.push({ ...row, kind: "exact", readAt: new Date().toISOString(), url: FareSites.linkFor(site, query).url });
        }
        const sources = detail.sources.filter(s => allowed.some(site => site.name === s?.name))
          .map(source => ({ ...source, count: offers.filter(row => row.seller === source.name).length }));
        return { offers, sources };
      }
      function partial({ detail }) {
        const found = read(detail);
        if (found) onPartial(found);
      }
      function receive({ detail }) {
        const found = read(detail);
        if (!found) return;
        cleanup();
        resolve(found);
      }
      function cancel() { cleanup(); reject(new Error("已取消查詢")); }
      const timeout = setTimeout(() => { cleanup(); reject(new Error("擴充查價逾時")); }, 118000);
      signal.addEventListener("abort", cancel, { once: true });
      document.addEventListener("farescope:partial", partial);
      document.addEventListener("farescope:result", receive);
      document.dispatchEvent(new CustomEvent("farescope:query", { detail: { requestId, query } }));
    });
  }
  globalThis.FareBridge = { get active() { return active; }, search, tabs, agencies };
})();
