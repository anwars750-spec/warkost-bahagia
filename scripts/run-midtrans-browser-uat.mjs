// Reproducible loopback-only browser UAT. Keys/DB are generated synthetic fixtures.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { pathToFileURL } from "node:url";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
const root=path.resolve(".uat","midtrans-browser-"+randomUUID());
fs.mkdirSync(root,{recursive:true});
const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
const sock=net.createServer();sock.listen(0,"127.0.0.1");await once(sock,"listening");
const port=sock.address().port;await new Promise(r=>sock.close(r));
const env={...process.env,DATABASE_URL:"",DATABASE_PATH:path.join(root,"fixture.sqlite"),
 BASE_URL:"http://127.0.0.1:"+port,UPLOAD_DIRECTORY:path.join(root,"uploads"),BACKUP_DIRECTORY:path.join(root,"backups"),
 DEPLOYMENT_ENV:"isolated-uat",PAYMENT_PROVIDER_MODE:"midtrans-sandbox",MIDTRANS_TRANSPORT_ENABLED:"true",MIDTRANS_PRODUCTION_ENABLED:"false",
 MIDTRANS_SANDBOX_SERVER_KEY:"fixture-api-"+randomUUID(),MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY:"fixture-signature-"+randomUUID(),
 MIDTRANS_SANDBOX_MERCHANT_ID:"WARKOST_FIXTURE_MERCHANT",MIDTRANS_SANDBOX_SIGNATURE_MODE:"signature-secret",
 MIDTRANS_PRODUCTION_SERVER_KEY:"",MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY:"",MIDTRANS_PRODUCTION_MERCHANT_ID:"",
 SESSION_SECRET:randomUUID()+randomUUID(),OTP_SECRET:randomUUID()+randomUUID(),PAYMENT_WEBHOOK_SECRET:randomUUID()+randomUUID(),
 EMAIL_TRANSPORT:"development",WEB_PUSH_VAPID_PUBLIC_KEY:"",WEB_PUSH_VAPID_PRIVATE_KEY:"",WEB_PUSH_CONTACT:"",
 GEOLOCATION_EXTERNAL_ENABLED:"false",GEOLOCATION_TRUST_PROXY:"false",GEOAPIFY_API_KEY:"",
 SEED_DEMO_PASSWORD:"IsolatedBrowserFixture#2026",NEXT_TELEMETRY_DISABLED:"1",WARKOST_BUILD_SHA:sha,
 WARKOST_MIDTRANS_FIXTURE_SETTLEMENT_FILE:path.join(root,"settlement-control.txt")};
fs.writeFileSync(env.WARKOST_MIDTRANS_FIXTURE_SETTLEMENT_FILE,"");
const seed=spawnSync(process.execPath,["scripts/seed.mjs"],{env:{...env,NODE_ENV:"test"},encoding:"utf8",windowsHide:true});
if(seed.status!==0)throw Error("Fixture seed failed");
const hook=pathToFileURL(path.resolve("tests/helpers/midtrans-browser-fetch.mjs")).href;
const log=fs.openSync(path.join(root,"server-private.log"),"w");
const web=spawn(process.execPath,["--import",hook,"node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],
 {env:{...env,NODE_ENV:"production"},stdio:["ignore",log,log],windowsHide:true});fs.closeSync(log);
try {
 let ready=false;
 for(let i=0;i<100;i++){
  if(web.exitCode!==null)throw Error("Fixture server stopped");
  if(await fetch(env.BASE_URL+"/api/health/live").then(r=>r.ok).catch(()=>false)){ready=true;break}
  await new Promise(r=>setTimeout(r,300));
 }
 if(!ready)throw Error("Fixture readiness timeout");
 const out=fs.openSync(path.join(root,"browser.log"),"w");
 const tests=spawn(process.execPath,["node_modules/@playwright/test/cli.js","test","-c","playwright.midtrans.config.mjs","--workers=1","--retries=0","--output="+path.join(root,"artifacts")],
  {env,stdio:["ignore",out,out],windowsHide:true});fs.closeSync(out);
 const [code]=await once(tests,"exit");
 process.exitCode=code??1;
 const receipt={sourceSHA:sha,endedUTC:new Date().toISOString(),exitCode:code,origin:env.BASE_URL,
  realProviderCalls:false,database:"fresh SQLite fixture",productionEnabled:false,geolocationExternal:false};
 fs.writeFileSync(path.join(root,"receipt.json"),JSON.stringify(receipt,null,2));
 console.log(fs.readFileSync(path.join(root,"browser.log"),"utf8").slice(-5000));
 console.log(JSON.stringify({receipt:path.join(root,"receipt.json"),...receipt}));
}finally{if(web.exitCode===null){const done=once(web,"exit");web.kill();await done;}}

