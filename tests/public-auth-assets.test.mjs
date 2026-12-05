import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';
import {checkPublicAuthAssets} from '../scripts/check-public-auth-assets.mjs';
const root=path.resolve(import.meta.dirname,'..');
test('all existing auth modes reference real publishable image bytes',()=>{
  const files=checkPublicAuthAssets({root});assert.equal(files.length,2);
  const story=files.find(f=>f.url==='/warkost-auth-story.webp');
  assert.equal(story.sha256,'c0166ef6794075456bff1b7c3cdfddcee34ec8b28d3cd169035cc4b8cc736846');
  assert.equal(story.bytes,154478);assert.ok(fs.readFileSync(path.join(root,story.path)).equals(fs.readFileSync(path.join(root,'public/demo/promo-warkost.webp'))));
});
test('previous demo path rejected even though file exists in source checkout',()=>assert.throws(()=>checkPublicAuthAssets({root,sourceText:'<Image src="/demo/promo-warkost.webp" />'}),/EXCLUDED_FROM_PRODUCTION/));
test('manifest omission rejected; source existence alone is insufficient',()=>assert.throws(()=>checkPublicAuthAssets({root,manifest:{files:[]}}),/NOT_IN_RELEASE_MANIFEST/));
test('exact image hashes and sizes must be represented by release manifest',()=>{
  const files=checkPublicAuthAssets({root});assert.deepEqual(checkPublicAuthAssets({root,manifest:{files}}),files);
  assert.throws(()=>checkPublicAuthAssets({root,manifest:{files:files.map(f=>({...f,sha256:'0'.repeat(64)}))}}),/NOT_IN_RELEASE_MANIFEST/);
});
