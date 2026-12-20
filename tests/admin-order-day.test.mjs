import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { adminOrderDayScope, jakartaOrderBounds, scopedAdminOrderRoute } from '../lib/admin-order-day.mjs';
test('WIB rolls over at UTC 17:00, not UTC midnight',()=>{
 assert.deepEqual(jakartaOrderBounds(new Date('2026-12-20T16:59:59Z')),['2026-12-19 17:00:00','2026-12-20 17:00:00']);
 assert.deepEqual(jakartaOrderBounds(new Date('2026-12-20T17:00:00Z')),['2026-12-20 17:00:00','2026-12-21 17:00:00']);
});
test('active prior-day survives, previous terminal moves to history, just-closed appears today',()=>{
 const d=new DatabaseSync(':memory:');
 d.exec("CREATE TABLE orders(id,status,created_at); CREATE TABLE deliveries(order_id,delivered_at); CREATE TABLE order_events(order_id,next_status,created_at); INSERT INTO orders VALUES (1,'PREPARING','2026-12-19 00:00:00'),(2,'DELIVERED','2026-12-19 00:00:00'),(3,'DELIVERED','2026-12-19 00:00:00'),(4,'CANCELLED','2026-12-20 05:00:00'),(5,'CANCELLED','2026-12-20 05:00:00'),(6,'ASSIGNED','2026-12-20 05:00:00'); INSERT INTO order_events VALUES(2,'DELIVERED','2026-12-20 16:59:59'),(3,'DELIVERED','2026-12-20 17:00:00'),(4,'CANCELLED','2026-12-20 17:00:01');");
 const run=(scope,when,limit=100)=>{const x=adminOrderDayScope(scope,new Date(when));return d.prepare('select o.id from orders o left join deliveries d on d.order_id=o.id where 1=1'+x.sql+' order by o.id limit '+limit).all(...x.params).map(y=>y.id);};
 assert.deepEqual(run('operations','2026-12-20T16:59:59Z'),[1,2,5,6]);
 assert.deepEqual(run('operations','2026-12-20T17:00:05Z'),[1,3,4,6]);
 assert.deepEqual(run('history','2026-12-20T17:00:05Z'),[2,5]);
 assert.deepEqual(run(null,'2026-12-20T17:00:05Z'),[1,2,3,4,5,6]);
 assert.equal(scopedAdminOrderRoute('history',8),'orders?scope=history&before=8');
});
