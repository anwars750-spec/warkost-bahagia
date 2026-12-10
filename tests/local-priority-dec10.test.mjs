import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCombinedSearch } from '../lib/local-area-search.mjs';
import { haversineMeters } from '../lib/delivery.mjs';
import { localLandmarkSuggestions } from '../lib/local-landmarks.mjs';
import verifiedSchools from '../lib/landmarks-priority-dec10.json' with { type: 'json' };

const origin = { latitude:-6.9217, longitude:106.9272 };
const path = fileURLToPath(new URL('../lib/local-area-index.sqlite', import.meta.url));
const get = q => localLandmarkSuggestions(q, origin);

test('three official school points show on short and address-context searches', () => {
  const rows = [
    ['Ciseureuh', 'Ciseureuh Karang Tengah', 'npsn-20221663'],
    ['Insan Mandiri', 'Insan Mandiri Cipanengah', 'npsn-20254130'],
    ['Subangjaya 1', 'SDN Subangjaya 1 Terate', 'npsn-20221682'],
  ];
  for (const [short, full, id] of rows) {
    const point = verifiedSchools.find(r=>r.id===id);
    assert.ok(haversineMeters(origin, point)<=10000);
    for (const q of [short,full]) {
      const hits=get(q);
      assert.ok(hits.length<=3,q);
      const [match]=hits.filter(r=>r.placeId==='local:'+id);
      assert.ok(match,q);
      assert.deepEqual([match.latitude,match.longitude],[point.latitude,point.longitude]);
    }
  }
  assert.ok(!get('SDN Subangjaya 11').some(r=>r.placeId==='local:npsn-20221682'));
  assert.ok(!get('SDN Pintukisi').some(r=>r.placeId==='local:npsn-20221708'));
});

test('Citimall alias reuses the active Supermall ID and exact pin', () => {
  const id='local:b3-ccbe87749d880d31';
  for (const q of ['Citimall','Citimall Sukabumi','Supermall Sukabumi']) {
    const hits=get(q).filter(r=>r.placeId===id);
    assert.equal(hits.length,1,q);
    assert.deepEqual([hits[0].latitude,hits[0].longitude],[-6.9222698,106.9286652]);
  }
});

test('Gang Terate matches as a suggestion but cannot produce a delivery quote by itself', () => {
  const index=createCombinedSearch({path,origin,searchLandmarks:localLandmarkSuggestions});
  try {
    for (const q of ['Terate','Gg Terate','Gang Terate Subangjaya']) {
      const rows=index.lookup(q);
      assert.ok(rows.length<=3,q);
      const gang=rows.find(r=>r.placeId==='area:gang:32.72.02.1006:terate');
      assert.ok(gang,q);
      assert.equal(gang.requiresPinConfirmation,true);
      assert.ok(!('latitude' in gang)&&!('longitude' in gang));
    }
  } finally {index.close();}
});
