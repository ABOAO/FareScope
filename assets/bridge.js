"use strict";

// The extension is optional and installed by the visitor. Use only the two
// fixed search URLs built locally, even if an untrusted script sends an event.
(() => {
  let active = false;
  document.addEventListener("farescope:ready", () => { active = true; });
  const probe = () => document.dispatchEvent(new CustomEvent("farescope:probe"));
  probe();
  window.addEventListener("load", probe);

  function search(query, signal) {
    return new Promise((resolve, reject) => {
      const requestId = Date.now().toString() + "-" + Math.random().toString(36).slice(2);
      const allowed = FareSites.sites.filter(site => ["google", "travel4u"].includes(site.id));
      function cleanup() {
        clearTimeout(timeout);
        document.removeEventListener("farescope:result", receive);
        signal.removeEventListener("abort", cancel);
      }
      function receive({ detail }) {
        if (detail?.requestId !== requestId || !Array.isArray(detail.offers) || !Array.isArray(detail.sources)) return;
        const offers = [];
        for (const row of detail.offers) {
          const site = allowed.find(s => s.name === row?.seller);
          if (!site || !Fares.sameTrip(row, query) || !Fares.matches(row, query)) continue;
          offers.push({ ...row, kind: "exact", readAt: new Date().toISOString(), url: FareSites.linkFor(site, query).url });
        }
        cleanup();
        const sources = detail.sources.filter(s => allowed.some(site => site.name === s?.name))
          .map(source => ({ ...source, count: offers.filter(row => row.seller === source.name).length }));
        resolve({ offers, sources });
      }
      function cancel() { cleanup(); reject(new Error("已取消查詢")); }
      const timeout = setTimeout(() => { cleanup(); reject(new Error("擴充查價逾時")); }, 49000);
      signal.addEventListener("abort", cancel, { once: true });
      document.addEventListener("farescope:result", receive);
      document.dispatchEvent(new CustomEvent("farescope:query", { detail: { requestId, query } }));
    });
  }
  globalThis.FareBridge = { get active() { return active; }, search };
})();
