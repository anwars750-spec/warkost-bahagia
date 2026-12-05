import fs from 'node:fs';import path from 'node:path';import sharp from 'sharp';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
export const OFFICIAL_LOGO_SHA256='3423d4b2edbc231812edb440b3e427f006134c1c5f1c0d4c1bdbdd36e5540fd6';
export const ICON_SPECS=[['favicon-32x32.png',32,true],['apple-touch-icon.png',180,true],['push-icon-192.png',192,false],['push-icon-512.png',512,false]];
const check=(v,s)=>{if(!v)throw Error(s)},hash=b=>createHash('sha256').update(b).digest('hex');
export async function officialIcon(size,opaque=true,root=process.cwd()){
  const original=fs.readFileSync(path.join(root,'public/warkost-bahagia-logo-clean.png'));
  check(hash(original)===OFFICIAL_LOGO_SHA256,'OFFICIAL_LOGO_SOURCE_CHANGED');
  let image=sharp(original).resize(size,size,{fit:'contain',background:'#ffffff'});
  if(opaque)image=image.flatten({background:'#ffffff'});
  return image.png().toBuffer();
}
export function encodeIco(frames){
  const header=Buffer.alloc(6+16*frames.length);header.writeUInt16LE(1,2);header.writeUInt16LE(frames.length,4);let offset=header.length;
  frames.forEach(({size,bytes},i)=>{const at=6+i*16;header[at]=size===256?0:size;header[at+1]=size===256?0:size;header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(bytes.length,at+8);header.writeUInt32LE(offset,at+12);offset+=bytes.length;});
  return Buffer.concat([header,...frames.map(f=>f.bytes)]);
}
export function icoFrames(bytes){
  check(bytes.readUInt16LE(0)===0&&bytes.readUInt16LE(2)===1&&bytes.readUInt16LE(4)===4,'FAVICON_ICO_DIRECTORY_INVALID');
  return [16,32,48,64].map((size,i)=>{const at=6+16*i,length=bytes.readUInt32LE(at+8),offset=bytes.readUInt32LE(at+12);check(bytes[at]===size&&bytes[at+1]===size&&offset>=70&&offset+length<=bytes.length,'FAVICON_ICO_FRAME_INVALID');return {size,bytes:bytes.subarray(offset,offset+length)};});
}
export async function assertOriginalPixels(actual,expected,size){
  const a=await sharp(actual).ensureAlpha().raw().toBuffer({resolveWithObject:true}),e=await sharp(expected).ensureAlpha().raw().toBuffer();
  check(a.info.width===size&&a.info.height===size&&a.data.equals(e),'BRAND_ICON_DIFFERS_FROM_ORIGINAL_ARTWORK');
}
export async function checkBrandAssets({root=process.cwd(),manifest}={}){
  const result=[];
  for(const [name,size,opaque] of ICON_SPECS){const bytes=fs.readFileSync(path.join(root,'public',name));await assertOriginalPixels(bytes,await officialIcon(size,opaque,root),size);result.push({path:'public/'+name,bytes:bytes.length,sha256:hash(bytes),width:size,height:size});}
  const ico=fs.readFileSync(path.join(root,'public/favicon.ico'));for(const f of icoFrames(ico))await assertOriginalPixels(f.bytes,await officialIcon(f.size,true,root),f.size);
  result.push({path:'public/favicon.ico',bytes:ico.length,sha256:hash(ico),sizes:[16,32,48,64]});
  const source=fs.readFileSync(path.join(root,'public/warkost-bahagia-logo-clean.png'));result.push({path:'public/warkost-bahagia-logo-clean.png',bytes:source.length,sha256:hash(source)});
  if(manifest)for(const f of result){const entry=manifest.files.find(x=>x.path===f.path);check(entry&&entry.bytes===f.bytes&&entry.sha256===f.sha256,'BRAND_ICON_NOT_IN_RELEASE_MANIFEST');}
  return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const write=process.argv[2]==='--write',root=path.resolve(write?'.':process.argv[2]||'.');
  if(write){for(const [name,size,opaque] of ICON_SPECS.filter(s=>s[2]))fs.writeFileSync(path.join(root,'public',name),await officialIcon(size,opaque,root));const frames=[];for(const size of [16,32,48,64])frames.push({size,bytes:await officialIcon(size,true,root)});fs.writeFileSync(path.join(root,'public/favicon.ico'),encodeIco(frames));}
  const p=path.join(root,'RELEASE_MANIFEST.json'),manifest=fs.existsSync(p)?JSON.parse(fs.readFileSync(p)):undefined;
  console.log(JSON.stringify({status:'PASS_ORIGINAL_BRAND_ICON_ASSETS',sourceLogoSHA256:OFFICIAL_LOGO_SHA256,renderMethod:'RESIZE_ORIGINAL_PNG_ONLY_NO_FONT_OR_REDRAW',manifestVerified:!!manifest,files:await checkBrandAssets({root,manifest})}));
}
