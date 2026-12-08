# WebMCP 小館（WebMCP 訂位示範）

一個虛構餐廳的單檔示範頁，用來測試 WebMCP。沒有任何外部依賴，訂位資料只存在瀏覽器的 localStorage。

## 本機執行

```bash
python -m http.server 5500
# 打開 http://127.0.0.1:5500
```

WebMCP 只在安全環境（HTTPS 或 localhost）可用，不要直接雙擊開檔。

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
