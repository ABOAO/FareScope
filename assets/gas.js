"use strict";

(() => {
  const fares = typeof module === "undefined" ? globalThis.Fares : require("./fares");
  const hosts = {
    中華航空: "flights.china-airlines.com", 星宇航空: "www.starlux-airlines.com",
    國泰航空: "flights.cathaypacific.com", 全日空: "www.ana.co.jp",
    菲律賓航空: "flights.philippineairlines.com", 加拿大航空: "www.aircanada.com",
    越南航空: "www.vietnamairlines.com", FareThai: "farethai.com",
    "SOAR 旅行情報": "soar.com.tw", GoCarry: "cheapfly.gocarry.tw"
  };
  function isPublicSource(name, url) {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(hosts, name) && typeof url === "string" &&
      url.startsWith("https://" + hosts[name] + "/");
  }

  const valid = url => typeof url === "string" && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{16,256}\/exec$/.test(url);
  const reports = () => Object.keys(hosts).map(name => ({ name, status: "idle" }));
  const fields = ["origin", "destination", "departure", "returnDate", "cabin", "adults", "direct"];
  async function get(endpoint, params, signal, fetchImpl) {
    if (!valid(endpoint)) throw new Error("Apps Script 網址錯誤");
    const res = await fetchImpl(endpoint + "?" + new URLSearchParams(params), {
      signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store"
    });
    if (!res.ok) throw new Error("Apps Script 無法連線");
    const data = await res.json().catch(() => null);
    if (data?.schema !== "farescope-v1" || data.error) throw new Error("無法讀取 FareScope 公開查價服務");
    return data;
  }

  async function check(endpoint, signal, fetchImpl = globalThis.fetch) {
    const data = await get(endpoint, { health: "1" }, signal, fetchImpl);
    if (data.ok !== true) throw new Error("無法確認服務");
  }

  async function search(endpoint, q, signal, fetchImpl = globalThis.fetch) {
    const { adults = 1, cabin = "economy" } = q || {};
    q = { ...q, adults, cabin };
    if (fares.validate(q)) throw new Error("請先確認行程");
    const data = await get(endpoint, fields.map(key => [key, q[key]]), signal, fetchImpl);
    if (!Array.isArray(data.offers) || !Array.isArray(data.sources)) throw new Error("查價格式錯誤");
    const statuses = ["ok", "empty", "error", "unsupported", "cabin", "adults", "blocked", "busy"];
    const sources = reports().map(({ name }) => {
      const status = data.sources.find(row => row?.name === name)?.status;
      return { name, status: statuses.includes(status) ? status : "error" };
    });
    const offers = [];
    for (const row of data.offers.slice(0, 300)) {
      if (!row || row.kind !== "reference" || row.adults !== 1 || !isPublicSource(row.seller, row.url) ||
          !fares.sameTrip(row, q) || !fares.matchesRoute(row, q) || !Number.isSafeInteger(row.price) ||
          !sources.some(s => s.name === row.seller && s.status === "ok") ||
          (row.cabin === null ? q.cabin !== "economy" : row.cabin !== fares.cabins[q.cabin]) ||
          typeof row.airline !== "string" || !(row.stops == null || Number.isInteger(row.stops) && row.stops >= 0) ||
          Math.abs(Date.now() - Date.parse(row.readAt)) > 15 * 60000 || !Number.isFinite(Date.parse(row.readAt))) continue;
      const { seller, url, cabin, airline, stops, price, readAt } = row;
      const text = value => typeof value === "string" ? value.slice(0, 500) : "";
      const carrierCodes = Array.isArray(row.carrierCodes)
        ? row.carrierCodes.filter(code => typeof code === "string" && /^[A-Z0-9]{2}$/.test(code)) : [];
      // A leg time must begin with that leg's own travel date, as in "2027-02-20 14:25".
      const onDate = (value, date) => typeof value === "string" && value.startsWith(date + " ") &&
        /^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
      offers.push({ origin: q.origin, destination: q.destination, departure: q.departure, returnDate: q.returnDate,
        seller, url, cabin, airline, carrierCodes, stops, price, readAt, kind: "reference", adults: 1,
        details: text(row.details), observedAt: text(row.observedAt), taxes: text(row.taxes),
        ...(onDate(row.departureTime, q.departure) ? { departureTime: row.departureTime } : {}),
        ...(onDate(row.returnTime, q.returnDate) ? { returnTime: row.returnTime } : {}) });
    }
    return { offers, sources };
  }
  const api = { hosts, isPublicSource, valid, reports, check, search };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FareGas = api;
})();
