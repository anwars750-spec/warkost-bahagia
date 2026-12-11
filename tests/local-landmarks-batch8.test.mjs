import test from "node:test";
import assert from "node:assert/strict";
import batch8 from "../lib/landmarks-batch8-reviewed.json" with {type: "json"};
import {localLandmarkSuggestions} from "../lib/local-landmarks.mjs";
import {haversineMeters} from "../lib/delivery.mjs";

const origin={latitude:-6.9217,longitude:106.9272};
const normalize=s=>s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

test("Batch 8 uses distinct public points in all four service sectors",()=>{
 assert.equal(batch8.length,32);
 assert.equal(new Set(batch8.map(p=>p.id)).size,batch8.length);
 assert.equal(new Set(batch8.map(p=>normalize(p.name))).size,batch8.length);
 assert.equal(new Set(batch8.map(p=>p.sector)).size,4);
 assert.equal(new Set(batch8.map(p=>[p.latitude,p.longitude].join(","))).size,batch8.length);
 for (const pin of batch8) {
  assert.ok(haversineMeters(origin,pin)<=10000,pin.name);
  assert.ok(pin.area.length>12,pin.name);
  assert.match(pin.sourceRef,/^https:\/\/(www\.openstreetmap\.org|referensi\.data\.kemendikdasmen\.go\.id)\//);
 }
});

for(const pin of batch8) {
 test(`Batch 8 lookup: ${pin.name}`,()=>{
  const found=localLandmarkSuggestions(pin.name,origin);
  assert.ok(found.length<=3);
  assert.equal(new Set(found.map(p=>p.placeId)).size,found.length);
  const matches=found.filter(x=>x.placeId==="local:"+pin.id);
  assert.equal(matches.length,1);
  assert.deepEqual([matches[0].latitude,matches[0].longitude],[pin.latitude,pin.longitude]);
  assert.equal(found.filter(x=>normalize(x.name)===normalize(pin.name)).length,1);
 });
}

test("Batch 8 preserves prior MPP, Goalpara and three-result cap",()=>{
 const look=(s)=>localLandmarkSuggestions(s,origin);
 assert.equal(look("MPP Kota Sukabumi")[0]?.placeId,look("Mal Pelayanan Publik Kota Sukabumi")[0]?.placeId);
 assert.match(look("MPP Kota Sukabumi")[0]?.name,/Dpmptsp/i);
 assert.equal(look("Goalpara").length,3);
 assert.equal(look("SD").length,3);
});

test("Cisarua keeps the school and the new kelurahan within three suggestions", () => {
  const result = localLandmarkSuggestions("Cisarua", origin);
  assert.equal(result.length, 3);
  assert.equal(new Set(result.map((point) => point.placeId)).size, 3);
  assert.ok(result.some((point) => point.name === "Kantor Kelurahan Cisarua"));
  const school = result.find((point) => point.name === "SD Negeri Cisarua");
  assert.ok(school);
  assert.deepEqual(
    [school.latitude, school.longitude],
    [-6.86991, 106.974393],
  );
  const dam = localLandmarkSuggestions("Bendungan Cisarua", origin)[0];
  assert.equal(dam.name, "Bendungan Cisarua");
});
