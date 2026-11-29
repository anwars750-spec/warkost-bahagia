import test from "node:test";
import assert from "node:assert/strict";
import { recoverCheckoutIntent, clearCheckoutIntent } from "../lib/checkout-intent.mjs";
const storage = () => {
  const values = new Map();
  return { values, getItem: k => values.get(k) || null, setItem: (k,v) => values.set(k,v), removeItem:k=>values.delete(k) };
};
test("lost-response reload recovers same intent, Customer/payload boundaries differ, confirmed response clears only matching key", async () => {
  const s=storage();
  const payload=JSON.stringify({addressId:1,items:[{productId:1,quantity:1,note:"PRIVATE NOTE"}]});
  const a=await recoverCheckoutIntent(s,1,payload);
  const b=await recoverCheckoutIntent(s,1,payload);
  assert.equal(a.key,b.key);
  assert.notEqual((await recoverCheckoutIntent(s,2,payload)).key,a.key);
  const changed=await recoverCheckoutIntent(s,1,payload+" ");
  assert.notEqual(changed.key,a.key);
  clearCheckoutIntent(s,1,a.key);
  assert.equal((await recoverCheckoutIntent(s,1,payload+" ")).key,changed.key);
  assert.ok(!JSON.stringify([...s.values]).includes("PRIVATE NOTE"));
  clearCheckoutIntent(s,1,changed.key);
  assert.notEqual((await recoverCheckoutIntent(s,1,payload+" ")).key,changed.key);
});
test("blocked or unwritable recovery storage stops checkout before any charge intent can be returned", async () => {
  await assert.rejects(recoverCheckoutIntent({getItem(){throw Error("private storage error");}},1,"payload"),/Penyimpanan checkout/);
  await assert.rejects(recoverCheckoutIntent({getItem(){return null;},setItem(){}},1,"payload"),/Penyimpanan checkout/);
});
