"use strict";

// Group repeated metadata by route. Rehydrate only the requested airport pair.
(() => {
  function pack(offers, sources, readAt = new Date().toISOString()) {
    const templates = [], rows = [], index = new Map();
    for (const { origin, destination, departure, returnDate, price, ...fields } of offers) {
      const key = JSON.stringify(fields);
      if (!index.has(key)) index.set(key, templates.push(fields) - 1);
      rows.push([index.get(key), departure, returnDate, price]);
    }
    return { templates, rows, sources, readAt };
  }

  function read(archive, { origin, destination }, earliest, now = Date.now()) {
    const page = archive?.routes?.[origin + "-" + destination];
    if (!page) return { offers: [], sources: [] };
    const fresh = time => now - Date.parse(time) < 7 * 86400000;
    // Older archives did not mark retained rows. Only infer it from this
    // route's failed source and an earlier quote read, not from global age.
    const failed = new Set((page.sources || []).filter(s => s.status === "error").map(s => s.name));
    const batch = Date.parse(page.readAt);
    const offers = [];
    for (const [i, departure, returnDate, price] of page.rows) {
      const fields = page.templates[i];
      if (departure >= earliest && fresh(fields.readAt)) {
        const retained = fields.retained ?? (failed.has(fields.seller) && Date.parse(fields.readAt) < batch);
        offers.push({ ...fields, ...(retained ? { retained: true } : {}), origin, destination, departure, returnDate, price });
      }
    }
    return { offers, sources: fresh(page.readAt || archive.readAt) ? page.sources : [] };
  }

  if (typeof module !== "undefined") module.exports = { pack, read };
  else globalThis.FareArchive = { pack, read };
})();
