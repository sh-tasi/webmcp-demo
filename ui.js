// 給人用的畫面：訂位、我的訂位、菜單結果、工具呼叫紀錄、確認視窗。
// WebMCP 工具執行時也會呼叫這裡的函式，讓使用者看得到 AI 做了什麼。

import {
  RESTAURANT,
  toISODate,
  parseISODate,
  bookableDateRange,
  checkAvailability,
  findBookingProblem,
  loadBookings,
  addBooking,
  removeBooking,
  searchMenu,
} from './restaurant.js';

const $ = (id) => document.getElementById(id);

const DEFAULT_SLOT_MESSAGE = '選好日期和人數後按「查詢空位」。週一公休。';

let pickedTime = null; // 使用者在畫面上點選的時段
let shownQuery = null; // 畫面上正在顯示哪一天、幾位的空位：{ date, partySize }

export function initUI() {
  setupBookingForm();
  renderBookings();
  renderMenu(searchMenu());

  // 同一個網站的其他分頁改了訂位資料，這裡也跟著更新
  window.addEventListener('storage', refreshBookingViews);
}

/* ---------- 訂位表單（人自己操作的流程） ---------- */

function setupBookingForm() {
  const { first, last } = bookableDateRange();
  const tomorrow = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 1);
  $('date').min = toISODate(first);
  $('date').max = toISODate(last);
  $('date').value = toISODate(tomorrow);

  for (let size = 1; size <= RESTAURANT.maxPartySize; size++) {
    $('party').add(new Option(`${size} 位`, String(size)));
  }
  $('party').value = '2';

  // 換了日期或人數，之前查到的時段就不算數了
  $('date').addEventListener('change', clearAvailability);
  $('party').addEventListener('change', clearAvailability);

  $('searchBtn').addEventListener('click', () => {
    showAvailability(checkAvailability($('date').value, Number($('party').value)));
  });
  $('bookBtn').addEventListener('click', bookFromForm);
}

function bookFromForm() {
  const booking = {
    date: $('date').value,
    time: pickedTime,
    partySize: Number($('party').value),
    name: $('name').value.trim(),
  };

  const problem = findBookingProblem(booking);
  if (problem) {
    $('slotMsg').textContent = problem;
    return;
  }

  const { id } = addBooking(booking);
  logToolCall({ caller: '使用者', tool: 'book_table（手動）', input: booking, output: `訂位成功，編號 ${id}` });
  refreshBookingViews();
}

/* ---------- 空位 ---------- */

/** 顯示查詢結果。人按「查詢空位」和 AI 呼叫 search_availability 都會用到 */
export function showAvailability(result) {
  clearAvailability();
  if (!result.ok) {
    $('slotMsg').textContent = result.reason;
    return;
  }

  shownQuery = { date: result.date, partySize: result.partySize };
  const summary = `${result.date}（${result.weekday}）${result.partySize} 位`;
  if (result.availableTimes.length === 0) {
    $('slotMsg').textContent = `${summary}沒有可訂的時段`;
    return;
  }
  $('slotMsg').textContent = `${summary}，可訂時段：`;
  $('slots').replaceChildren(...result.availableTimes.map(createTimeButton));
}

/** 把訂位表單切到 AI 查詢的日期和人數，讓畫面跟 AI 查的內容一致 */
export function syncSearchForm(date, partySize) {
  if (parseISODate(date)) $('date').value = date;
  if (Number.isInteger(partySize) && partySize >= 1 && partySize <= RESTAURANT.maxPartySize) {
    $('party').value = String(partySize);
  }
}

function clearAvailability() {
  pickedTime = null;
  shownQuery = null;
  $('slots').replaceChildren();
  $('bookBtn').disabled = true;
  $('slotMsg').textContent = DEFAULT_SLOT_MESSAGE;
}

function createTimeButton(time) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'slot';
  button.textContent = time;
  button.addEventListener('click', () => pickTime(time));
  return button;
}

function pickTime(time) {
  pickedTime = time;
  for (const button of $('slots').children) {
    button.classList.toggle('picked', button.textContent === time);
  }
  $('bookBtn').disabled = false;
}

/* ---------- 我的訂位 ---------- */

