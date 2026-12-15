"use strict";

(() => {
  const labels = {
    cabin: "此來源未提供所選艙等", adults: "此來源不支援所選人數", direct: "此來源無法確認回程直飛",
    error: "讀取失敗，請至原站確認", unsupported: "查價服務未涵蓋此行程",
    empty: "來源未列出相符報價", blocked: "需要到原站驗證", busy: "仍有其他查詢進行中",
    limited: "已達查詢上限，請稍後再試",
    pending: "查價中…", ok: "未列出符合條件的票價", idle: "可查價，尚未查詢"
  };

  // Attribute prices to the seller or to the search platform that returned
  // them. An airline carrying a passenger is not proof it offered that fare.
  function coverage(sites, matches, estimates, others, sources) {
    const rows = sites.map(site => ({ site, quotes: [], supplementary: [], nearby: 0, status: "" }));
    const byName = new Map(rows.map(row => [row.site.name, row]));
    const byId = new Map(rows.map(row => [row.site.id, row]));
    byName.set("全日空", byId.get("ana"));
    byName.set("GoCarry", byId.get("gocarry"));
    for (const { name, status } of sources) {
      const row = byName.get(name);
      if (row) row.status = status;
    }
    function add(items, field) {
      for (const offer of items) {
        const row = offer.kind === "serpapi" ? byId.get("google") :
          offer.kind === "skyscanner" ? byId.get("skyscanner") : byName.get(offer.seller);
        if (row) row[field].push(offer);
      }
    }
    add(matches, "quotes");
    add(estimates, "supplementary");
    for (const offer of others) {
      const row = byName.get(offer.seller);
      if (row) row.nearby++;
    }
    for (const row of rows) {
      row.group = row.quotes.length ? 0 : row.supplementary.length ? 1 : 2;
      const set = row.quotes.length ? row.quotes : row.supplementary;
      row.best = set.sort((a, b) => a.price - b.price)[0];
      row.count = set.length;
    }
    return rows;
  }

  function nearest(offers, query, size = 3) {
    const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
    const dates = new Map();
    for (const item of offers) {
      const day = item.departure + item.returnDate;
      if (!dates.has(day) || item.price < dates.get(day).item.price) {
        dates.set(day, { item, distance: gap(item.departure, query.departure) + gap(item.returnDate, query.returnDate) });
      }
    }
    return [...dates.values()].sort((a,b) => a.distance - b.distance || a.item.price - b.item.price)
      .slice(0, size).map(entry => entry.item);
  }
  const api = { coverage, labels, nearest };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FareCoverage = api;
})();
