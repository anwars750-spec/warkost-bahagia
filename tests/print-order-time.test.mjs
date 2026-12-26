import test from "node:test";
import assert from "node:assert/strict";
import {formatPrintOrderTime} from "../lib/print-order-time.mjs";
import {renderEscPos} from "../lib/print-escpos.mjs";
test("receipt time is the persisted order UTC timestamp converted to Jakarta, including rollover",()=>{
  assert.equal(formatPrintOrderTime("2026-12-25 17:15:00"),"26/12/2026 00:15 WIB");
  assert.equal(formatPrintOrderTime("2026-12-25T17:15:00Z"),"26/12/2026 00:15 WIB");
  assert.equal(formatPrintOrderTime("invalid"),null);
  const ticket={station:"KITCHEN",serviceType:"PICKUP",orderId:1,createdAt:"2026-12-25 17:15:00",items:[{name:"Nasi",quantity:1}]};
  const bytes=renderEscPos(ticket,"KITCHEN",{cutMode:"PARTIAL"});
  assert.match(bytes.toString("ascii"),/26\/12\/2026 00:15 WIB/);
  assert.deepEqual([...bytes.subarray(-3)],[29,86,1]);
});
