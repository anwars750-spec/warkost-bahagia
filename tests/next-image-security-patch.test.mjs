// Tiny inert fixtures only: no network, uploaded data, script or resource bomb.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {detectContentType} from 'next/dist/server/image-optimizer/detect-content-type.js';
import {imageOptimizerTransform} from 'next/dist/server/image-optimizer/transform.js';

const svg=Buffer.from('<!--ftypavif--><svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>');
const params={href:'/isolated-security-fixture',width:32,quality:75,mimeType:'image/webp'};
const config={images:{minimumCacheTTL:0,dangerouslyAllowSVG:false}};
const upstream=buffer=>({buffer,contentType:'image/avif',cacheControl:'no-store',etag:'isolated-fixture'});

test('SVG comment containing AVIF brand bytes is classified as SVG, not AVIF',async()=>{
 assert.equal(await detectContentType(svg),'image/svg+xml');
});

test('optimizer rejects inert SVG brand spoofing despite an upstream image/avif header',async()=>{
 await assert.rejects(imageOptimizerTransform(upstream(svg),params,config),e=>e.statusCode===400&&/image type is not allowed/.test(e.message));
});

test('a genuine binary ftyp box still receives AVIF classification',async()=>{
 const box=Buffer.alloc(24);box.writeUInt32BE(24,0);box.write('ftypavif',4,'ascii');
 assert.equal(await detectContentType(box),'image/avif');
});

test('original Warkost raster still optimizes successfully with SVG disabled',async()=>{
 const buffer=fs.readFileSync(new URL('../public/warkost-auth-story.webp',import.meta.url));
 assert.equal(await detectContentType(buffer),'image/webp');
 const result=await imageOptimizerTransform(upstream(buffer),params,config);
 assert.equal(result.contentType,'image/webp');assert.ok(result.buffer.length>0);
 assert.equal(await detectContentType(result.buffer),'image/webp');
});
