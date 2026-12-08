// WebMCP 的部分都在這個檔案，示範兩種把功能交給 AI 的方式：
//
// 1. 命令式（Imperative）：用 document.modelContext.registerTool() 註冊 JavaScript 函式
// 2. 宣告式（Declarative）：index.html 裡的 <form toolname="search_menu">，這裡處理它的送出事件
//
// 測試環境：Chrome 158，開啟 chrome://flags/#enable-webmcp-testing。
// 入口是 document.modelContext；舊的 navigator.modelContext、provideContext()、unregisterTool() 都已經移除。

import {
  RESTAURANT,
  MAX_NAME_LENGTH,
  toISODate,
  parseISODate,
  weekdayOf,
  checkAvailability,
  findBookingProblem,
  loadBookings,
  findBooking,
  addBooking,
  removeBooking,
  searchMenu,
} from './restaurant.js';
import {
  showAvailability,
  syncSearchForm,
  renderBookings,
  refreshBookingViews,
  renderMenu,
  describeBooking,
  logToolCall,
  showStatus,
  confirmWithUser,
} from './ui.js';

/* ======================================================================
 * 命令式工具
 *
 * 每個工具都是一個物件：
 *   name         工具名稱
 *   description  寫給模型看的說明，模型靠這段決定要不要用、什麼時候用
 *   inputSchema  參數格式（JSON Schema）
 *   annotations  給 AI 的提示：readOnlyHint 只讀取、consequentialHint 有後果
 *   execute      AI 呼叫時執行的函式，回傳字串或能轉成 JSON 的值
 * ====================================================================== */

const getRestaurantInfo = {
  name: 'get_restaurant_info',
  description:
    '取得 WebMCP 小館的基本資訊：地址、營業時間、公休日、可接受的最大人數，以及今天的日期和星期。' +
    '使用者說「明天」「這週六」之類的相對日期時，先用這個工具確認今天是哪一天。',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  async execute() {
    const today = new Date();
    return JSON.stringify({ ...RESTAURANT, today: toISODate(today), todayWeekday: weekdayOf(today) });
  },
};

const searchAvailability = {
  name: 'search_availability',
  description: '查詢指定日期、指定人數還有哪些時段可以訂位。只會查詢，不會訂位。查詢結果也會顯示在頁面上讓使用者看到。',
  inputSchema: {
    type: 'object',
    properties: {
      date: { type: 'string', description: '日期，格式 YYYY-MM-DD' },
      partySize: { type: 'integer', minimum: 1, maximum: RESTAURANT.maxPartySize, description: '用餐人數' },
    },
    required: ['date', 'partySize'],
  },
  annotations: { readOnlyHint: true },
  async execute({ date, partySize }) {
    const result = checkAvailability(date, partySize);

    // 畫面跟著更新，使用者才看得到 AI 查了什麼
    syncSearchForm(date, partySize);
    showAvailability(result);

    return JSON.stringify(result);
  },
};

const listMyBookings = {
  name: 'list_my_bookings',
  description: '列出使用者目前在這個瀏覽器裡的所有訂位，包含訂位編號、日期、時間、人數和姓名。',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  async execute() {
    return JSON.stringify(loadBookings());
  },
};

const bookTable = {
  name: 'book_table',
  description:
    '幫使用者訂位。會在頁面上跳出確認視窗，使用者按下「確認」才會真的訂位；按「不要」就不會訂。' +
    '只有在使用者明確要求訂位時才使用，如果使用者只是想查空位，請用 search_availability。',
  inputSchema: {
    type: 'object',
    properties: {
      date: { type: 'string', description: '日期，格式 YYYY-MM-DD' },
      time: { type: 'string', description: '時段，例如 18:30，必須是 search_availability 回傳的可訂時段' },
      partySize: { type: 'integer', minimum: 1, maximum: RESTAURANT.maxPartySize, description: '用餐人數' },
      name: { type: 'string', maxLength: MAX_NAME_LENGTH, description: '訂位姓名' },
    },
    required: ['date', 'time', 'partySize', 'name'],
  },
  annotations: { consequentialHint: true },
  async execute({ date, time, partySize, name }, { signal } = {}) {
    const booking = { date, time, partySize, name: typeof name === 'string' ? name.trim() : '' };

    // 1. 參數是模型產生的，不一定正確，檢查要寫在網站這邊。
    //    格式不對就回傳原因，讓模型修正後再呼叫，不要替它猜（例如把 "4" 轉成 4）。
    const problem = findBookingProblem(booking);
    if (problem) return `無法訂位：${problem}`;

    // 2. 有後果的動作，交給使用者在頁面上確認
    const confirmed = await confirmWithUser({
      title: 'AI 代理想幫你訂位',
      lines: [
        `日期：${date}（${weekdayOf(parseISODate(date))}）`,
        `時間：${time}`,
        `人數：${partySize} 位`,
        `姓名：${booking.name}`,
      ],
      signal,
    });
    if (!confirmed) return '使用者沒有確認，未訂位。';

    // 3. 使用者考慮的這段時間，時段可能已經被訂走，寫入前再檢查一次
    const problemAfterConfirm = findBookingProblem(booking);
    if (problemAfterConfirm) return `無法訂位：${problemAfterConfirm}`;

    const { id } = addBooking(booking);

    // 畫面切到這次訂位的日期，使用者看得到訂位紀錄多一筆、時段少一個
    syncSearchForm(date, partySize);
    showAvailability(checkAvailability(date, partySize));
    renderBookings();

    return `訂位成功，編號 ${id}：${date} ${time}，${partySize} 位，${booking.name}`;
  },
};

