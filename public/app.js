'use strict';
const $ = (selector) => document.querySelector(selector);
const form = $('#ticket-form');
const tbody = $('#tickets');
let editingId = null;
let filter = '';
let tickets = [];

async function request(url, options = {}) {
  const response = await fetch(url, options);
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${data.error || 'Ошибка запроса'}`);
  return data;
}
function json(method, body) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
function message(text, error = false) {
  $('#message').textContent = text;
  $('#message').classList.toggle('error', error);
}
function cell(row, value) {
  const td = document.createElement('td');
  td.textContent = value;
  row.append(td);
  return td;
}
function button(label, action, className = '') {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; b.className = className;
  b.addEventListener('click', action);
  return b;
}
function render() {
  tbody.replaceChildren();
  for (const ticket of tickets) {
    const row = document.createElement('tr');
    cell(row, ticket.id); cell(row, ticket.event_id); cell(row, ticket.type);
    cell(row, ticket.price.toLocaleString('ru-RU', { maximumFractionDigits: 2 }));
    cell(row, ticket.remaining);
    const actions = cell(row, ''); actions.className = 'actions';
    const quantity = document.createElement('input');
    quantity.type = 'number'; quantity.min = '1'; quantity.step = '1'; quantity.value = '1';
    quantity.setAttribute('aria-label', `Количество для покупки билета ${ticket.id}`);
    const buy = button('Купить', async () => {
      if (!quantity.reportValidity()) return;
      buy.disabled = true;
      try {
        const updated = await request(`/api/tickets/${ticket.id}/purchase`, json('POST', { quantity: Number(quantity.value) }));
        await loadTickets(); message(`Покупка выполнена. Осталось мест: ${updated.remaining}`);
      } catch (err) { message(err.message, true); }
      finally { buy.disabled = false; }
    });
    actions.append(quantity, buy, button('Изменить', () => edit(ticket), 'secondary'), button('Удалить', async () => {
      if (!confirm(`Удалить билет #${ticket.id}?`)) return;
      try {
        await request(`/api/tickets/${ticket.id}`, { method: 'DELETE' });
        if (editingId === ticket.id) resetEditor();
        await loadTickets(); message('Билет удалён');
      } catch (err) { message(err.message, true); }
    }, 'danger'));
    tbody.append(row);
  }
  $('#count').textContent = `Записей: ${tickets.length}`;
}
async function loadTickets() {
  tickets = await request('/api/tickets' + (filter ? `?event_id=${encodeURIComponent(filter)}` : ''));
  render();
}
function edit(ticket) {
  editingId = ticket.id;
  for (const key of ['event_id', 'type', 'price', 'remaining']) form.elements[key].value = ticket[key];
  $('#form-title').textContent = `Редактировать билет #${ticket.id}`;
  $('#save-button').textContent = 'Сохранить'; $('#cancel-edit').hidden = false;
  form.elements.event_id.focus();
}
function resetEditor() {
  editingId = null; form.reset(); $('#form-title').textContent = 'Добавить билет';
  $('#save-button').textContent = 'Добавить'; $('#cancel-edit').hidden = true;
}
$('#cancel-edit').addEventListener('click', resetEditor);
$('#filter-form').addEventListener('submit', async (event) => {
  event.preventDefault(); filter = $('#filter-id').value;
  try { await loadTickets(); message('Фильтр применён'); } catch (err) { message(err.message, true); }
});
$('#reset-filter').addEventListener('click', async () => {
  $('#filter-id').value = ''; filter = '';
  try { await loadTickets(); message('Фильтр сброшен'); } catch (err) { message(err.message, true); }
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = { event_id: Number(form.elements.event_id.value), type: form.elements.type.value,
    price: Number(form.elements.price.value), remaining: Number(form.elements.remaining.value) };
  const isEdit = editingId !== null;
  $('#save-button').disabled = true;
  try {
    await request(isEdit ? `/api/tickets/${editingId}` : '/api/tickets', json(isEdit ? 'PUT' : 'POST', data));
    resetEditor(); await loadTickets(); message(isEdit ? 'Билет обновлён' : 'Билет добавлен');
  } catch (err) { message(err.message, true); }
  finally { $('#save-button').disabled = false; }
});
loadTickets().catch(err => message(err.message, true));
