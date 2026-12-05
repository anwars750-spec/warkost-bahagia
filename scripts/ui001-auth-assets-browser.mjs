import {chromium,webkit,devices} from '@playwright/test';import fs from 'node:fs';import path from 'node:path';
const base=process.env.UI001_BASE_URL,phase=process.env.UI001_PHASE||'verification',outdir=path.resolve(process.env.UI001_OUTPUT_DIRECTORY||('.uat/ui001/'+phase));if(!base)throw Error('UI001_BASE_URL_REQUIRED');if(!/^https:\/\/warkostbahagia\.com$|^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error('APPROVED_AUDIT_ORIGIN_REQUIRED');fs.mkdirSync(outdir,{recursive:true});
const receipt={recordedUTC:new Date().toISOString(),baseURL:base,phase,profiles:[],credentialInput:false,mutatingRequestsAllowed:0,physicalDevices:'NOT_TESTED'};
const profiles=[{name:'desktop',engine:chromium,viewport:{width:1440,height:1000}},{name:'android',engine:chromium,viewport:{width:393,height:852},isMobile:true,hasTouch:true},{name:'iphone-webkit',engine:webkit,viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:devices['iPhone 13'].userAgent,deviceScaleFactor:3,...(process.platform==='win32'?{executablePath:path.resolve('.uat/origin-final-acceptance-05dec/browsers/webkit-2359/Playwright.exe')}:{})}];
for(const profile of profiles){let browser;const result={name:profile.name,views:[],network:[],blockedMutations:[],externalRequests:[]};
 try{
  browser=await profile.engine.launch({headless:true,...(profile.executablePath?{executablePath:profile.executablePath}:{})});
  const context=await browser.newContext({viewport:profile.viewport,isMobile:!!profile.isMobile,hasTouch:!!profile.hasTouch,serviceWorkers:'block',...(profile.userAgent?{userAgent:profile.userAgent,deviceScaleFactor:3}:{})});
  await context.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==base){result.externalRequests.push(u.hostname);return route.abort();}if(!['GET','HEAD'].includes(r.method())){result.blockedMutations.push(u.pathname);return route.abort();}return route.continue();});
  const page=await context.newPage();page.on('response',r=>{const u=new URL(r.url());if(r.request().resourceType()==='image'||u.pathname==='/_next/image')result.network.push({url:u.pathname+u.search,status:r.status(),contentType:r.headers()['content-type']||null});});
  const first=await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:30000});result.runtimeSHA=first.headers()['x-warkost-release'];if(process.env.UI001_RELEASE_SHA&&result.runtimeSHA!==process.env.UI001_RELEASE_SHA)throw Error('UI001_RUNTIME_SHA_MISMATCH');
  await page.waitForSelector('.guest-login-nav',{timeout:20000});
  async function inspect(mode){
   for(let i=0;i<14;i++){const end=await page.evaluate(()=>{scrollBy(0,700);return scrollY+innerHeight>=document.documentElement.scrollHeight-20});await page.waitForTimeout(100);if(end)break;}
   await page.waitForFunction(()=>[...document.images].every(i=>i.complete),null,{timeout:20000});
   const images=await page.locator('img').evaluateAll(rows=>rows.map(i=>({src:new URL(i.currentSrc||i.src).pathname+new URL(i.currentSrc||i.src).search,alt:i.alt,width:i.naturalWidth,height:i.naturalHeight,complete:i.complete,visible:!!(i.getClientRects().length&&i.getBoundingClientRect().width&&i.getBoundingClientRect().height)})));
   const entry={mode,images,broken:images.filter(i=>i.complete&&i.width===0),horizontalOverflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)};
   await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(outdir,profile.name+'-'+mode+'.png'),fullPage:true});result.views.push(entry);
  }
  await inspect('home');await page.locator('.guest-login-nav').click();await page.locator('[data-auth-mode="login"]').waitFor();await inspect('login');
  await page.getByRole('button',{name:'Belum punya akun? Daftar Akun',exact:true}).click();await page.locator('[data-auth-mode="register"]').waitFor();await inspect('register');
  await page.locator('.guest-login-nav').click();await page.locator('[data-auth-mode="login"]').waitFor();await page.getByRole('button',{name:'Lupa password?',exact:true}).click();await page.locator('[data-auth-mode="password-reset-request"]').waitFor();await inspect('password-reset-request');
  result.status='COMPLETED';await context.close();
 }catch(e){result.status='AUDIT_EXECUTION_FAILED';result.reason=/^[A-Z0-9_]+$/.test(e.message)?e.message:'PUBLIC_UI_AUDIT_INCOMPLETE';result.failureKind={timeout:/timeout/i.test(e.message),strictLocator:/strict mode/i.test(e.message)};}
 finally{if(browser)await browser.close();receipt.profiles.push(result);}
}
receipt.uniqueBrokenSources=[...new Set(receipt.profiles.flatMap(p=>p.views.flatMap(v=>v.broken.map(i=>{const u=new URL(i.src,base);return u.pathname==='/_next/image'?u.searchParams.get('url'):u.pathname;}))))];
receipt.publicBrokenImageCount=receipt.uniqueBrokenSources.length;receipt.status=receipt.profiles.every(p=>p.status==='COMPLETED')?'COMPLETED_PUBLIC_VISUAL_AUDIT':'AUDIT_INCOMPLETE';
if(phase!=='before-production'&&receipt.publicBrokenImageCount===0&&receipt.profiles.every(p=>p.views.every(v=>!v.horizontalOverflow)&&!p.blockedMutations.length&&!p.externalRequests.length))receipt.status='PASS_ZERO_BROKEN_PUBLIC_VISUAL_ASSETS';
fs.writeFileSync(path.join(outdir,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({status:receipt.status,phase,baseURL:base,publicBrokenImageCount:receipt.publicBrokenImageCount,uniqueBrokenSources:receipt.uniqueBrokenSources,profiles:receipt.profiles.map(p=>({name:p.name,status:p.status,views:p.views.map(v=>({mode:v.mode,broken:v.broken.length,overflow:v.horizontalOverflow})),failedImageResponses:p.network.filter(n=>n.status>=400)}))}));
if(receipt.status==='AUDIT_INCOMPLETE'||(phase!=='before-production'&&receipt.status!=='PASS_ZERO_BROKEN_PUBLIC_VISUAL_ASSETS'))process.exitCode=1;
