import {brandIconURL} from '../lib/brand-icons.mjs';
import {completeHotfixAudit} from './ui-hotfix-audit-contract.mjs';
import {createHash} from 'node:crypto';
import {chromium,webkit,devices} from '@playwright/test';import fs from 'node:fs';import path from 'node:path';
const base=process.env.UI001_BASE_URL,phase=process.env.UI001_PHASE||'verification',outdir=path.resolve(process.env.UI001_OUTPUT_DIRECTORY||('.uat/ui001/'+phase));if(!base)throw Error('UI001_BASE_URL_REQUIRED');if(!/^https:\/\/warkostbahagia\.com$|^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error('APPROVED_AUDIT_ORIGIN_REQUIRED');fs.mkdirSync(outdir,{recursive:true});
const receipt={recordedUTC:new Date().toISOString(),baseURL:base,phase,profiles:[],credentialInput:false,mutatingRequestsAllowed:0,physicalDevices:'NOT_TESTED'};
const profiles=[{name:'desktop',engine:chromium,viewport:{width:1440,height:1000}},{name:'android',engine:chromium,viewport:{width:393,height:852},isMobile:true,hasTouch:true},{name:'iphone-webkit',engine:webkit,viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:devices['iPhone 13'].userAgent,deviceScaleFactor:3,...(process.platform==='win32'?{executablePath:path.resolve('.uat/origin-final-acceptance-05dec/browsers/webkit-2359/Playwright.exe')}:{})}];
for(const profile of profiles){let browser;const result={name:profile.name,views:[],network:[],blockedMutations:[],externalRequests:[]};
 try{
  result.stage='browser-launch';browser=await profile.engine.launch({headless:true,...(profile.executablePath?{executablePath:profile.executablePath}:{})});
  const context=await browser.newContext({viewport:profile.viewport,isMobile:!!profile.isMobile,hasTouch:!!profile.hasTouch,serviceWorkers:'block',...(profile.userAgent?{userAgent:profile.userAgent,deviceScaleFactor:3}:{})});
  await context.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==base){result.externalRequests.push(u.hostname);return route.abort();}if(!['GET','HEAD'].includes(r.method())){result.blockedMutations.push(u.pathname);return route.abort();}return route.continue();});
  const page=await context.newPage();page.on('response',r=>{const u=new URL(r.url());if(r.request().resourceType()==='image'||u.pathname==='/_next/image')result.network.push({url:u.pathname+u.search,status:r.status(),contentType:r.headers()['content-type']||null});});
  result.stage='initial-navigation';const first=await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:30000});result.runtimeSHA=first.headers()['x-warkost-release'];if(process.env.UI001_RELEASE_SHA&&result.runtimeSHA!==process.env.UI001_RELEASE_SHA)throw Error('UI001_RUNTIME_SHA_MISMATCH');
  result.iconHeadLinks=await page.locator('link[rel]').evaluateAll(links=>links.filter(l=>l.rel.includes('icon')).map(l=>({rel:l.rel,path:new URL(l.href).pathname,href:new URL(l.href).pathname+new URL(l.href).search,sizes:l.sizes.value,type:l.type})));
  for(const [rel,url,size] of [['icon','/favicon.ico','any'],['icon','/favicon-32x32.png','32x32'],['apple-touch-icon','/apple-touch-icon.png','180x180']])if(!result.iconHeadLinks.some(l=>l.rel===rel&&l.path===url&&l.href===brandIconURL(url)&&l.sizes===size))throw Error('OFFICIAL_ICON_HEAD_LINK_MISSING');
  result.stage='brand-icons';result.iconHTTP=[];
  for(const url of ['/favicon.ico','/favicon-32x32.png','/apple-touch-icon.png','/push-icon-192.png','/push-icon-512.png']){const r=await context.request.get(base+brandIconURL(url)),bytes=await r.body();result.iconHTTP.push({path:url,status:r.status(),contentType:r.headers()['content-type'],bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});if(r.status()!==200||!r.headers()['content-type']?.startsWith('image/'))throw Error('OFFICIAL_ICON_HTTP_OR_MIME_FAILED');}
  // Playwright aborts exact /favicon.ico requests before route handlers (coreBundle requestStarted).
  // Query the same static file for browser decode; independently prove exact bytes match the canonical URL.
  const faviconProbe=await context.request.get(base+brandIconURL('/favicon.ico')+'&ui-hotfix-verify=1');
  result.faviconProbe={status:faviconProbe.status(),sha256:createHash('sha256').update(await faviconProbe.body()).digest('hex')};
  if(result.faviconProbe.status!==200||result.faviconProbe.sha256!==result.iconHTTP[0].sha256)throw Error('FAVICON_BROWSER_PROBE_BYTES_DIFFER');
  result.iconDecode=await page.evaluate(async version=>{const specs=[['/favicon.ico?ui-hotfix-verify=1',0],['/favicon-32x32.png',32],['/apple-touch-icon.png',180],['/push-icon-192.png',192],['/push-icon-512.png',512]],out=[];for(const [path,size] of specs){const url=path.includes('?')?path.replace('?','?v='+version+'&'):path+'?v='+version;const image=new Image();image.src=url;try{await image.decode();out.push({url,width:image.naturalWidth,height:image.naturalHeight,pass:image.naturalWidth>0&&(!size||(image.naturalWidth===size&&image.naturalHeight===size))});}catch{out.push({url,pass:false});}}return out;},brandIconURL('').split('=')[1]);
  if(result.iconDecode.some(i=>!i.pass))throw Error('OFFICIAL_ICON_BROWSER_DECODE_FAILED');
  result.stage='pwa-cache';const manifestResponse=await context.request.get(base+'/manifest.webmanifest'),pwa=await manifestResponse.json();result.pwaIcons=pwa.icons;
  const swResponse=await context.request.get(base+'/sw.js'),sw=await swResponse.text();
  result.cachePolicy={manifest:manifestResponse.headers()['cache-control'],serviceWorker:swResponse.headers()['cache-control'],versionedPushIcon:sw.includes(brandIconURL('/push-icon-192.png')),fetchInterception:/addEventListener\(["']fetch["']|caches\.(open|match|put)/.test(sw)};
  if(!/no-cache|no-store|max-age=0(?:,|$)/.test(result.cachePolicy.manifest||'')||!result.cachePolicy.serviceWorker?.includes('no-store')||!result.cachePolicy.versionedPushIcon||result.cachePolicy.fetchInterception)throw Error('BRAND_ICON_CACHE_REFRESH_CONTRACT_FAILED');
  if(![192,512].every(n=>pwa.icons.some(i=>i.src===brandIconURL('/push-icon-'+n+'.png')&&i.sizes===n+'x'+n&&i.type==='image/png')))throw Error('OFFICIAL_PWA_MANIFEST_ICON_MISMATCH');
  result.stage='guest-navigation-ready';await page.waitForSelector('.guest-login-nav',{timeout:20000});
  async function inspect(mode){
   result.stage=mode+':scroll-and-images';
   // Header readiness does not imply the async catalog has rendered. Native
   // lazy images need an actual viewport visit, not scrollBy while smooth
   // scrolling/layout is still changing (WebKit can otherwise never request one).
   if(mode==='home')await page.locator('.customer-product').first().waitFor({timeout:20000});
   const imagesToVisit=page.locator('img');
   result.imagePreparation??=[];
   for(let i=0;i<await imagesToVisit.count();i++){
    const image=imagesToVisit.nth(i);
    const state=await image.evaluate(i=>({loading:i.loading,complete:i.complete,width:i.naturalWidth,visible:!!(i.getClientRects().length&&i.getBoundingClientRect().width&&i.getBoundingClientRect().height)}));
    result.imagePreparation.push({mode,...state});
    if(state.visible)await image.scrollIntoViewIfNeeded({timeout:20000});
   }
   result.stage=mode+':images-complete';await page.waitForFunction(()=>[...document.images].every(i=>i.complete),null,{timeout:20000});
   const images=await page.locator('img').evaluateAll(rows=>rows.map(i=>({src:new URL(i.currentSrc||i.src).pathname+new URL(i.currentSrc||i.src).search,alt:i.alt,width:i.naturalWidth,height:i.naturalHeight,complete:i.complete,visible:!!(i.getClientRects().length&&i.getBoundingClientRect().width&&i.getBoundingClientRect().height)})));
   const placeholders=await page.locator('input[placeholder]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('placeholder')));if(placeholders.some(p=>/warkost\.local|localhost|example\.com|test@|demo@/i.test(p)))throw Error('DEVELOPMENT_PLACEHOLDER_EXPOSED');
   const entry={mode,placeholders,images,broken:images.filter(i=>i.complete&&i.width===0),horizontalOverflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)};
   result.stage=mode+':screenshot';await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(outdir,profile.name+'-'+mode+'.png'),fullPage:true});result.views.push(entry);
  }
  await inspect('home');await page.locator('.guest-login-nav').click();await page.locator('[data-auth-mode="login"]').waitFor();
  const identifier=page.locator('[data-auth-mode="login"] input[name="identifier"]');result.emailPlaceholder=await identifier.getAttribute('placeholder');
  if(result.emailPlaceholder!=='Masukkan email atau nomor HP'||await identifier.getAttribute('autocomplete')!=='username'||await identifier.inputValue()!=='')throw Error('EMAIL_PLACEHOLDER_OR_LOGIN_IDENTIFIER_CONTRACT_FAILED');
  await inspect('login');
  await page.getByRole('button',{name:'Belum punya akun? Daftar Akun',exact:true}).click();await page.locator('[data-auth-mode="register"]').waitFor();await inspect('register');
  await page.locator('.guest-login-nav').click();await page.locator('[data-auth-mode="login"]').waitFor();await page.getByRole('button',{name:'Lupa password?',exact:true}).click();await page.locator('[data-auth-mode="password-reset-request"]').waitFor();await inspect('password-reset-request');
  result.stage='completed';result.status='COMPLETED';await context.close();
 }catch(e){result.status='AUDIT_EXECUTION_FAILED';result.reason=/^[A-Z0-9_]+$/.test(e.message)?e.message:'PUBLIC_UI_AUDIT_INCOMPLETE';result.failureKind={timeout:/timeout/i.test(e.message),strictLocator:/strict mode/i.test(e.message)};result.failureStage=result.stage;const location=e.stack?.match(/ui001-auth-assets-browser\.mjs:(\d+):(\d+)/);result.failureLocation=location?{line:Number(location[1]),column:Number(location[2])}:null;}
 finally{if(browser)await browser.close();receipt.profiles.push(result);}
}
receipt.uniqueBrokenSources=[...new Set(receipt.profiles.flatMap(p=>p.views.flatMap(v=>v.broken.map(i=>{const u=new URL(i.src,base);return u.pathname==='/_next/image'?u.searchParams.get('url'):u.pathname;}))))];
receipt.publicBrokenImageCount=receipt.uniqueBrokenSources.length;receipt.status=receipt.profiles.every(p=>p.status==='COMPLETED')?'COMPLETED_PUBLIC_VISUAL_AUDIT':'AUDIT_INCOMPLETE';
if(phase!=='before-production'&&completeHotfixAudit(receipt,process.env.UI001_RELEASE_SHA))receipt.status='PASS_ZERO_BROKEN_PUBLIC_VISUAL_ASSETS';
fs.writeFileSync(path.join(outdir,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({status:receipt.status,phase,baseURL:base,publicBrokenImageCount:receipt.publicBrokenImageCount,uniqueBrokenSources:receipt.uniqueBrokenSources,profiles:receipt.profiles.map(p=>({name:p.name,status:p.status,views:p.views.map(v=>({mode:v.mode,broken:v.broken.length,overflow:v.horizontalOverflow})),failedImageResponses:p.network.filter(n=>n.status>=400)}))}));
if(receipt.status==='AUDIT_INCOMPLETE'||(phase!=='before-production'&&receipt.status!=='PASS_ZERO_BROKEN_PUBLIC_VISUAL_ASSETS'))process.exitCode=1;
