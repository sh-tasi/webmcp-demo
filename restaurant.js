// 虛構餐廳「WebMCP 小館」的資料和訂位規則。
// 這個檔案跟 WebMCP 無關：畫面（ui.js）和 WebMCP 工具（webmcp.js）都呼叫這裡，
// 所以不管是人自己訂，還是 AI 透過工具訂，檢查規則都是同一套。

export const RESTAURANT = {
  name: 'WebMCP 小館（虛構示範餐廳）',
  address: '台北市示範區範例路 1 號',
  hours: '午餐 11:30–14:00、晚餐 17:30–21:00（最後入座時間）',
  closedOn: '每週一公休',
  maxPartySize: 8,
  bookingWindowDays: 60, // 只開放 60 天內的訂位
};

export const MAX_NAME_LENGTH = 20;

const TIME_SLOTS = [
  '11:30', '12:00', '12:30', '13:00', '13:30',
  '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
];

// 桌型：幾人桌 → 有幾張
const TABLE_COUNTS = { 2: 4, 4: 3, 6: 1, 8: 1 };

const MENU = [
  { name: '慢燉紅燒牛肉麵', price: 280, vegetarian: false, description: '牛腱燉六小時，湯頭偏甜' },
  { name: '麻婆豆腐', price: 180, vegetarian: false, description: '豬絞肉、花椒，小辣' },
  { name: '香菇素麻婆豆腐', price: 180, vegetarian: true, description: '用香菇末取代絞肉' },
  { name: '三杯雞', price: 260, vegetarian: false, description: '九層塔、麻油、米酒' },
  { name: '鹽酥杏鮑菇', price: 150, vegetarian: true, description: '胡椒鹽、炸九層塔' },
  { name: '蒜炒高麗菜', price: 120, vegetarian: true, description: '當季高山高麗菜' },
  { name: '剝皮辣椒雞湯', price: 320, vegetarian: false, description: '兩到三人份' },
  { name: '黑糖豆花', price: 80, vegetarian: true, description: '甜點，可選冰或熱' },
  { name: '桂花烏龍奶酪', price: 90, vegetarian: true, description: '甜點，奶素' },
];

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MONDAY = 1;
const STORAGE_KEY = 'webmcp-demo-bookings';

/* ---------- 日期和時間（一律用訪客電腦的時區） ---------- */

const pad = (number) => String(number).padStart(2, '0');

/** Date → 'YYYY-MM-DD' */
export function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 'YYYY-MM-DD' → Date；格式不對，或日期不存在（例如 2 月 30 日）就回傳 null */
export function parseISODate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 ? date : null;
}

export function weekdayOf(date) {
  return `週${WEEKDAYS[date.getDay()]}`;
}

/** 可以訂位的日期範圍：今天到 bookingWindowDays 天後 */
export function bookableDateRange() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + RESTAURANT.bookingWindowDays);
  return { first, last };
}

/* ---------- 訂位紀錄（存在這個瀏覽器的 localStorage） ---------- */

export function loadBookings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    // 資料可能被改壞（舊版格式、手動修改），格式不對的就略過，不讓整頁壞掉
    return Array.isArray(saved) ? saved.filter(isValidBooking) : [];
  } catch {
    return [];
  }
}

function isValidBooking(booking) {
  return (
    typeof booking?.id === 'string' &&
    typeof booking.date === 'string' &&
    typeof booking.time === 'string' &&
    Number.isInteger(booking.partySize) &&
    typeof booking.name === 'string'
  );
}

function saveBookings(bookings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
}

export function findBooking(id) {
  return loadBookings().find((booking) => booking.id === id) ?? null;
}

/** 新增一筆訂位，回傳含編號的訂位資料。呼叫前要先用 findBookingProblem() 檢查 */
export function addBooking({ date, time, partySize, name }) {
  const booking = { id: 'B' + Date.now().toString(36).toUpperCase(), date, time, partySize, name };
  saveBookings([...loadBookings(), booking]);
  return booking;
}

