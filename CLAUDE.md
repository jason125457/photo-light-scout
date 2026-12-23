# 光線雷達（Photo Light Scout）

這是「光線雷達」v1 的開發規格。請依照本檔從頭建置完整可運行的 v1。

## 產品

- 名稱：光線雷達（Photo Light Scout）
- 預定網址：`light.shuns.fyi`（Cloudflare Pages 純靜態部署）
- 限制：純靜態前端、免後端、免 API Key、全部使用免費服務

## 用途與情境

喜歡拍風景與人像的攝影愛好者，出門前 3 秒打開手機（iPhone Safari，常以「加入主畫面」使用）或電腦，快速判斷：

1. 今天／明天值不值得帶相機出門？
2. 幾點出門，光線最漂亮？

## 技術棧

- Vite + TypeScript（strict）+ Vitest
- 太陽時間與方位：`suncalc`（本地離線計算，支援任意時區／地點）
- 天氣：Open-Meteo Forecast API `https://api.open-meteo.com/v1/forecast`（免費、免 Key、支援 CORS）
- 地點搜尋：Open-Meteo Geocoding API `https://geocoding-api.open-meteo.com/v1/search`（免費、免 Key，請帶 `language=zh`）

## 核心功能（v1：精簡、好用、一晚能跑起來）

### 1. 地點切換
- 預設常用地點快切：台北、陽明山、淡水、九份、石垣島（石垣島時區為 Asia/Tokyo，請確認其太陽時間以當地時區正確顯示）
- 「定位目前位置」：Browser Geolocation，失敗時要有繁體中文錯誤提示
- 「地點搜尋」：串接 Open-Meteo Geocoding API，列出搜尋結果供選擇
- 記住上次選擇的地點（localStorage）

### 2. 今日關鍵光線時間軸（SunCalc 本地計算）
- 日出、早晨黃金時刻（Golden Hour）起訖、日落、傍晚黃金時刻起訖、藍調時刻（Blue Hour）
- 太陽方位角，給拍攝方向參考，例如「日落方位 246° 西南西」
- 太陽方位角轉中文方位（北、東北、東……十六方位）請寫成可測試的純函式
- 以地點當地時區顯示時間，並可切換查看明天
- 明確標示「現在」在時間軸上的位置（若適用）

### 3. 未來 48 小時拍照條件決策板
- 每小時抓取：`cloud_cover`、`cloud_cover_low`、`cloud_cover_mid`、`cloud_cover_high`、`visibility`、`precipitation_probability`、`temperature_2m`、`wind_speed_10m`
- 根據黃金時刻前後的雲量結構（特別是中／高雲有、低雲少的組合有利火燒雲）＋能見度＋降雨機率，給出白話繁體中文「出門建議結論」，例如：
  - 「傍晚火燒雲機率高，建議 16:40 前就位」
  - 「低雲偏厚且降雨機率高，今天帶相機偏碰運氣」
- 決策評分邏輯請抽成純函式（例如：輸入黃金時刻附近的逐時天氣 → 輸出分數、等級、結論文字），方便單元測試
- 48 小時逐時視覺化條列／圖表（例如每小時雲量堆疊條＋降雨機率），並在圖上標示黃金時刻與藍調時刻區段
- 時區：使用 `timezone=auto`，讓 API 回傳當地時間

### 4. 離線與快取
- 離線時至少 SunCalc 太陽時間仍可顯示
- 快取上次成功取得的天氣資料在 localStorage，離線或 API 失敗時顯示快取資料並標示資料時間

## 語言與視覺設計（硬性規定）

- **所有使用者可見文字一律使用繁體中文**（技術名詞可保留英文，例如「黃金時刻（Golden Hour）」、「藍調時刻（Blue Hour）」）；不可有英文殘留的按鈕或標籤。`<html lang="zh-Hant">`、`<title>` 與 meta 描述也用繁中。
- 時間、日期格式用台灣習慣（例如「下午 5:04」或「17:04」皆可，但全站一致）。
- **嚴格避開 AI 預設套版風格**：
  - 禁止米白／奶油底
  - 禁止標題斜體強調字
  - 禁止 `01/02/03` 編號
  - 禁止 monospace 小膠囊標籤
  - 禁止全站膠囊形按鈕
- 設計方向：參考專業氣象／攝影工具（如 Windy、SunCalc）的俐落感
  - 深石板暗色或清爽高對比儀表板
  - 清楚的時序光線條、大字體關鍵時間
  - 不花俏
- 手機單手好滑：以 iPhone 寬度（375–430px）為優先設計，`viewport-fit=cover`，點擊區足夠大，**不可有橫向捲軸溢出**（若逐時圖需橫向捲動，請限制在該區塊內捲動）。

## 測試要求

- 用 Vitest 寫單元測試，驗證：
  - 光線決策評分邏輯（火燒雲、晴朗、陰雨等情境）
  - 太陽方位中文轉換
  - （可選）時間格式化、SunCalc 計算結果合理性
- 所有測試必須通過，且 `npm run build` 必須 0 error 產出靜態檔案（`dist/`）。

## 其他

- 提供 `README.md`：簡介、本機開發與建置指令、部署到 Cloudflare Pages 的方式（只寫說明，不要實際部署）。
- 加入 `.gitignore`（`node_modules/`、`dist/` 等）。
- 不要 git push、不要部署、不要新增任何需要金鑰或付費的服務。
