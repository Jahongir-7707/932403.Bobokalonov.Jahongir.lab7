'use strict';
const express = require('express');
const path = require('node:path');
const { openStore, HttpError } = require('./db');

function positiveId(value, name) {
  // Не принимаем пустые строки, дроби, массивы и лишние символы.
  if (typeof value === 'string' && /^[0-9]+$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value <= 0) throw new HttpError(400, `${name} должен быть положительным целым числом`);
  return value;
}
function ticketData(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Ожидается JSON-объект');
  const { event_id, type, price, remaining } = body;
  if (!Number.isSafeInteger(event_id) || event_id <= 0) throw new HttpError(400, 'event_id должен быть положительным целым числом');
  if (!['general', 'vip'].includes(type)) throw new HttpError(400, 'type должен быть general или vip');
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) throw new HttpError(400, 'price должен быть неотрицательным числом');
  if (!Number.isSafeInteger(remaining) || remaining < 0) throw new HttpError(400, 'remaining должен быть неотрицательным целым числом');
  return { event_id, type, price, remaining };
}
function createApp(store) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/tickets', (req, res) => {
    const eventId = req.query.event_id === undefined ? undefined : positiveId(req.query.event_id, 'event_id');
    res.json(store.listTickets(eventId));
  });
  app.get('/api/tickets/:id', (req, res) => {
    res.json(store.getTicket(positiveId(req.params.id, 'id')));
  });
  app.post('/api/tickets', (req, res) => {
    res.status(201).json(store.createTicket(ticketData(req.body)));
  });
  app.put('/api/tickets/:id', (req, res) => {
    res.json(store.updateTicket(positiveId(req.params.id, 'id'), ticketData(req.body)));
  });
  app.delete('/api/tickets/:id', (req, res) => {
    store.deleteTicket(positiveId(req.params.id, 'id'));
    res.status(204).end();
  });
  app.post('/api/tickets/:id/purchase', (req, res) => {
    const id = positiveId(req.params.id, 'id');
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Ожидается JSON-объект');
    const quantity = body.quantity === undefined ? 1 : body.quantity;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new HttpError(400, 'quantity должен быть положительным целым числом');
    res.json(store.purchaseTicket(id, quantity));
  });
  app.use((req, res) => res.status(404).json({ error: 'Маршрут не найден' }));
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
    console.error(err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });
  return app;
}
if (require.main === module) {
  const store = openStore();
  const port = Number(process.env.PORT || 3000);
  createApp(store).listen(port, () => console.log(`Сервер запущен: http://localhost:${port}`));
}
module.exports = { createApp };
