import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import sharp from 'sharp';
import {officialIcon,assertOriginalPixels,icoFrames,checkBrandAssets} from '../scripts/brand-icon-assets.mjs';
const root=path.resolve(import.meta.dirname,'..');
const officialIconBuffer=await officialIcon(32,true,root);
test('favicon, Apple and existing PWA icons use the exact official artwork',async()=>{const files=await checkBrandAssets({root});assert.equal(files.length,6);});
test('generic valid PNG cannot replace the official logo',async()=>{const generic=await sharp({create:{width:32,height:32,channels:3,background:'#fff'}}).png().toBuffer();await assert.rejects(()=>assertOriginalPixels(generic,officialIconBuffer,32),/BRAND_ICON/);});
test('favicon ICO contains all native sizes of original artwork',async()=>{const frames=icoFrames(fs.readFileSync(path.join(root,'public/favicon.ico')));assert.deepEqual(frames.map(f=>f.size),[16,32,48,64]);for(const f of frames)await assertOriginalPixels(f.bytes,await officialIcon(f.size,true,root),f.size);});
test('Apple home-screen icon is opaque 180px original logo',async()=>{const image=sharp(path.join(root,'public/apple-touch-icon.png')),metadata=await image.metadata();assert.equal(metadata.width,180);assert.equal(metadata.height,180);assert.equal(metadata.hasAlpha,false);});
test('icons must be covered by the actual immutable artifact manifest',async()=>{const files=await checkBrandAssets({root});assert.deepEqual(await checkBrandAssets({root,manifest:{files}}),files);await assert.rejects(()=>checkBrandAssets({root,manifest:{files:files.filter(f=>!f.path.endsWith('favicon.ico'))}}),/NOT_IN_RELEASE_MANIFEST/);});