/** 取消訂位。找不到這筆訂位就回傳 false */
export function removeBooking(id) {
  const bookings = loadBookings();
  const remaining = bookings.filter((booking) => booking.id !== id);
  saveBookings(remaining);
  return remaining.length < bookings.length;
}

/* ---------- 空位 ---------- */

/**
 * 查某天、某人數有哪些時段可以訂。
 * 成功：{ ok: true, date, weekday, partySize, tableSize, availableTimes }
 * 失敗：{ ok: false, reason }
 */
export function checkAvailability(date, partySize) {
  const day = parseISODate(date);
  const { first, last } = bookableDateRange();

  if (!day) return { ok: false, reason: '日期格式要是 YYYY-MM-DD' };
  if (day < first) return { ok: false, reason: '不能訂過去的日期' };
  if (day > last) return { ok: false, reason: `只開放 ${RESTAURANT.bookingWindowDays} 天內的訂位` };
  if (day.getDay() === MONDAY) return { ok: false, reason: `${date} 是週一，公休` };
  if (!Number.isInteger(partySize) || partySize < 1) return { ok: false, reason: '人數要是 1 以上的整數' };
  if (partySize > RESTAURANT.maxPartySize) {
    return { ok: false, reason: `超過 ${RESTAURANT.maxPartySize} 人請直接來電` };
  }

  const tableSize = tableSizeFor(partySize);
  const availableTimes = upcomingTimeSlots(day).filter((time) => freeTables(date, time, tableSize) > 0);
  return { ok: true, date, weekday: weekdayOf(day), partySize, tableSize, availableTimes };
}

/** 檢查一筆訂位能不能成立：可以就回傳 null，不行就回傳原因 */
export function findBookingProblem({ date, time, partySize, name }) {
  const availability = checkAvailability(date, partySize);
  if (!availability.ok) return availability.reason;

  if (!time) return '缺少時段';
  if (!availability.availableTimes.includes(time)) {
    const options = availability.availableTimes.join('、') || '無';
    return `${date} ${time} 沒有 ${partySize} 人的空位。可訂時段：${options}`;
  }

  if (!name) return '缺少訂位姓名';
  if (name.length > MAX_NAME_LENGTH) return `訂位姓名不能超過 ${MAX_NAME_LENGTH} 個字`;

  return null;
}

/** 這一天還能訂的時段：如果是今天，已經過去的時段不算 */
function upcomingTimeSlots(day) {
  const now = new Date();
  if (toISODate(day) !== toISODate(now)) return TIME_SLOTS;

  const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return TIME_SLOTS.filter((time) => time > currentTime);
}

/** 幾個人要坐幾人桌，例如 3 個人坐 4 人桌 */
function tableSizeFor(partySize) {
  return Object.keys(TABLE_COUNTS)
    .map(Number)
    .sort((a, b) => a - b)
    .find((size) => size >= partySize);
}

function freeTables(date, time, tableSize) {
  const bookedHere = loadBookings().filter(
    (booking) => booking.date === date && booking.time === time && tableSizeFor(booking.partySize) === tableSize,
  ).length;
  return Math.max(0, TABLE_COUNTS[tableSize] - tablesTakenByOthers(date, time, tableSize) - bookedHere);
}

/**
 * 假裝有其他客人：用「日期 + 時段 + 桌型」算出 0 到總桌數之間的固定數字，當作被別人訂走的桌數。
 * 同一個時段每次查，結果都一樣。
 */
function tablesTakenByOthers(date, time, tableSize) {
  return stableHash(`${date}|${time}|${tableSize}`) % (TABLE_COUNTS[tableSize] + 1);
}

/** FNV-1a：把字串轉成固定的整數，只用來產生假資料 */
function stableHash(text) {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/* ---------- 菜單 ---------- */

/** 用關鍵字比對菜名和說明，可以只看素食 */
export function searchMenu({ keyword = '', vegetarian = false } = {}) {
  return MENU.filter((item) =>
    (!vegetarian || item.vegetarian) &&
    (!keyword || `${item.name}${item.description}`.includes(keyword)),
  );
}
