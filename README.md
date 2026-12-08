# WebMCP 小館（WebMCP 訂位示範）

一個虛構餐廳的示範頁，用來測試 WebMCP。純 HTML、CSS 和 JavaScript，沒有外部依賴，也不用 build。訂位資料只存在瀏覽器的 localStorage。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `webmcp.js` | WebMCP 的部分：5 個命令式工具的註冊，以及宣告式表單的送出處理。想看 WebMCP 怎麼寫，從這個檔案開始。 |
| `index.html` | 頁面結構。宣告式工具 `<form toolname="search_menu">` 在這裡。 |
| `restaurant.js` | 假資料和訂位規則，跟 WebMCP 無關。 |
| `ui.js` | 畫面、確認視窗、工具呼叫紀錄，跟 WebMCP 無關。 |
| `style.css` | 樣式。 |

## 本機執行

```bash
python -m http.server 5500
# 打開 http://127.0.0.1:5500
```

WebMCP 只在安全環境（HTTPS 或 localhost）可用，頁面也用了 ES modules，所以不要直接雙擊開檔。

## 在 Chrome 測試

1. Chrome 150 以上，開啟 `chrome://flags/#enable-webmcp-testing` → Enabled → 重新啟動。
2. 安裝擴充功能「WebMCP - Model Context Tool Inspector」。
3. 打開這個頁面，側邊欄會列出 6 個工具；填入自己的 Gemini API key 後就能用自然語言下指令。

網址加上 `?webmcp=off` 是對照組：不註冊任何工具。

## 註冊的工具

| 工具 | 類型 |
| --- | --- |
| `get_restaurant_info` | 命令式，唯讀 |
| `search_availability` | 命令式，唯讀 |
| `list_my_bookings` | 命令式，唯讀 |
| `book_table` | 命令式，有後果（頁面確認視窗） |
| `cancel_booking` | 命令式，有後果（頁面確認視窗） |
| `search_menu` | 宣告式表單，唯讀 |

## 部署給別人用

可以放到 GitHub Pages、Netlify 或 Vercel。若要讓沒開 flag 的訪客也能用，到 Chrome 來源試用註冊網域，把 token 貼進 `index.html` 裡被註解掉的 `origin-trial` meta 標籤。

測試環境：Chrome 158（2026-12），入口為 `document.modelContext`。
