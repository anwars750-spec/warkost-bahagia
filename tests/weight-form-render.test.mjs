
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {quantityOnUnitChange} from '../lib/weight-entry.mjs';
const source=readFileSync(new URL('../app/ManagerProductsHierarchy.js',import.meta.url),'utf8');
function componentState() {
  return source.slice(source.indexOf('  const existingUnit ='),source.indexOf('  return (\n    <form'));
}
function harness(product) {
  const states=[];let pos=0;
  const useState = (initial) => {
    const i=pos++;
    if (!(i in states)) states[i]=typeof initial==='function'?initial():initial;
    return [states[i],(value)=>{states[i]=typeof value==='function'?value(states[i]):value;}];
  };
  const context=vm.createContext({ product, category:{name:'Bahan Baku'},isRaw:(x)=>x?.name==='Bahan Baku',useState,quantityOnUnitChange });
  return () => {
    pos=0;
    return vm.runInContext('(function(){'+componentState()+';return {effectiveUnit,quantities,changeUnit,entryError}})()',context);
  };
}
test('new raw-material form successfully rerenders after switching to KG',()=>{
  const render=harness(null);
  const before=render();assert.equal(before.effectiveUnit,'GRAM');
  before.changeUnit('KG');
  const after=render();
  assert.equal(after.effectiveUnit,'KG');
  assert.equal(after.quantities.minimumOrderQuantity,'1');
  assert.equal(after.quantities.priceUnitQuantity,'1');
  assert.equal(after.quantities.orderStepQuantity,'1');
  assert.equal(after.quantities.lowStockThreshold,'0,005');
  assert.equal(after.entryError,'');
});
test('existing product sold per kg renders and preserves its minimum and step',()=>{
  const after=harness({stock_unit:'GRAM',price_unit_quantity:1000,minimum_order_quantity:1250,order_step_quantity:250,low_stock_threshold:400})();
  assert.equal(after.effectiveUnit,'KG');
  assert.equal(after.quantities.minimumOrderQuantity,'1,25');
  assert.equal(after.quantities.orderStepQuantity,'0,25');
});
