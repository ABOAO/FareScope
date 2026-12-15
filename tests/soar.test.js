"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search } = require("../server/soar");

const query = { origin: "TPE", destination: "NRT" };
const read = html => search(query, { fetchImpl: async () => new Response(html) });
const page = `<div class="route-summary">出發最低<span class="p">$<!-- -->8,480</span>
<span class="nb">12/28（一）出發、</span>5 天來回・含稅總價<a class="gobtn" href="https://soar.com.tw/g/tpe-nrt-261228-4">查票</a>
<div class="route-note">同一天我們查到的其他航空：樂桃航空 $8,650、酷航 $11,300</div>
<div class="route-note">廉航都沒有含行李，<a>託運價格</a></div>
<div class="route-note">價格為直航總價。最後查核 <time dateTime="2026-12-14T18:00:00+08:00">12/14 18:00</time>。</div></div>
<table><caption>各出發日最低價（5 天來回、含稅總價）</caption>
<tr><td>12/28（一）</td><td class="num">$8,480</td><td><a href="https://soar.com.tw/g/tpe-nrt-261228-4">查票</a></td></tr>
<tr><td>12/29（二）</td><td class="num">$9,800</td><td><a href="https://soar.com.tw/g/tpe-nrt-261229-4">查票</a></td></tr>
</table>`;

test("SOAR adds same-date carriers without assigning an unnamed minimum to any airline", async () => {
  const { offers, sources } = await read(page);
  assert.equal(sources[0].count, 4);
  const selected = offers.filter(o => o.departure === "2026-12-28");
  assert.deepEqual(selected.map(o => [o.airline, o.carrierCodes, o.price]), [
    ["", undefined, 8480], ["樂桃航空", ["MM"], 8650], ["酷航", ["TR"], 11300]
  ]);
  for (const o of selected) {
    assert.equal(o.returnDate, "2027-01-01");
    assert.equal(o.taxes, "含稅");
    assert.equal(o.stops, 0);
    assert.equal(o.cabin, null);
    assert.match(o.details, /廉航票價不含託運行李/);
    assert.equal(o.url, "https://soar.com.tw/routes/tpe-nrt");
  }
  const other = offers.find(o => o.departure === "2026-12-29");
  assert.equal(other.airline, "");
  assert.equal(other.carrierCodes, undefined);
});

test("SOAR names a minimum only when explicit and does not resolve an ambiguous brand to a code", async () => {
  const html = page.replace("同一天我們查到的其他航空", "這個最低價是捷星日本航空；同一天其他航空")
    .replace("酷航 $11,300", "亞洲航空 $11,300、樂桃航空 $8,650、捷星日本航空 $8,480、酷航 $6,500、長榮航空 $錯誤");
  const { offers } = await read(html);
  const selected = offers.filter(o => o.departure === "2026-12-28");
  assert.deepEqual(selected.map(o => [o.airline, o.carrierCodes, o.price]), [
    ["捷星日本航空", ["GK"], 8480], ["樂桃航空", ["MM"], 8650], ["亞洲航空", undefined, 11300]
  ]);
});

test("SOAR requires a matching date, duration, price, tax label, and exact link in the daily table", async () => {
  for (const mismatch of [
    page.replace("12/28", "12/29"), page.replace("12/28", "11/28"),
    page.replace("5 天", "6 天"), page.replace("8,480", "8,481"),
    page.replace("含稅總價", "未稅總價"), page.replace("261228-4", "261228-4?s=1")
  ]) {
    const { offers } = await read(mismatch);
    assert.deepEqual(offers.map(o => [o.airline, o.price]), [["", 8480], ["", 9800]]);
  }
});

test("SOAR a limit of one stop is neither guaranteed direct nor a guaranteed connection", async () => {
  const html = page.replaceAll("-4\"", "-4?s=1\"").replace("價格為直航總價", "價格為最多轉機 1 次的總價");
  const { offers } = await read(html);
  assert.equal(offers.length, 4);
  assert.ok(offers.every(o => o.stops === null));
  assert.match(offers[0].details, /最多轉機 1 次/);
});

test("SOAR attaches the published baggage rule only to a fare naming the very same airline", async () => {
  const bags = `<div class="route-note"><b>哪幾家在飛、行李要加多少</b>：<div>・樂桃航空——一般票種不含託運，加購約 $930／程</div>` +
    `<div>・長榮航空——一般票種含託運行李</div>行李規則以各航空公司官網為準。</div><p class="route-note">交通</p>`;
  const { offers } = await read(page + bags);
  const byAirline = Object.fromEntries(offers.filter(o => o.departure === "2026-12-28").map(o => [o.airline, o.details]));
  assert.equal(byAirline["樂桃航空"], "樂桃航空一般票種不含託運，加購約 $930／程，以航空公司官網為準。");
  assert.match(byAirline["酷航"], /廉航票價不含託運行李/);
  assert.match(byAirline[""], /廉航票價不含託運行李/);
  const limited = page.replaceAll("-4\"", "-4?s=1\"").replace("價格為直航總價", "價格為最多轉機 1 次的總價");
  const peach = (await read(limited + bags)).offers.find(o => o.airline === "樂桃航空");
  assert.match(peach.details, /^最多轉機 1 次。樂桃航空一般票種不含託運/);
});
