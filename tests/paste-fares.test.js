"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { parse } = require("../assets/paste-fares");

const q = { origin: "TPE", destination: "SEA", departure: "2030-12-28", returnDate: "2031-01-01",
  adults: 2, cabin: "economy", direct: false };
const header = "成人2位、孩童0位\n來回，經濟艙 出發日期：2030-12-28\n回程日期：2031-01-01\n" +
  "選擇出發航班 TPE  SEA 共找到 127 筆航班\n以下所有乘客來回總價皆為「含稅價」";
const first = "美國聯合航空\nUA-872/ 經濟艙(V)\n11:10\nTPE 台灣桃園國際機場\n21 小時 22 分\n轉機1次\n" +
  "SFO 舊金山國際機場\n16:32+1\nSEA 西雅圖 Tacoma 國際機場\n登入享山富嶺點數\n每人 NT$12,749\n共 NT$25,498\n選擇去程";
const second = "中華航空\nCI-22/ 經濟艙(N)\n12:10\nTPE 台灣桃園國際機場\n13 小時 15 分\n直飛\n" +
  "16:25\nSEA 西雅圖 Tacoma 國際機場\n登入享山富嶺點數\nNT$14,050\n共 NT$28,100\n選擇去程";
const page = [header, first, second].join("\n");

test("山富純文字只取全體成人來回總價，去程直飛無法確定回程", () => {
  const rows = parse(page, q);
  assert.deepEqual(rows, [
    { origin: "TPE", destination: "SEA", departure: q.departure, returnDate: q.returnDate,
      adults: 2, cabin: "經濟艙", seller: "山富旅遊", airline: "聯合航空", price: 25498, taxes: "含稅",
      outboundOnly: true, stops: null, outboundStops: 1, returnStops: null, duration: 1282 },
    { origin: "TPE", destination: "SEA", departure: q.departure, returnDate: q.returnDate,
      adults: 2, cabin: "經濟艙", seller: "山富旅遊", airline: "中華航空", price: 28100, taxes: "含稅",
      outboundOnly: true, stops: null, outboundStops: 0, returnStops: null, duration: 795 }
  ]);
  assert.deepEqual(parse(page.replace(/\n/g, "  "), q), rows);
  assert.deepEqual(parse(page.replace(/\n/g, "\r\n") + "\r\n" + first, q), rows);
  assert.deepEqual(parse(header + "\n" + second, { ...q, direct: true }), []);
  const filters = "商品排序 重置\n轉機次數\nNT$ 22,813\n選擇航班時間\nTPE 台北\n2030-12-28(六)\nSEA 西雅圖\n2031-01-01(三)";
  const selection = page.replace("選擇出發航班", filters + "\n選擇出發航班").replace("選擇去程", "選擇去程\n航班詳情");
  assert.deepEqual(parse(selection, q), rows);
});

test("拒絕錯誤的頁首、雙程日期、機場、艙等、人數、站別與稅費", () => {
  for (const [key, value] of [["origin", "TSA"], ["destination", "LAX"], ["departure", "2030-12-29"],
    ["returnDate", "2031-01-02"], ["cabin", "business"], ["adults", 1], ["direct", true]]) {
    assert.deepEqual(parse(page, { ...q, [key]: value }), [], key);
  }
  for (const altered of [header.replace("孩童0", "孩童1"), header.replace("來回", "單程"),
    header.replace("含稅價", "未稅價"), header.replace("2031-01-01", "2031-01-11"),
    header.replace("選擇出發航班 TPE  SEA", "選擇回程航班 SEA  TPE"), header.replace("SEA", "LAX"),
    header + header, header + " 回程日期：2031-01-02", "", "一般網站 TPE SEA 來回 NT$23,000"]) {
    assert.deepEqual(parse(altered + "\n" + first, q), []);
  }
  assert.deepEqual(parse(page + "\n" + page.replace("成人2", "成人3"), q), []);
  assert.deepEqual(parse(header, q), []);
  assert.deepEqual(parse(null, q), []);
  assert.deepEqual(parse("x".repeat(200000) + page, q), []);
});

test("一張票不符即拒絕整批，不跨票取價或將價差與外幣視為總價", () => {
  for (const altered of [first.replace("TPE", "TSA"), first.replace("SEA", "LAX"), first.replace("經濟艙", "豪華經濟艙"),
    first + "\n混艙", first.replace("選擇去程", "去程已選擇"), first.replace("選擇去程", ""),
    first.replace("共 NT$25,498", ""), first.replace("共 NT$25,498", "+NT$25,498"),
    first.replace("共 NT$25,498", "共 US$25,498"), first.replace("25,498", "25,49"),
    first.replace("25,498", "25,498.5"), first.replace("25,498", "25 498"), first.replace("25,498", "0"),
    first.replace("25,498", "100000000"), first.replace("25,498", "25,498 共 NT$123"),
    first.replace("11:10", "25:10"), first.replace("21 小時 22 分", "21 小時 62 分")]) {
    assert.deepEqual(parse([header, altered, second].join("\n"), q), [], altered);
  }
});

test("只輸出已核對的結構化欄位，不轉存旅客文字、網址、任意航空公司標籤或查詢附加欄位", () => {
  const pasted = "旅客姓名\n會員中心\n" + page.replace("美國聯合航空", "旅客甲 <script>") + "\nhttps://invalid.example";
  const rows = parse(pasted, { ...q, note: "額外欄位" });
  assert.deepEqual(rows, parse(page, q));
  assert.doesNotMatch(JSON.stringify(rows), /旅客|example|script|額外欄位|會員|臺灣桃園|航班|點數/);
});

test("瀏覽器與 Node 共用解析器，支援全形標點與其他明示艙等", () => {
  const context = vm.createContext({});
  for (const file of ["fares", "compare", "paste-fares"]) {
    vm.runInContext(fs.readFileSync(require.resolve("../assets/" + file), "utf8"), context);
  }
  const html = page.replace(/經濟艙/g, "商務艙").replace("共 NT$25,498", "共　ＮＴ＄２５，４９８");
  const rows = context.FarePaste.parse(html, { ...q, cabin: "business" });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].cabin, "商務艙");
  assert.equal(rows[0].price, 25498);
});
