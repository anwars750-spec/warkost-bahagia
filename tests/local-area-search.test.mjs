import assert from 'node:assert/strict';
import test from 'node:test';
import { localAreaAndLandmarkSuggestions } from '../lib/local-area-search.mjs';
import { localLandmarkSuggestions } from '../lib/local-landmarks.mjs';
const origin={latitude:-6.9217,longitude:106.9272};
test('returns area aliases once and never as a delivery pin',()=>{
 const named=localAreaAndLandmarkSuggestions('Kampung Layangan',origin);
 assert.equal(named.length,1);assert.equal(named[0].name,'Kampung Babakan Jampang');
 const sameName=localAreaAndLandmarkSuggestions('Kp Cidadap',origin);
 assert.equal(sameName.length,2);
 for(const row of [...named,...sameName]){
  assert.equal(row.requiresPinConfirmation,true);
  assert(!('latitude' in row));assert(!('longitude' in row));
 }
});
test('ordinary search keeps known landmarks and the overall three-result cap',()=>{
 for(const q of ['SD','Goalpara','Mangkalaya','Cikole','Sukaraja']){
  const rows=localAreaAndLandmarkSuggestions(q,origin);
  assert(rows.length<=3);
  assert.deepEqual(rows.filter(r=>r.source==='local-landmark'),localLandmarkSuggestions(q,origin));
 }
});
test('different shop coordinates retain the prior landmark behavior',()=>{
 const shifted={latitude:-6.9213456,longitude:106.9309032};
 for(const q of ['Kp Cidadap','Kampung Layangan','Goalpara','SD'])
  assert.deepEqual(localAreaAndLandmarkSuggestions(q,shifted),localLandmarkSuggestions(q,shifted));
});
