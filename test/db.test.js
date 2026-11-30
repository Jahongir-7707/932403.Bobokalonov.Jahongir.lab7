'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../db');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
function setup(t) { const store = openStore(':memory:'); t.after(() => store.close()); return store; }
test('read and filter', t => {
  const s = setup(t); assert.equal(s.listTickets().length, 4);
  assert.equal(s.listTickets(7).length, 2); assert.deepEqual(s.listTickets(999), []);
});
test('create, update, delete', t => {
  const s = setup(t); const a = s.createTicket({event_id: 11, type:'vip', price:500, remaining:4});
  assert.equal(s.getTicket(a.id).remaining, 4);
  assert.equal(s.updateTicket(a.id, {event_id:11,type:'general',price:300,remaining:5}).price, 300);
  s.deleteTicket(a.id); assert.throws(() => s.getTicket(a.id), {status:404});
});
test('purchase commits, oversell rolls back, zero is allowed', t => {
  const s = setup(t); const id = s.listTickets(7)[0].id;
  assert.equal(s.purchaseTicket(id, 2).remaining, 8);
  assert.throws(() => s.purchaseTicket(id, 9), {status:400});
  assert.equal(s.getTicket(id).remaining, 8);
  assert.equal(s.purchaseTicket(id, 8).remaining, 0);
  assert.throws(() => s.purchaseTicket(id, 1), {status:400});
  assert.equal(s.getTicket(id).remaining, 0);
});
test('invalid quantities and nonexistent records', t => {
  const s = setup(t); assert.throws(() => s.purchaseTicket(1, -1), {status:400});
  assert.throws(() => s.purchaseTicket(999, 1), {status:404});
  assert.throws(() => s.deleteTicket(999), {status:404});
});
test('database persists after reopen, seed is not repeated', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab7-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'tickets.db');
  let s = openStore(file); s.purchaseTicket(1, 2); s.close();
  s = openStore(file); assert.equal(s.getTicket(1).remaining, 8); assert.equal(s.listTickets().length, 4);
  for (const ticket of s.listTickets()) s.deleteTicket(ticket.id); s.close();
  s = openStore(file); assert.equal(s.listTickets().length, 0); s.close();
});
