import test from "node:test";
import assert from "node:assert/strict";
import batch9 from "../lib/landmarks-batch9-reviewed.json" with {type: "json"};
import {localLandmarkSuggestions} from "../lib/local-landmarks.mjs";
import {haversineMeters} from "../lib/delivery.mjs";

const origin={latitude:-6.9217,longitude:106.9272};
const normalize=s=>s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

test("Batch 9 uses distinct public points in all four service sectors",()=>{
 assert.equal(batch9.length,20);
 assert.equal(new Set(batch9.map(p=>p.id)).size,batch9.length);
 assert.equal(new Set(batch9.map(p=>normalize(p.name))).size,batch9.length);
 assert.equal(new Set(batch9.map(p=>p.sector)).size,4);
 assert.equal(new Set(batch9.map(p=>[p.latitude,p.longitude].join(","))).size,batch9.length);
 for (const pin of batch9) {
  assert.ok(haversineMeters(origin,pin)<=10000,pin.name);
  assert.ok(pin.area.length>12,pin.name);
  assert.match(pin.sourceRef,/^https:\/\/(www\.openstreetmap\.org|referensi\.data\.kemendikdasmen\.go\.id)\//);
 }
});

for(const pin of batch9) {
 test(`Batch 9 lookup: ${pin.name}`,()=>{
  const found=localLandmarkSuggestions(pin.name,origin);
  assert.ok(found.length<=3);
  assert.equal(new Set(found.map(p=>p.placeId)).size,found.length);
  const matches=found.filter(x=>x.placeId==="local:"+pin.id);
  assert.equal(matches.length,1);
  assert.deepEqual([matches[0].latitude,matches[0].longitude],[pin.latitude,pin.longitude]);
  assert.equal(found.filter(x=>normalize(x.name)===normalize(pin.name)).length,1);
 });
}

test("Batch 9 preserves prior MPP, Goalpara and three-result cap",()=>{
 const look=(s)=>localLandmarkSuggestions(s,origin);
 assert.equal(look("MPP Kota Sukabumi")[0]?.placeId,look("Mal Pelayanan Publik Kota Sukabumi")[0]?.placeId);
 assert.match(look("MPP Kota Sukabumi")[0]?.name,/Dpmptsp/i);
 assert.equal(look("Goalpara").length,3);
 assert.equal(look("SD").length,3);
});

test("Cicadas Girang in Jayamekar remains distinct from the Cikundul school", () => {
  const picks = localLandmarkSuggestions("SDN Cicadas Girang Jayamekar", origin);
  const point = picks.find((x) => x.placeId === "local:npsn-20221454");
  assert.ok(point);
  assert.match(point.address, /Jayamekar/);
  assert.deepEqual([point.latitude, point.longitude], [-6.9585, 106.926]);
  assert.notEqual(localLandmarkSuggestions("SD Negeri Cicadas Cikundul", origin)[0]?.placeId, point.placeId);
});
