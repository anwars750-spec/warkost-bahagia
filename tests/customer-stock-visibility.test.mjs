import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isProductOrderable,canIncreaseProductQuantity,isCartQuantityAvailable} from '../lib/customer-cart.mjs';

process.env.DATABASE_URL='';
process.env.DATABASE_PATH=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'ui005-catalog-')),'fixture.sqlite');
const {db}=await import('../lib/db.mjs');
const {listCatalog}=await import('../lib/catalog.mjs');
const database=db();
database.exec(`
 INSERT INTO categories(id,name,active) VALUES(9001,'UI005 fixture',1);
 INSERT INTO products(id,category_id,name,description,price,image_url,stock_quantity,unlimited_stock,stock_unit,price_unit_quantity,minimum_order_quantity,order_step_quantity,active)
 VALUES(9001,9001,'Available fixture','Fixture',25000,'/warkost-auth-story.webp',10,0,'PCS',1,1,1,1),
       (9002,9001,'Sold out fixture','Fixture',18000,'/warkost-auth-story.webp',0,0,'PCS',1,1,1,1),
       (9003,9001,'Unlimited fixture','Fixture',18000,'/warkost-auth-story.webp',0,1,'PCS',1,1,1,1),
       (9004,9001,'Below minimum fixture','Fixture',18000,'/warkost-auth-story.webp',200,0,'GRAM',100,500,100,1);
`);

test('public catalog exposes only the existing necessary cart availability, never raw/reserved/internal inventory',async()=>{
 const menu=await listCatalog(false);
 const product=menu.products.find(p=>p.id===9001);
 const expected=['id','category_id','subcategory_id','name','description','price','image_url','badge_type','stock_unit','price_unit_quantity','minimum_order_quantity','order_step_quantity','unlimited_stock','available_quantity','in_stock'];
 assert.deepEqual(Object.keys(product).sort(),expected.sort());
 for(const item of menu.products){
  for(const field of ['stock_quantity','reserved_quantity','minimum_stock','cost_price','prep_station'])assert.equal(Object.hasOwn(item,field),false,field);
 }
 assert.equal(product.available_quantity,10);
 assert.equal(canIncreaseProductQuantity(product,9),true);
 assert.equal(canIncreaseProductQuantity(product,10),false);
 assert.equal(isCartQuantityAvailable(product,11),false);
});

test('boolean sold-out and weighted minimum/unlimited rules still enforce existing customer guards',async()=>{
 const products=(await listCatalog(false)).products;
 const sold=products.find(p=>p.id===9002),unlimited=products.find(p=>p.id===9003),grams=products.find(p=>p.id===9004);
 assert.equal(sold.in_stock,0);assert.equal(isProductOrderable(sold),false);assert.equal(canIncreaseProductQuantity(sold,0),false);
 assert.equal(isCartQuantityAvailable(sold,1),false);
 assert.equal(grams.in_stock,0);assert.equal(isProductOrderable(grams),false);
 assert.equal(unlimited.in_stock,1);assert.equal(canIncreaseProductQuantity(unlimited,1000),true);
});

test('internal inventory projection retains real counts; reading public or internal catalog never alters stock',async()=>{
 const before=database.prepare('SELECT * FROM products ORDER BY id').all();
 const internal=(await listCatalog(true)).products;
 assert.equal(internal.find(p=>p.id===9001).stock_quantity,10);
 assert.equal(internal.find(p=>p.id===9002).stock_quantity,0);
 assert.ok(Object.hasOwn(internal[0],'prep_station'));
 await listCatalog(false);
 assert.deepEqual(database.prepare('SELECT * FROM products ORDER BY id').all(),before);
});
