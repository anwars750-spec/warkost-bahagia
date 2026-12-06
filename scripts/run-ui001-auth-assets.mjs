import {completeHotfixAudit} from './ui-hotfix-audit-contract.mjs';
// Targeted UI-001 only. Synthetic loopback SQLite; never uses operational DB/mail.
import fs from 'node:fs';import path from 'node:path';import net from 'node:net';import {randomUUID} from 'node:crypto';import {spawn,spawnSync,execFileSync} from 'node:child_process';import {once} from 'node:events';import {DatabaseSync} from 'node:sqlite';
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),root=path.resolve('.uat/ui001/fixture-'+randomUUID());fs.mkdirSync(root,{recursive:true});
const socket=net.createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
const env={...process.env,DATABASE_URL:'',DATABASE_PATH:path.join(root,'fixture.sqlite'),UPLOAD_DIRECTORY:path.join(root,'uploads'),BACKUP_DIRECTORY:path.join(root,'backups'),BASE_URL:'http://127.0.0.1:'+port,DEPLOYMENT_ENV:'demo',WARKOST_RELEASE_MODE:'prelaunch',CUSTOMER_ORDERING_ENABLED:'false',PAYMENT_PROVIDER_MODE:'simulation',MIDTRANS_TRANSPORT_ENABLED:'false',MIDTRANS_PRODUCTION_ENABLED:'false',MIDTRANS_SANDBOX_SERVER_KEY:'',MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY:'',MIDTRANS_PRODUCTION_SERVER_KEY:'',MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY:'',GEOLOCATION_EXTERNAL_ENABLED:'false',GEOLOCATION_TRUST_PROXY:'false',GEOAPIFY_API_KEY:'',SESSION_SECRET:randomUUID()+randomUUID(),OTP_SECRET:randomUUID()+randomUUID(),PAYMENT_WEBHOOK_SECRET:randomUUID()+randomUUID(),EMAIL_TRANSPORT:'development',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:'',SMTP_FROM:'',WEB_PUSH_VAPID_PUBLIC_KEY:'',WEB_PUSH_VAPID_PRIVATE_KEY:'',QRIS_AUTO_CONFIRM_WORKER_DISABLED:'true',SEED_DEMO_PASSWORD:'UI001SyntheticOnly#2026',NEXT_TELEMETRY_DISABLED:'1',WARKOST_BUILD_SHA:sha};
const seed=spawnSync(process.execPath,['scripts/seed.mjs'],{env:{...env,NODE_ENV:'test'},encoding:'utf8',windowsHide:true});if(seed.status!==0)throw Error('UI001_LOCAL_FIXTURE_SEED_FAILED');
const includeStockVisibility=process.env.UI005_STOCK_VISIBILITY_TEST==='1';
if(includeStockVisibility){
 const fixture=new DatabaseSync(env.DATABASE_PATH);
 try{
  const category=fixture.prepare("SELECT id FROM categories WHERE name='Makanan'").get();if(!category)throw Error('UI005_FOOD_FIXTURE_CATEGORY_REQUIRED');
  fixture.prepare('INSERT INTO product_subcategories(id,category_id,name,sort_order,active) VALUES(9001,?,?,0,1)').run(category.id,'UI005 Subcategory');
  const insert=fixture.prepare('INSERT INTO products(id,category_id,subcategory_id,name,description,price,image_url,prep_station,stock_quantity,unlimited_stock,stock_unit,price_unit_quantity,minimum_order_quantity,order_step_quantity,active) VALUES(?,?,9001,?,?,25000,?,\'KITCHEN\',?,?,?,?,?,?,1)');
  for(const [id,name,stock,unlimited,unit,priceUnit,minimum,step] of [[9001,'Available',10,0,'PCS',1,1,1],[9002,'Sold Out',0,0,'PCS',1,1,1],[9003,'Unlimited',0,1,'PCS',1,1,1],[9004,'Below Minimum',200,0,'GRAM',100,500,100],[9005,'Grams',1500,0,'GRAM',100,500,100]])insert.run(id,category.id,'UI005 '+name,'Isolated stock visibility fixture','/warkost-auth-story.webp',stock,unlimited,unit,priceUnit,minimum,step);
  fixture.prepare("UPDATE users SET email_verified_at=CURRENT_TIMESTAMP WHERE role='CUSTOMER'").run();
 }finally{fixture.close();}
}
function counts(){const db=new DatabaseSync(env.DATABASE_PATH,{readOnly:true});try{return Object.fromEntries(['users','orders','payments','stock_movements','print_jobs','loyalty_transactions'].map(t=>[t,db.prepare('SELECT COUNT(*) n FROM '+t).get().n]));}finally{db.close();}}
function stockState(){const db=new DatabaseSync(env.DATABASE_PATH,{readOnly:true});try{return JSON.stringify(Object.fromEntries(['products','stock_reservations','stock_movements'].map(t=>[t,db.prepare('SELECT * FROM '+t+' ORDER BY id').all()])));}finally{db.close();}}
const stockBefore=includeStockVisibility?stockState():null;
const before=counts(),log=fs.openSync(path.join(root,'server-private.log'),'wx'),server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env:{...env,NODE_ENV:'production'},stdio:['ignore',log,log],windowsHide:true});fs.closeSync(log);
let result;
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('UI001_LOCAL_SERVER_EXITED');try{if((await fetch(env.BASE_URL+'/api/health/live')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,300));}if(!ready)throw Error('UI001_LOCAL_READY_TIMEOUT');
 const browser=spawnSync(process.execPath,['scripts/ui001-auth-assets-browser.mjs'],{env:{...env,UI001_BASE_URL:env.BASE_URL,UI001_PHASE:'after-local-candidate',UI001_OUTPUT_DIRECTORY:path.join(root,'browser'),UI001_RELEASE_SHA:sha},encoding:'utf8',windowsHide:true,timeout:240000});
 const auditFile=path.join(root,'browser/receipt.json'),audit=fs.existsSync(auditFile)?JSON.parse(fs.readFileSync(auditFile)):null;
 // Stability validation is not a retry: the first pass must succeed, and any
 // failure in either pass fails the candidate. Both receipts are retained.
 const requireStability=process.env.UI001_STABILITY_PASSES==='2';let stability=null;
 if(requireStability&&browser.status===0&&audit&&completeHotfixAudit(audit,sha)){
  const check=spawnSync(process.execPath,['scripts/ui001-auth-assets-browser.mjs'],{env:{...env,UI001_BASE_URL:env.BASE_URL,UI001_PHASE:'after-local-stability',UI001_OUTPUT_DIRECTORY:path.join(root,'browser-stability'),UI001_RELEASE_SHA:sha},encoding:'utf8',windowsHide:true,timeout:240000});
  const file=path.join(root,'browser-stability/receipt.json'),data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
  stability={exitCode:check.status,status:check.status===0&&data&&completeHotfixAudit(data,sha)?'PASS':'FAIL',receipt:path.relative(process.cwd(),file)};
 }
 let stockAudit=null,stockExit=null;
 if(includeStockVisibility){
  const stockBrowser=spawnSync(process.execPath,['scripts/ui005-stock-visibility-browser.mjs'],{env:{...env,UI005_BASE_URL:env.BASE_URL,UI005_OUTPUT_DIRECTORY:path.join(root,'stock-browser'),UI005_RELEASE_SHA:sha,UI005_FIXTURE_PASSWORD:env.SEED_DEMO_PASSWORD},encoding:'utf8',windowsHide:true,timeout:300000});
  stockExit=stockBrowser.status;const file=path.join(root,'stock-browser/receipt.json');stockAudit=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
 }
 const after=counts(),unchanged=JSON.stringify(before)===JSON.stringify(after);const locked=await fetch(env.BASE_URL+'/api/checkout',{method:'POST',headers:{'content-type':'application/json'},body:'{"method":"QRIS","items":[]}'});
 result={recordedUTC:new Date().toISOString(),candidateSHA:sha,scope:'UI001_TARGETED_ISOLATED_AUTH_PUBLIC_ASSETS',status:browser.status===0&&audit?.status==='PASS_ZERO_BROKEN_PUBLIC_VISUAL_ASSETS'&&completeHotfixAudit(audit,sha)&&unchanged&&locked.status===503?'PASS':'FAIL',fixtureOnly:true,publicDeploymentVerified:false,browserExitCode:browser.status,browserReceipt:path.relative(process.cwd(),auditFile),publicBrokenImageCount:audit?.publicBrokenImageCount,includedGates:['UI-001','UI-002','UI-003','UI-004'],profiles:audit?.profiles.map(p=>({name:p.name,status:p.status,reason:p.reason,runtimeSHA:p.runtimeSHA,faviconProbe:p.faviconProbe,views:p.views.map(v=>({mode:v.mode,broken:v.broken.length,overflow:v.horizontalOverflow})),iconHeadLinks:p.iconHeadLinks,iconHTTP:p.iconHTTP,iconDecode:p.iconDecode,pwaIcons:p.pwaIcons,cachePolicy:p.cachePolicy,emailPlaceholder:p.emailPlaceholder})),databaseCountsUnchanged:unchanged,checkoutHTTP:locked.status,providerRequests:0,emailSent:0};
 if(includeStockVisibility){
  result.includedGates.push('UI-005');result.scope='UI001_UI005_TARGETED_ISOLATED_PUBLIC_AND_CUSTOMER_STOCK';
  result.stockVisibility={status:stockAudit?.status||'NOT_COMPLETED',browserExitCode:stockExit,profiles:stockAudit?.profiles,internalRoles:stockAudit?.internalRoles,allStockRowsUnchanged:stockBefore===stockState(),receipt:path.relative(process.cwd(),path.join(root,'stock-browser/receipt.json')),publicAvailableQuantity:'RETAINED_REQUIRED_EXISTING_CART_CAP_NO_RAW_OR_RESERVED_TOTALS'};
  if(stockExit!==0||stockAudit?.status!=='PASS_UI005_TARGETED_BROWSER_AND_HTTP'||stockBefore!==stockState())result.status='FAIL';
 }
 if(requireStability){result.stability={requiredPasses:2,firstPass:browser.status===0&&audit&&completeHotfixAudit(audit,sha)?'PASS':'FAIL',secondPass:stability||{status:'NOT_RUN_FIRST_PASS_FAILED'}};if(!stability||stability.status!=='PASS')result.status='FAIL';}
 if(result.status!=='PASS')process.exitCode=1;
}finally{
 if(server.exitCode===null){const ended=once(server,'exit');server.kill();await ended;}
 if(result){result.isolatedServerStopped=true;fs.writeFileSync(path.join(root,'receipt.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({...result,receipt:path.relative(process.cwd(),path.join(root,'receipt.json'))}));}
}
