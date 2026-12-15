"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { carrierFor, compare, featuredTrip, carriers } = require("../assets/compare");
const { splitReferences } = require("../assets/fares");
const trip = { origin:"TPE", destination:"NRT", departure:"2030-04-15", returnDate:"2030-04-19",
  direct:false, adults:1, cabin:"economy" };
const quote = (airline, seller, price, fields) => ({ ...trip, cabin:"經濟艙", airline, seller, price, ...fields });

test("carrier aliases merge across vendors, minimum has all of its competitors attached", () => {
  const data = Object.freeze([
    quote("EVA Air", "X", 12000), quote("長榮航空（BR）", "Y", 8800),
    quote("China Airlines", "X", 9000), quote("華航", "Z", 10300),
    quote("br", "Z", 9300), quote("Different language", "X", 10000, { carrierCodes:["BR"] })
  ]);
  const { rows, min, max } = compare(data);
  assert.deepEqual(rows.map(x => [x.name, x.code, x.price, x.delta]), [
    ["長榮航空","BR",8800,0], ["中華航空","CI",9000,200]
  ]);
  assert.deepEqual(rows[0].offers.map(x=>x.price), [8800,9300,10000,12000]);
  assert.equal(min,8800);
  assert.equal(max,9000);
  assert.equal(rows[0].percent, 8800/9000*100);
  assert.equal(rows[1].percent,100);
  assert.deepEqual(compare(data, "seller").rows.map(r=>[r.name,r.price]), [["Y",8800],["X",9000],["Z",9300]]);
  assert.equal(data[0].price,12000);
});

test("mixed carriers stay separate from both individual airlines in either direction", () => {
  const data = [quote("CI","X",100),quote("BR","Y",150),quote("長榮航空、華航","X",90),
    quote("華航、長榮航空","X",110,{ carrierCodes:["CI","BR","CI"] })];
  const rows = compare(data).rows;
  assert.equal(rows.length,3);
  assert.ok(rows[0].mixed);
  assert.equal(rows[0].code,null);
  assert.equal(rows[0].offers.length,2);
  assert.equal(rows[1].price,100);
  assert.equal(rows[2].price,150);
  assert.equal(carrierFor(quote("中華航空＋華航","X",90)).code,"CI");
});

test("missing airline identities never substitute a seller or set the airline baseline", () => {
  const data = [quote("","星宇航空",6100),quote("行銷航空待確認","某站",6300),quote("STARLUX","某站",7000),
    quote("Unknown","V",10),quote("United Airlines","Z",0),quote("AB","Z",NaN)];
  const result = compare(data);
  assert.equal(result.rows.length,1);
  assert.equal(result.min,7000);
  assert.equal(result.unassigned,3);
  assert.equal(compare(data,"seller").rows.length,3);
  assert.equal(carrierFor(quote("亞洲航空","X",20)).code,null);
  assert.equal(compare([]).rows.length,0);
});

test("sorting preserves ties, zero baseline, relative price differences and every airline", () => {
  const data = Object.keys(carriers).map((key,i)=>quote(key, "X", 13000+3*i));
  data.push(quote("測試航空","Y",13000),quote("測試航空乙","X",13000.1));
  const { rows } = compare(data,"airline","desc");
  assert.equal(rows.length,data.length);
  assert.equal(rows[0].percent,100);
  assert.equal(rows.at(-3).delta,0.1);
  assert.equal(rows.at(-2).delta,0);
  assert.equal(rows.at(-1).delta,0);
  assert.equal(compare(data,"airline","name").min,13000);
});

test("suggested dates never combine unrelated dates, routes or cabins to inflate the airline count", () => {
  const alt = { departure:"2030-04-16" };
  const data = [quote("BR","a",400),quote("JX","a",450,{ destination:"KIX" }),quote("JL","a",460,{ cabin:null }),
    quote("BR","b",390),quote("CI","b",400,alt),quote("MM","a",200,alt)];
  assert.equal(featuredTrip(data).departure,alt.departure);
  assert.equal(featuredTrip([]),undefined);
});

test("a cheaper estimate, unlabelled flight and another trip cannot undercut confirmed quotes", () => {
  const data = [quote("BR","a",800,{ cabin:null }),quote("BR","a",1200),quote("MM","b",500,{ returnDate:"2030-04-20" }),
    quote("JL","a",2500,{ cabin:"商務艙" })];
  const { matching, supplementary, otherDates } = splitReferences(data,trip,trip.departure);
  assert.equal(compare(matching).min,1200);
  assert.equal(compare(supplementary).min,800);
  assert.equal(otherDates.length,1);
  const group = splitReferences(data,{ ...trip, adults:4 },trip.departure);
  assert.equal(group.matching.length,0);
  assert.equal(compare(group.supplementary).min,800);
});

test("all configured airline badges are bundled local PNG images", () => {
  for (const code of Object.keys(carriers)) {
    const asset = readFileSync(require.resolve("../assets/airlines/" + code + ".png"));
    assert.equal(asset.toString("hex",0,8), "89504e470d0a1a0a", code);
    assert.equal(asset.readUInt32BE(16),70);
    assert.equal(asset.readUInt32BE(20),70);
  }
});

test("bilingual airline labels resolve to the same carrier without guessing shared brands", () => {
  for (const [label, code] of [["捷星日本 Jetstar Japan", "GK"], ["泰瑞航空（原德威）", "TW"], ["春秋航空 Spring Airlines", "9C"],
    ["菲律賓亞航 AirAsia", "Z2"], ["泰國越捷航空公司", "VZ"], ["海南航空 Hainan Airlines", "HU"]]) {
    assert.equal(carrierFor({ airline: label })?.code, code, label);
  }
  for (const label of ["亞洲航空 AirAsia", "AirAsia", "Jetstar"]) assert.equal(carrierFor({ airline: label })?.code, null, label);
});
