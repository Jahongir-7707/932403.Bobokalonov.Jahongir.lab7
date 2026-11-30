'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function openStore(filename = path.join(__dirname, 'data', 'tickets.db')) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000');

  // Все операции внутри callback выполняются синхронно на одном соединении.
  function transaction(callback) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  // Инициализация один раз, даже если затем пользователь удалит все билеты.
  transaction(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL CHECK(event_id > 0),
      type TEXT NOT NULL CHECK(type IN ('general', 'vip')),
      price REAL NOT NULL CHECK(price >= 0),
      remaining INTEGER NOT NULL
    ) STRICT`);
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      const insert = db.prepare('INSERT INTO tickets (event_id, type, price, remaining) VALUES (?, ?, ?, ?)');
      for (const row of [[7, 'general', 1000, 10], [7, 'vip', 2500, 3], [8, 'general', 800, 20], [9, 'vip', 3500, 5]]) insert.run(...row);
      db.exec('PRAGMA user_version = 1');
    }
  });

  function listTickets(eventId) {
    return eventId === undefined
      ? db.prepare('SELECT * FROM tickets ORDER BY id').all()
      : db.prepare('SELECT * FROM tickets WHERE event_id = ? ORDER BY id').all(eventId);
  }
  function getTicket(id) {
    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
    if (!ticket) throw new HttpError(404, 'Билет не найден');
    return ticket;
  }
  function createTicket({ event_id, type, price, remaining }) {
    if (!Number.isSafeInteger(remaining) || remaining < 0) throw new HttpError(400, 'Некорректный остаток');
    const result = db.prepare('INSERT INTO tickets (event_id, type, price, remaining) VALUES (?, ?, ?, ?)')
      .run(event_id, type, price, remaining);
    return getTicket(result.lastInsertRowid);
  }
  function updateTicket(id, { event_id, type, price, remaining }) {
    if (!Number.isSafeInteger(remaining) || remaining < 0) throw new HttpError(400, 'Некорректный остаток');
    const result = db.prepare('UPDATE tickets SET event_id = ?, type = ?, price = ?, remaining = ? WHERE id = ?')
      .run(event_id, type, price, remaining, id);
    if (result.changes === 0) throw new HttpError(404, 'Билет не найден');
    return getTicket(id);
  }
  function deleteTicket(id) {
    const result = db.prepare('DELETE FROM tickets WHERE id = ?').run(id);
    if (result.changes === 0) throw new HttpError(404, 'Билет не найден');
  }
  function purchaseTicket(id, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new HttpError(400, 'quantity должен быть положительным целым числом');
    return transaction(() => {
      getTicket(id); // 404, если запись отсутствует.
      db.prepare('UPDATE tickets SET remaining = remaining - ? WHERE id = ?').run(quantity, id);
      const ticket = getTicket(id);
      if (ticket.remaining < 0) {
        // Исключение приводит к ROLLBACK в transaction().
        throw new HttpError(400, 'Недостаточно мест. Покупка отменена');
      }
      return ticket; // transaction() выполнит COMMIT.
    });
  }
  return { listTickets, getTicket, createTicket, updateTicket, deleteTicket, purchaseTicket, close: () => db.close() };
}
module.exports = { openStore, HttpError };
