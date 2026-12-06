import fs from 'node:fs';import path from 'node:path';import sharp from 'sharp';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
export const OFFICIAL_LOGO_SHA256='3423d4b2edbc231812edb440b3e427f006134c1c5f1c0d4c1bdbdd36e5540fd6';
export const ICON_SPECS=[['favicon-32x32.png',32,false],['apple-touch-icon.png',180,true],['push-icon-192.png',192,false],['push-icon-512.png',512,false]];
const check=(v,s)=>{if(!v)throw Error(s)},hash=b=>createHash('sha256').update(b).digest('hex');
// Only the W and B white silhouettes are extracted from the hash-pinned original.
// Connected-component isolation excludes neighbouring letters; monochrome normalization
// implements the approved black/white lock, without fonts, traced substitutes or AI art.
export const GLYPH_RECIPE=[{letter:'W',left:162,top:139,width:248,height:304,pixels:43415,x:34,y:102,targetWidth:235},{letter:'B',left:146,top:511,width:176,height:257,pixels:29586,x:275,y:104,targetWidth:202}];
const monograms=new Map();
export async function originalMonogram(root=process.cwd()){
  if(monograms.has(root))return monograms.get(root);
  const promise=(async()=>{
    const original=fs.readFileSync(path.join(root,'public/warkost-bahagia-logo-clean.png'));
    check(hash(original)===OFFICIAL_LOGO_SHA256,'OFFICIAL_LOGO_SOURCE_CHANGED');
    const {data,info}=await sharp(original).ensureAlpha().raw().toBuffer({resolveWithObject:true}),black=[],white=[];
    for(const g of GLYPH_RECIPE){
      const mask=Buffer.alloc(g.width*g.height),seen=new Uint8Array(mask.length);let largest=[];
      const eligible=k=>{const x=k%g.width,y=Math.floor(k/g.width),i=((g.top+y)*info.width+g.left+x)*4;return data[i+3]>128&&Math.min(data[i],data[i+1],data[i+2])>=150;};
      for(let k=0;k<mask.length;k++){if(seen[k]||!eligible(k))continue;const q=[k];seen[k]=1;for(let j=0;j<q.length;j++){const i=q[j],x=i%g.width;for(const n of [x>0?i-1:-1,x<g.width-1?i+1:-1,i-g.width,i+g.width])if(n>=0&&n<mask.length&&!seen[n]&&eligible(n)){seen[n]=1;q.push(n);}}if(q.length>largest.length)largest=q;}
      check(largest.length===g.pixels,'ORIGINAL_LETTER_COMPONENT_CHANGED');for(const k of largest)mask[k]=255;
      const {data:alpha,info:m}=await sharp(mask,{raw:{width:g.width,height:g.height,channels:1}}).resize({width:g.targetWidth}).toColourspace('b-w').raw().toBuffer({resolveWithObject:true});
      const rgba=Buffer.alloc(m.width*m.height*4),stroke=Buffer.alloc((m.width+64)*(m.height+64)*4);
      for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){const i=y*m.width+x;rgba[i*4]=rgba[i*4+1]=rgba[i*4+2]=255;rgba[i*4+3]=alpha[i];if(alpha[i]<128)continue;for(let dy=-26;dy<=26;dy++)for(let dx=-26;dx<=26;dx++)if(dx*dx+dy*dy<=676)stroke[((y+32+dy)*(m.width+64)+x+32+dx)*4+3]=255;}
      black.push({input:await sharp(stroke,{raw:{width:m.width+64,height:m.height+64,channels:4}}).png().toBuffer(),left:g.x-32,top:g.y-32});white.push({input:await sharp(rgba,{raw:{width:m.width,height:m.height,channels:4}}).png().toBuffer(),left:g.x,top:g.y});
    }
    return sharp({create:{width:512,height:512,channels:4,background:'#0000'}}).composite([...black,...white]).png().toBuffer();
  })();monograms.set(root,promise);return promise;
}
export async function officialIcon(size,opaque=false,root=process.cwd()){
  let image=sharp(await originalMonogram(root)).resize(size,size,{fit:'contain',background:'#0000'});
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
  const ico=fs.readFileSync(path.join(root,'public/favicon.ico'));for(const f of icoFrames(ico))await assertOriginalPixels(f.bytes,await officialIcon(f.size,false,root),f.size);
  result.push({path:'public/favicon.ico',bytes:ico.length,sha256:hash(ico),sizes:[16,32,48,64]});
  const monogram=fs.readFileSync(path.join(root,'public/warkost-wb-monogram.png'));await assertOriginalPixels(monogram,await originalMonogram(root),512);result.push({path:'public/warkost-wb-monogram.png',bytes:monogram.length,sha256:hash(monogram)});
  const source=fs.readFileSync(path.join(root,'public/warkost-bahagia-logo-clean.png'));result.push({path:'public/warkost-bahagia-logo-clean.png',bytes:source.length,sha256:hash(source)});
  if(manifest)for(const f of result){const entry=manifest.files.find(x=>x.path===f.path);check(entry&&entry.bytes===f.bytes&&entry.sha256===f.sha256,'BRAND_ICON_NOT_IN_RELEASE_MANIFEST');}
  return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const write=process.argv[2]==='--write',root=path.resolve(write?'.':process.argv[2]||'.');
  if(write){for(const [name,size,opaque] of ICON_SPECS)fs.writeFileSync(path.join(root,'public',name),await officialIcon(size,opaque,root));const frames=[];for(const size of [16,32,48,64])frames.push({size,bytes:await officialIcon(size,false,root)});fs.writeFileSync(path.join(root,'public/favicon.ico'),encodeIco(frames));}
  if(write)fs.writeFileSync(path.join(root,'public/warkost-wb-monogram.png'),await originalMonogram(root));
  const p=path.join(root,'RELEASE_MANIFEST.json'),manifest=fs.existsSync(p)?JSON.parse(fs.readFileSync(p)):undefined;
  console.log(JSON.stringify({status:'PASS_ORIGINAL_BRAND_ICON_ASSETS',sourceLogoSHA256:OFFICIAL_LOGO_SHA256,renderMethod:'ORIGINAL_W_B_COMPONENTS_MONOCHROME_NO_FONT_OR_REDRAW',manifestVerified:!!manifest,files:await checkBrandAssets({root,manifest})}));
}