export function renderBookings() {
  const bookings = loadBookings();
  if (bookings.length === 0) {
    $('bookings').replaceChildren(createHintItem('目前沒有訂位'));
    return;
  }
  $('bookings').replaceChildren(...bookings.map(createBookingItem));
}

/** 訂位有變動時，更新「我的訂位」，畫面上正在顯示的空位也重新查一次 */
export function refreshBookingViews() {
  renderBookings();
  if (shownQuery) {
    showAvailability(checkAvailability(shownQuery.date, shownQuery.partySize));
  }
}

export function describeBooking({ id, date, time, partySize, name }) {
  return `${date} ${time}｜${partySize} 位｜${name}（${id}）`;
}

function createBookingItem(booking) {
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'ghost';
  cancelButton.textContent = '取消';
  cancelButton.addEventListener('click', () => {
    removeBooking(booking.id);
    logToolCall({ caller: '使用者', tool: 'cancel_booking（手動）', input: { bookingId: booking.id }, output: '已取消' });
    refreshBookingViews();
  });
  return createListItem(describeBooking(booking), cancelButton);
}

/* ---------- 菜單 ---------- */

export function renderMenu(items) {
  if (items.length === 0) {
    $('menuResults').replaceChildren(createHintItem('找不到符合的品項'));
    return;
  }
  $('menuResults').replaceChildren(
    ...items.map((item) => createListItem(
      `${item.name}${item.vegetarian ? '（素）' : ''}：${item.description}`,
      `NT$${item.price}`,
    )),
  );
}

/* ---------- 清單項目（一律用 textContent，資料不會被當成 HTML） ---------- */

function createListItem(text, trailing) {
  const item = document.createElement('li');
  const label = document.createElement('span');
  label.textContent = text;
  item.append(label, trailing);
  return item;
}

function createHintItem(text) {
  const item = document.createElement('li');
  item.className = 'hint';
  item.textContent = text;
  return item;
}

/* ---------- 工具呼叫紀錄 ---------- */

export function logToolCall({ caller, tool, input, output }) {
  $('logEmpty')?.remove();

  const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
  const heading = document.createElement('span');
  heading.className = 'log-heading';
  heading.textContent = `[${time}] ${caller} → ${tool}`;

  const result = typeof output === 'string' ? output : JSON.stringify(output) ?? '';
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.append(heading, `\n輸入：${JSON.stringify(input)}\n結果：${truncate(result, 400)}`);
  $('log').prepend(entry);
}

function truncate(text, maxLength) {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/* ---------- 狀態列 ---------- */

/** type：'ok'（綠色）或 'warn'（黃色） */
export function showStatus(type, message) {
  $('status').className = `status ${type}`;
  $('status').textContent = message;
}

/* ---------- 確認視窗 ---------- */

// 同時有好幾個動作要確認時（例如「取消全部訂位」），一個一個排隊跳出來
let confirmQueue = Promise.resolve();

/**
 * 跳出確認視窗，等使用者回答。
 * 按「確認」回傳 true，按「不要」或 Esc 回傳 false。
 * 工具呼叫被取消（signal abort）時，視窗會關掉，並丟出 signal.reason。
 */
export function confirmWithUser({ title, lines, signal }) {
  const answer = confirmQueue.then(() => showConfirmDialog({ title, lines, signal }));
  confirmQueue = answer.catch(() => {}); // 前一個被取消，不影響後面排隊的
  return answer;
}

function showConfirmDialog({ title, lines, signal }) {
  if (signal?.aborted) return Promise.reject(signal.reason);

  const dialog = $('confirmDialog');
  $('confirmTitle').textContent = title;
  $('confirmBody').replaceChildren(...lines.map(createParagraph));
  dialog.returnValue = '';
  dialog.showModal();

  return new Promise((resolve, reject) => {
    const closeOnAbort = () => dialog.close('aborted');
    signal?.addEventListener('abort', closeOnAbort, { once: true });

    // 按鈕放在 <form method="dialog"> 裡：按下去視窗就會關閉，returnValue 是按鈕的 value
    dialog.addEventListener('close', () => {
      signal?.removeEventListener('abort', closeOnAbort);
      if (dialog.returnValue === 'aborted') reject(signal.reason);
      else resolve(dialog.returnValue === 'yes');
    }, { once: true });
  });
}

function createParagraph(text) {
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  return paragraph;
}
