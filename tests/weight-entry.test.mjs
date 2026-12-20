import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStockEntry, stockEntryText } from '../lib/weight-entry.mjs';
test('kg and grams use the same ledger quantity', () => {
  for (const [v,n] of [['1',1000],['0,25',250],['1.250',1250],['0,001',1],['0',0]]) assert.equal(parseStockEntry(v,'KG'),n);
  assert.equal(parseStockEntry('250','GRAM'),250);
  assert.equal(parseStockEntry('5','PCS'),5);
});
test('all existing integer grams round trip without rounding', () => {
  for (const n of [0,1,250,1000,1250,9007199254740991]) assert.equal(parseStockEntry(stockEntryText(n,'KG'),'KG'),n);
});
test('adjustments accept plus/minus and preserve the physical amount', () => {
  const options={signed:true,min:Number.MIN_SAFE_INTEGER};
  assert.equal(parseStockEntry('+0,5','KG',options),500);
  assert.equal(parseStockEntry('-0,125','KG',options),-125);
  assert.equal(parseStockEntry(stockEntryText(-125,'KG'),'KG',options),-125);
  assert.equal(parseStockEntry('-125','GRAM',options),-125);
});
test('rejects subgram precision, scientific notation, overflow and invalid product quantities', () => {
  for (const [v,u] of [['0,0001','KG'],['1e3','KG'],['1,000.001','KG'],['9007199254741','KG'],['1,5','GRAM'],['1.5','PCS'],['','KG'],['-1','KG']]) assert.throws(()=>parseStockEntry(v,u),RangeError);
  assert.throws(()=>parseStockEntry('0','KG',{min:1}),RangeError);
});
import { productMinimumGrams, assertKgPurchaseMinimum, quantityOnUnitChange } from '../lib/weight-entry.mjs';
test('KG selection establishes a 1kg minimum, without rounding existing settings upward unnecessarily', () => {
 assert.equal(quantityOnUnitChange('minimumOrderQuantity','1','GRAM','KG',true),'1');
 assert.equal(quantityOnUnitChange('minimumOrderQuantity','1250','GRAM','KG'),'1,25');
 assert.equal(quantityOnUnitChange('priceUnitQuantity','100','GRAM','KG'),'0,1');
 assert.equal(quantityOnUnitChange('priceUnitQuantity','1','GRAM','KG',true),'1');
 assert.equal(quantityOnUnitChange('orderStepQuantity','1','GRAM','KG',true),'1');
 assert.equal(quantityOnUnitChange('lowStockThreshold','5','GRAM','KG',true),'0,005');
});
test('catalog rejects sub-kg minimum in KG mode, but gram orders and fractional stock inputs still work', () => {
 for(const n of ['0,001','0,25','0,999']) assert.throws(()=>productMinimumGrams(n,'KG'),/1 kg/);
 assert.equal(productMinimumGrams('1','KG'),1000);
 assert.equal(productMinimumGrams('1,25','KG'),1250);
 assert.equal(productMinimumGrams('250','GRAM'),250);
 assert.equal(parseStockEntry('0,25','KG'),250);
 assert.throws(()=>assertKgPurchaseMinimum('PCS',1000),/1 kg/);
 assert.throws(()=>assertKgPurchaseMinimum('GRAM',999),/1 kg/);
});
