'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../db');
const { createApp } = require('../server');

test('HTTP routes, CRUD, filters and transactional rollback', async t => {
  const store = openStore(':memory:');
  const server = createApp(store).listen(0, '127.0.0.1');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.close(); });
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (url, method = 'GET', data) => fetch(base + url, {method, ...(data === undefined ? {} : {headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
  let r = await call('/'); assert.equal(r.status, 200); assert.match(await r.text(), /EventDesk/);
  r = await call('/api/tickets?event_id=7'); assert.equal(r.status,200); assert.equal((await r.json()).length,2);
  r = await call('/api/tickets?event_id=abc'); assert.equal(r.status,400);
  r = await call('/api/tickets','POST',{event_id:12,type:'vip',price:500,remaining:3}); assert.equal(r.status,201); const {id} = await r.json();
  r = await call(`/api/tickets/${id}`,'PUT',{event_id:12,type:'general',price:450,remaining:3}); assert.equal(r.status,200); assert.equal((await r.json()).price,450);
  r = await call(`/api/tickets/${id}/purchase`,'POST',{quantity:2}); assert.equal(r.status,200); assert.equal((await r.json()).remaining,1);
  r = await call(`/api/tickets/${id}/purchase`,'POST',{quantity:2}); assert.equal(r.status,400);
  r = await call(`/api/tickets/${id}`); assert.equal((await r.json()).remaining,1);
  r = await call(`/api/tickets/${id}`,'DELETE'); assert.equal(r.status,204);
  r = await call(`/api/tickets/${id}`); assert.equal(r.status,404);
  r = await call('/api/tickets','POST',{event_id:1,type:'vip',price:2,remaining:-1}); assert.equal(r.status,400);
});
