import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// Auth illustrations are runtime assets, not catalog/demo seed data. Validate
// their source-to-public-to-manifest contract before shipping a Linux artifact.
export function checkPublicAuthAssets({root=process.cwd(),sourceText,manifest}={}) {
  const source=sourceText??fs.readFileSync(path.join(root,'app/CustomerAuth.js'),'utf8');
  const sources=[...new Set([...source.matchAll(/\bsrc=["'](\/[^"']+)["']/g)].map(m=>m[1]))];
  if(!sources.length)throw Error('AUTH_STATIC_ASSETS_NOT_FOUND');
  return sources.map(url=>{
    if(url.startsWith('/demo/')||url.includes('..')||/[?#\\]/.test(url))throw Error('AUTH_ASSET_EXCLUDED_FROM_PRODUCTION');
    const relative='public'+url,file=path.join(root,relative);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())throw Error('AUTH_PUBLIC_ASSET_MISSING');
    const bytes=fs.readFileSync(file),sha256=createHash('sha256').update(bytes).digest('hex');
    const image=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')||(bytes[0]===255&&bytes[1]===216);
    if(!image)throw Error('AUTH_PUBLIC_ASSET_NOT_IMAGE');
    if(manifest){const entry=manifest.files.find(v=>v.path===relative);if(!entry||entry.sha256!==sha256||entry.bytes!==bytes.length)throw Error('AUTH_PUBLIC_ASSET_NOT_IN_RELEASE_MANIFEST');}
    return {url,path:relative,bytes:bytes.length,sha256};
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const root=path.resolve(process.argv[2]||'.'),manifestPath=path.join(root,'RELEASE_MANIFEST.json');
  const files=checkPublicAuthAssets({root,manifest:fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):undefined});
  console.log(JSON.stringify({status:'PASS_AUTH_PUBLIC_ASSET_CONTRACT',manifestVerified:fs.existsSync(manifestPath),files}));
}
