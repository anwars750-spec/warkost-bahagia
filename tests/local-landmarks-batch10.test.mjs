import test from "node:test";
import assert from "node:assert/strict";
import batch10 from "../lib/landmarks-batch10-reviewed.json" with {type:"json"};
import { localLandmarkSuggestions } from "../lib/local-landmarks.mjs";
import { haversineMeters } from "../lib/delivery.mjs";

const origin = {latitude:-6.9217,longitude:106.9272};
const look = s => localLandmarkSuggestions(s,origin);

test("Batch 10 exact points are unique, within 10 km and cover four sectors", () => {
  assert.equal(batch10.length,18);
  for (const select of [p=>p.id,p=>p.name,p=>p.latitude+","+p.longitude]) {
    assert.equal(new Set(batch10.map(select)).size, batch10.length);
  }
  assert.equal(new Set(batch10.map(p=>p.sector)).size,4);
  for (const p of batch10) {
    assert.ok(haversineMeters(origin,p)<=10000,p.name);
    assert.match(p.sourceRef,/^https:\/\/www\.openstreetmap\.org\/(node|way)\/\d+$/);
  }
});

for (const p of batch10) test("Batch 10 lookup: " + p.name, () => {
  for (const query of [p.name,...p.aliases]) {
    const found=look(query);
    assert.ok(found.length<=3,query);
    assert.equal(new Set(found.map(x=>x.placeId)).size,found.length,query);
    const [hit]=found.filter(x=>x.placeId==="local:"+p.id);
    assert.ok(hit,query);
    assert.deepEqual([hit.latitude,hit.longitude],[p.latitude,p.longitude]);
  }
});

test("Bank Sinarmas branches are independently searchable and never collapse into one",()=>{
  assert.notEqual(look("Bank Sinarmas Ahmad Yani")[0]?.placeId,look("Bank Sinarmas RA Kosasih")[0]?.placeId);
  assert.match(look("Bank Sinarmas Ahmad Yani")[0]?.address,/235/);
  assert.match(look("Bank Sinarmas RA Kosasih")[0]?.address,/118/);
});

test("Distinctive one-word names suggest the new sites without GPS",()=>{
  for (const [query,id] of [["Baiturrahim","b10-osm-way-1124043311"],["Joglo","b10-osm-node-7880507286"],["Starbucks","b10-osm-node-13431567803"]]) {
    assert.ok(look(query).some(x=>x.placeId==="local:"+id),query);
  }
});

test("Previously tested short queries preserve output and the three-result cap",()=>{
  assert.equal(look("SD").length,3);
  assert.deepEqual(look("Goalpara").slice(0,2).map(x=>x.name),["Goalpara Hills Tahap 2","SD Negeri Cidadap I"]);
  assert.ok(look("Cisarua").some(x=>x.name==="SD Negeri Cisarua"));
});