const cancelBooking = {
  name: 'cancel_booking',
  description: '取消一筆訂位。會在頁面上跳出確認視窗，使用者按下「確認」才會取消。需要訂位編號，可以先用 list_my_bookings 查。',
  inputSchema: {
    type: 'object',
    properties: {
      bookingId: { type: 'string', description: '訂位編號，例如 B1A2B3C' },
    },
    required: ['bookingId'],
  },
  annotations: { consequentialHint: true },
  async execute({ bookingId }, { signal } = {}) {
    const booking = findBooking(bookingId);
    if (!booking) return `找不到編號 ${bookingId} 的訂位，可以先用 list_my_bookings 查詢。`;

    const confirmed = await confirmWithUser({
      title: 'AI 代理想取消訂位',
      lines: [describeBooking(booking)],
      signal,
    });
    if (!confirmed) return '使用者沒有確認，訂位保留。';

    // 使用者考慮的這段時間，訂位可能已經在畫面上被手動取消
    if (!removeBooking(booking.id)) return `編號 ${bookingId} 的訂位已經不存在。`;
    refreshBookingViews();
    return `已取消訂位 ${bookingId}`;
  },
};

const TOOLS = [getRestaurantInfo, searchAvailability, listMyBookings, bookTable, cancelBooking];

/** 包一層：每次工具被呼叫，都記到頁面上的「工具呼叫紀錄」 */
function withCallLog(tool) {
  return {
    ...tool,
    async execute(input = {}, options = {}) {
      try {
        const output = await tool.execute(input, options);
        logToolCall({ caller: 'WebMCP', tool: tool.name, input, output });
        return output;
      } catch (error) {
        logToolCall({ caller: 'WebMCP', tool: tool.name, input, output: `錯誤：${error.message}` });
        throw error;
      }
    },
  };
}

/* ======================================================================
 * 宣告式工具：search_menu
 *
 * 表單在 index.html，工具名稱和說明寫在 HTML 屬性上（toolname、tooldescription、toolparamdescription）。
 * 這張表單人和 AI 共用：人按「搜尋」、AI 透過 WebMCP 送出，都會跑下面這段。
 * ====================================================================== */

function setupMenuForm(form) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const data = new FormData(form);
    const query = {
      keyword: String(data.get('keyword') ?? '').trim(),
      vegetarian: data.get('vegetarian') === 'true',
    };
    const items = searchMenu(query);
    renderMenu(items);

    // agentInvoked：這次送出是 AI 透過 WebMCP 觸發的（人按按鈕時是 false）
    // respondWith()：把結果交回給 AI，要在 preventDefault() 之後呼叫
    if (event.agentInvoked) {
      const result = JSON.stringify(items);
      logToolCall({ caller: 'WebMCP', tool: 'search_menu（宣告式）', input: query, output: result });
      event.respondWith(Promise.resolve(result));
    }
  });
}

/* ======================================================================
 * 啟動
 * ====================================================================== */

// 所有工具註冊時都傳入同一個 signal，之後呼叫 registration.abort() 就會一次取消註冊
const registration = new AbortController();

export async function setupWebMCP() {
  const menuForm = document.getElementById('menuForm');
  setupMenuForm(menuForm);

  // 對照組：網址加上 ?webmcp=off，就不提供任何工具，只剩畫面
  if (new URLSearchParams(location.search).get('webmcp') === 'off') {
    for (const attribute of ['toolname', 'tooldescription', 'toolautosubmit']) {
      menuForm.removeAttribute(attribute);
    }
    showStatus('warn', '對照組模式：這頁沒有提供任何 WebMCP 工具，AI 代理只能自己操作畫面。拿掉網址的 ?webmcp=off 就會恢復。');
    return;
  }

  if (!('modelContext' in document)) {
    showStatus(
      'warn',
      '這個瀏覽器還不支援 WebMCP（找不到 document.modelContext）。' +
      '請用 Chrome 開啟 chrome://flags/#enable-webmcp-testing，設為 Enabled 後重新啟動。畫面上的功能照樣可以手動使用。',
    );
    return;
  }

  const registered = [];
  for (const tool of TOOLS) {
    try {
      await document.modelContext.registerTool(withCallLog(tool), { signal: registration.signal });
      registered.push(tool.name);
    } catch (error) {
      console.error(`registerTool 失敗：${tool.name}`, error);
    }
  }

  if (registered.length === 0) {
    showStatus('warn', 'document.modelContext 存在，但工具註冊失敗，請看 DevTools Console。');
    return;
  }
  showStatus(
    'ok',
    `WebMCP 已啟用：註冊了 ${registered.length} 個命令式工具，加上 1 個宣告式表單工具（search_menu）。` +
    '打開 Model Context Tool Inspector 擴充功能就能看到。',
  );
}
