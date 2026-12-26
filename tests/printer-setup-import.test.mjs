import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePrinterSetup } from "../lib/printer-setup-import.mjs";
import { renderEscPos } from "../lib/print-escpos.mjs";

const device = host => ({host,port:9100,timeoutMs:5000,profile:{
  adapter:"ESC_POS_NETWORK",paperWidth:80,font:"A",columns:48,
  characterSet:"ASCII",codePage:null,cutMode:"PARTIAL",cutCommand:"GS_V",feedLines:4,copies:1
}});
const fixture = () => ({version:1,agentPollSeconds:5,admin:device("192.168.1.50"),kitchen:device("192.168.1.51")});
test("private setup imports two separate LAN stations without enabling print",()=>{
  const p=parsePrinterSetup(JSON.stringify(fixture()));
  assert.equal(p.admin.station,"ADMIN");
  assert.equal(p.kitchen.station,"KITCHEN");
  for (const station of [p.admin,p.kitchen]) {
    assert.equal(station.enabled,false);assert.equal(station.autoPrint,false);
    assert.equal(station.port,9100);assert.equal(station.profile.cutMode,"PARTIAL");
    assert.equal(station.profile.columns,48);assert.equal(station.profile.copies,1);
  }
});
test("setup rejects public IP, duplicate endpoint, token, invalid profile and activation flag",()=>{
  for (const edit of [
    x=>x.admin.host="8.8.8.8",x=>x.admin.host=x.kitchen.host,
    x=>x.admin.token="secret",x=>x.admin.enabled=true,
    x=>x.kitchen.port=0,x=>x.kitchen.profile.copies=6,x=>x.admin.host="192.168.1.999"
  ]) {const x=fixture();edit(x);assert.throws(()=>parsePrinterSetup(JSON.stringify(x)));}
});
test("partial cutter has one partial GS V command for each station",()=>{
  const p=parsePrinterSetup(JSON.stringify(fixture()));
  for (const [station, profile] of [["ADMIN",p.admin.profile],["KITCHEN",p.kitchen.profile]]) {
    const bytes=renderEscPos({orderId:1,station,serviceType:"PICKUP",pickupMethod:"OJOL",createdAt:"2026-12-26 05:00:00",items:[{name:"Nasi",quantity:1,price:10000,prepStation:"KITCHEN"}],subtotal:10000,deliveryFee:0,total:10000},station,profile);
    assert.deepEqual([...bytes.subarray(-3)],[29,86,1]);
    assert.equal(bytes.indexOf(Buffer.from([29,86,1])),bytes.length-3);
  }
});
