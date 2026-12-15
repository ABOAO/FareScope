"use strict";

(() => {
  // Only explicit marketing codes or exact aliases identify a carrier. A
  // vendor, partial name or shared word such as "Air" is never enough.
  const carriers = {
    CI:["中華航空","華航","China Airlines"], BR:["長榮航空","長榮","EVA Air","EVA Airways"],
    JX:["星宇航空","星宇","Starlux Airlines","Starlux"], IT:["台灣虎航","虎航","Tigerair Taiwan","Tigerair"],
    MM:["樂桃航空","樂桃","Peach","Peach Aviation"], SL:["泰國獅航","泰國獅子航空","Thai Lion Air"],
    GK:["捷星日本航空","捷星日本","Jetstar Japan"], TR:["酷航","Scoot"],
    JL:["日本航空","日航","JAL","Japan Airlines"], NH:["全日空","全日本空輸","ANA","All Nippon Airways"],
    CX:["國泰航空","國泰","Cathay Pacific"], KE:["大韓航空","Korean Air"], OZ:["韓亞航空","Asiana Airlines"],
    UO:["香港快運","HK Express"], HX:["香港航空","Hong Kong Airlines"], SQ:["新加坡航空","新航","Singapore Airlines"],
    UA:["聯合航空","美國聯合航空","United","United Airlines"], AC:["加拿大航空","Air Canada"],
    DL:["達美航空","Delta Air Lines","Delta"], AA:["美國航空","American Airlines"],
    TG:["泰國航空","Thai Airways","Thai Airways International"], VN:["越南航空","Vietnam Airlines"],
    PR:["菲律賓航空","Philippine Airlines"], VJ:["越捷航空","VietJet Air","Vietjet"], "7C":["濟州航空","Jeju Air"],
    EK:["阿聯酋航空","Emirates"], KL:["荷蘭皇家航空","KLM","KLM Royal Dutch Airlines"],
    "5J":["宿霧太平洋航空","宿霧航空","Cebu Pacific"], CA:["中國國際航空","中國國航","Air China"],
    MU:["中國東方航空","東方航空","China Eastern Airlines"], CZ:["中國南方航空","南方航空","China Southern Airlines"],
    ZH:["深圳航空","Shenzhen Airlines"], B7:["立榮航空","UNI Air"], AE:["華信航空","Mandarin Airlines"],
    ZE:["易斯達航空","Eastar Jet"], TW:["德威航空","泰瑞航空","泰瑞航空(原德威)","T'way Air","Trinity Airways"], LJ:["真航空","Jin Air"],
    BX:["釜山航空","Air Busan"], VZ:["泰越捷航空","泰國越捷航空","泰國越捷航空公司","Thai Vietjet Air"], NX:["澳門航空","Air Macau"],
    AK:["馬來西亞亞洲航空","AirAsia Malaysia"], D7:["全亞洲航空","AirAsia X"],
    MH:["馬來西亞航空","Malaysia Airlines"], MF:["廈門航空","XiamenAir","Xiamen Airlines"],
    "9C":["春秋航空","Spring Airlines"], Z2:["菲律賓亞洲航空","菲律賓亞航","菲律賓亞航 AirAsia","Philippines AirAsia","AirAsia Philippines"],
    FD:["泰國亞洲航空","Thai AirAsia"], HB:["香港大灣區航空","大灣區航空","Greater Bay Airlines"],
    SC:["山東航空","Shandong Airlines"], FM:["上海航空","Shanghai Airlines"], HU:["海南航空","Hainan Airlines"],
    AS:["阿拉斯加航空","Alaska Airlines"], EY:["阿提哈德航空","Etihad Airways","Etihad"],
    NU:["日本越洋航空","JTA","Japan Transocean Air"]
  };
  const normalize = s => s.normalize("NFKC").toLowerCase().replaceAll("臺","台").replace(/\s/g, "");
  const aliases = new Map();
  // Sources often print a Chinese and an English name together, such as
  // "捷星日本 Jetstar Japan". Combine names of the same carrier only.
  const latin = s => /^[\x20-\x7e]+$/.test(s);
  for (const [code, names] of Object.entries(carriers)) {
    const local = names.filter(s => !latin(s)), english = names.filter(latin);
    for (const alias of [code, ...names, names[0] + code, ...local.flatMap(zh => english.map(en => zh + en))]) {
      aliases.set(normalize(alias), code);
    }
  }

  function carrierFor(offer) {
    const raw = offer.airline?.normalize("NFKC").trim() || "";
    const codes = Array.isArray(offer.carrierCodes) ? offer.carrierCodes : [];
    const explicit = codes.length && codes.every(x => typeof x === "string" && /^[A-Z0-9]{2}$/.test(x));
    if (!explicit && /^(?:|行銷航空待確認|航空公司未註明|未知|不明|未提供|未註明|多家航空公司|其他航空|N\/A|unknown|multiple airlines|-+)$/i.test(raw)) return null;
    const parts = raw.split(/\s*[、,+/&→]\s*/).filter(Boolean);
    const members = new Map();
    const names = explicit ? codes : parts;
    for (const [i, item] of names.entries()) {
      const input = normalize(item);
      const code = explicit ? item : aliases.get(input) || item.toUpperCase().match(/(?:^|\()([A-Z\d]{2})\)?$/)?.[1];
      const known = carriers[code]?.[0];
      const name = known || (explicit ? (parts.length === codes.length && parts[i]) || code : item);
      members.set(code ? "iata-" + code : "name-" + input, { name, code: known ? code : null });
    }
    if (!members.size) return null;
    const keys = [...members.keys()].sort();
    const first = members.get(keys[0]);
    return {
      key: (offer.outboundOnly ? "outbound-" : "") + JSON.stringify(keys),
      name: keys.map(k => members.get(k).name).join("＋") + (offer.outboundOnly ? "（去程）" : ""),
      code: keys.length === 1 ? first.code : null, mixed: keys.length > 1
    };
  }

  // Each bar holds the complete set of offers for the drill-down. Prices and
  // differences always use the same unit, regardless of visual sort order.
  function compare(offers, by = "airline", order = "asc") {
    const map = new Map();
    let unassigned = 0;
    for (const item of offers) {
      if (!Number.isFinite(item.price) || item.price <= 0) continue;
      const group = by === "seller"
        ? (item.seller?.trim() && { name: item.seller.trim(), key: normalize(item.seller) })
        : carrierFor(item);
      if (!group) { unassigned++; continue; }
      if (!map.has(group.key)) map.set(group.key, { ...group, offers: [] });
      map.get(group.key).offers.push(item);
    }
    const rows = [...map.values()];
    for (const row of rows) {
      row.offers.sort((a,b) => a.price - b.price);
      row.price = row.offers[0].price;
    }
    rows.sort((a,b) => a.price - b.price || a.name.localeCompare(b.name, "zh-TW"));
    const min = rows[0]?.price, max = rows[rows.length - 1]?.price;
    for (const row of rows) {
      row.delta = Math.round((row.price - min) * 100) / 100;
      row.percent = row.price / max * 100;
    }
    if (order === "desc") rows.reverse();
    if (order === "name") rows.sort((a,b) => a.name.localeCompare(b.name, "zh-TW"));
    return { rows, min, max, unassigned };
  }

  // Pick one actual published trip. Never combine airlines across dates.
  function featuredTrip(offers) {
    const days = new Map();
    for (const offer of offers) {
      const key = [offer.origin, offer.destination, offer.departure, offer.returnDate, offer.cabin || ""].join("/");
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(offer);
    }
    return [...days.values()].map(group => ({ trip: group[0], count: compare(group).rows.length }))
      .sort((a,b) => b.count - a.count || a.trip.departure.localeCompare(b.trip.departure))[0]?.trip;
  }

  const api = { carriers, carrierFor, compare, featuredTrip };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FareCompare = api;
})();
