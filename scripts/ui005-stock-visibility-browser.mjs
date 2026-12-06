// Real HTTP/UI against the caller's isolated loopback SQLite fixture only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium,webkit,devices,request} from '@playwright/test';
const base=process.env.UI005_BASE_URL,out=path.resolve(process.env.UI005_OUTPUT_DIRECTORY||'.uat/ui005/browser');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base||''))throw Error('UI005_ISOLATED_LOOPBACK_REQUIRED');
if(!process.env.UI005_FIXTURE_PASSWORD)throw Error('UI005_SYNTHETIC_FIXTURE_PASSWORD_REQUIRED');
fs.mkdirSync(out,{recursive:true});
const receipt={recordedUTC:new Date().toISOString(),candidateSHA:process.env.UI005_RELEASE_SHA,fixtureOnly:true,profiles:[],internalRoles:[],providerRequests:0,emailSent:0,physicalDevices:'NOT_TESTED'};
const publicKeys=['id','category_id','subcategory_id','name','description','price','image_url','badge_type','stock_unit','price_unit_quantity','minimum_order_quantity','order_step_quantity','unlimited_stock','available_quantity','in_stock'].sort();
function publicContract(menu){
 const rows=menu.products.filter(p=>p.id>=9001&&p.id<=9005);assert.equal(rows.length,5);
 for(const p of rows)assert.deepEqual(Object.keys(p).sort(),publicKeys);
 assert.equal(rows.find(p=>p.id===9001).available_quantity,10); // Required existing cart cap; no stock total/reservation count.
 assert.equal(rows.find(p=>p.id===9002).in_stock,0);
 assert.equal(rows.find(p=>p.id===9003).in_stock,1);
 assert.equal(rows.find(p=>p.id===9004).in_stock,0); // Weighted stock below minimum.
 return rows;
}
async function login(api,role){
 const r=await api.post(base+'/api/login',{data:{identifier:role.toLowerCase()+'@warkost.local',password:process.env.UI005_FIXTURE_PASSWORD}});
 assert.equal(r.status(),200,'REAL_FIXTURE_PASSWORD_LOGIN_'+role);assert.equal((await r.json()).user.role,role);
}
const profiles=[{name:'desktop',engine:chromium,viewport:{width:1440,height:1000}},{name:'android',engine:chromium,viewport:{width:393,height:852},isMobile:true,hasTouch:true},{name:'iphone-webkit',engine:webkit,viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:devices['iPhone 13'].userAgent,deviceScaleFactor:3,...(process.platform==='win32'?{executablePath:path.resolve('.uat/origin-final-acceptance-05dec/browsers/webkit-2359/Playwright.exe')}:{})}];
for(const profile of profiles){
 let browser;
 const result={name:profile.name,views:[],api:[],blockedExternalRequests:[],stockOrOrderingMutations:[]};
 try{
  browser=await profile.engine.launch({headless:true,...(profile.executablePath?{executablePath:profile.executablePath}:{})});
  const context=await browser.newContext({viewport:profile.viewport,isMobile:!!profile.isMobile,hasTouch:!!profile.hasTouch,serviceWorkers:'block',...(profile.userAgent?{userAgent:profile.userAgent,deviceScaleFactor:3}:{})});
  await context.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin!==base){result.blockedExternalRequests.push(u.hostname);return route.abort();}
   if(!['GET','HEAD'].includes(r.method())){result.stockOrOrderingMutations.push(u.pathname);return route.abort();}
   return route.continue();
  });
  const page=await context.newPage();
  const card=id=>page.locator('.customer-product').filter({has:page.getByRole('heading',{name:({9001:'UI005 Available',9002:'UI005 Sold Out',9003:'UI005 Unlimited',9004:'UI005 Below Minimum',9005:'UI005 Grams'})[id],exact:true})});
  async function inspect(mode){
   const response=await page.goto(base+'/',{waitUntil:'domcontentloaded'});
   assert.equal(response.headers()['x-warkost-release'],receipt.candidateSHA);
   await card(9001).waitFor();
   for(let i=0;i<16;i++){await page.evaluate(()=>scrollBy(0,700));await page.waitForTimeout(80);}
   await page.waitForFunction(()=>[...document.images].every(i=>i.complete));
   const text=await page.locator('.customer-catalog').innerText();
   assert.doesNotMatch(text,/\bstok\s*(?:\d|tanpa\s+batas|habis)|sisa\s*\d/i);
   assert.equal(await page.locator('.customer-stock-out-text').count(),0);
   const snapshots=[];
   for(const id of [9001,9002,9003,9004,9005]){
    const c=card(id);assert.equal(await c.count(),1);
    assert.ok((await c.locator('.product-body > p').innerText()).length>0);
    assert.ok((await c.locator('.product-body > small').first().innerText()).length>0);
    assert.match(await c.locator('.product-price-stack > strong').innerText(),/Rp/);
    const image=await c.locator('img').evaluate(i=>({complete:i.complete,width:i.naturalWidth}));assert.ok(image.complete&&image.width>0);
    const badge=await c.locator('.customer-stock-out-badge').count();
    if([9002,9004].includes(id)){
     assert.equal(badge,1);assert.equal(await c.locator('.customer-stock-out-badge').innerText(),'Habis');
     assert.equal(await c.getAttribute('aria-disabled'),'true');assert.equal(await c.getAttribute('tabindex'),'-1');
     assert.equal(await c.locator('.guest-product-cta,.qty button').count(),0);
     const before=await page.locator('.customer-product.has-quantity').count();await c.click({force:true});await page.waitForTimeout(80);
     assert.equal(await page.locator('.customer-product.has-quantity').count(),before);assert.equal(await page.locator('[data-auth-mode="login"]').count(),0);
    }else{
     assert.equal(badge,0);assert.match(await c.locator('.product-foot').innerText(),/Pesan/);
    }
    // Removing the actual stock row collapses the existing grid; no hidden spacer.
    const smallCount=await c.locator('.product-price-stack > small').count();assert.equal(smallCount,id===9004||id===9005?1:0);
    snapshots.push({id,photoLoaded:true,priceAndDetailsPreserved:true,soldOutBadge:!!badge,priceSupportingRows:smallCount});
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
   const broken=await page.locator('img').evaluateAll(images=>images.filter(i=>!i.complete||i.naturalWidth===0).length);assert.equal(broken,0);
   await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(out,profile.name+'-'+mode+'.png'),fullPage:true});
   result.views.push({mode,noStockLabels:true,soldOutDisabled:true,imagesBroken:broken,horizontalOverflow:false,products:snapshots});
  }
  publicContract(await (await context.request.get(base+'/api/menu')).json());
  for(const ep of ['inventory','stock'])assert.equal((await context.request.get(base+'/api/'+ep)).status(),401);
  await inspect('guest');
  // Existing guest order CTA still opens login.
  await card(9001).locator('.guest-product-cta').click();await page.locator('[data-auth-mode="login"]').waitFor();
  await login(context.request,'CUSTOMER');
  publicContract(await (await context.request.get(base+'/api/menu')).json());
  for(const ep of ['inventory','stock'])assert.equal((await context.request.get(base+'/api/'+ep)).status(),403);
  await inspect('customer');
  // The previously required finite cap still works without displaying the stock label.
  for(let i=0;i<12;i++)await card(9001).click();
  assert.equal((await card(9001).locator('.qty > span').innerText()).trim(),'10');
  await card(9001).locator('button[aria-label="Kurangi UI005 Available"]').click();
  assert.equal((await card(9001).locator('.qty > span').innerText()).trim(),'9');
  // Search and category/subcategory views reuse the same safe cards.
  const search=page.getByPlaceholder('Cari makanan, minuman, atau bahan baku...');await search.fill('UI005 Sold Out');
  assert.equal(await page.locator('.customer-product').count(),1);assert.equal(await card(9002).getAttribute('aria-disabled'),'true');
  assert.doesNotMatch(await page.locator('.customer-catalog').innerText(),/\bstok\s*(?:\d|tanpa\s+batas|habis)/i);await search.fill('');
  await page.locator('.filters:not(.subcategory-filters) button').filter({hasText:'Makanan'}).click();
  await page.locator('.subcategory-filters button').filter({hasText:'UI005 Subcategory'}).click();
  assert.equal(await page.locator('.customer-product').count(),5);
  assert.doesNotMatch(await page.locator('.customer-catalog').innerText(),/\bstok\s*(?:\d|tanpa\s+batas|habis)/i);
  for(const method of ['QRIS','COD']){
   const r=await context.request.post(base+'/api/checkout',{data:{method,fulfillmentType:'PICKUP',items:[{productId:9001,quantity:1}]}});
   assert.equal(r.status(),503);assert.match((await r.json()).error,/pre-launch/i);result.api.push({method,checkout:503});
  }
  assert.equal((await context.request.post(base+'/api/logout',{data:{}})).status(),200);
  await inspect('after-logout');
  assert.deepEqual(result.blockedExternalRequests,[]);assert.deepEqual(result.stockOrOrderingMutations,[]);
  result.status='PASS';await context.close();
 }catch(e){result.status='FAIL';result.safeReason=e instanceof assert.AssertionError?'UI005_BUSINESS_OR_VISUAL_ASSERTION_FAILED':/^[A-Z0-9_]+$/.test(e.message)?e.message:'UI005_BROWSER_EXECUTION_INCOMPLETE';result.failureLocation=e.stack?.split('\n').find(l=>l.includes('ui005-stock-visibility-browser.mjs'))?.trim();}
 finally{if(browser)await browser.close();receipt.profiles.push(result);}
}
// Internal role/API contracts are real HTTP requests to the same disposable fixture.
for(const role of ['OWNER','MANAGER','ADMIN','KITCHEN']){
 const api=await request.newContext();
 try{
  await login(api,role);
  const stock=await api.get(base+'/api/stock');assert.equal(stock.status(),200);const data=await stock.json();
  assert.ok(data.products.length>0);assert.ok(data.products.every(p=>Object.hasOwn(p,'stock_quantity')&&Object.hasOwn(p,'reserved_quantity')&&Object.hasOwn(p,'available_quantity')));
  if(role==='ADMIN')assert.ok(data.products.every(p=>['Minuman','Bahan Baku'].includes(p.category_name)));
  if(role==='KITCHEN')assert.ok(data.products.every(p=>p.category_name==='Makanan'));
  if(['OWNER','MANAGER'].includes(role)){const inventory=await api.get(base+'/api/inventory');assert.equal(inventory.status(),200);assert.equal((await inventory.json()).products.find(p=>p.id===9001).stock_quantity,10);}
  await api.post(base+'/api/logout',{data:{}});receipt.internalRoles.push({role,stockCountsRetained:true,existingScopePreserved:true,status:'PASS'});
 }catch{receipt.internalRoles.push({role,status:'FAIL'});}finally{await api.dispose();}
}
receipt.status=receipt.profiles.length===3&&receipt.profiles.every(p=>p.status==='PASS'&&p.views.length===3)&&receipt.internalRoles.every(p=>p.status==='PASS')?'PASS_UI005_TARGETED_BROWSER_AND_HTTP':'FAIL_UI005_TARGETED_BROWSER_AND_HTTP';
fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));if(receipt.status!=='PASS_UI005_TARGETED_BROWSER_AND_HTTP')process.exitCode=1;
