# 橋牌連線（合約橋牌・無夢家）

手機全螢幕 PWA，Android / iPhone 都能玩。四位數房號連線，空位由電腦補上。

## 規則
- 正常合約橋牌叫牌（不叫／加倍／再加倍）
- 定約後**不攤夢家**，四家都蓋牌，各自出自己的牌
- 複式計分（依副數輪替身價），每副顯示做成／倒幾墩
- 斷線 20 秒後由電腦代打，用同一支手機重開會回到原座位
- 牌局中有人加入，會接手電腦的位置
- 復盤：每副打完可一張一張重看四家的牌與叫牌過程

## 部署到 Cloudflare（Workers + Durable Objects，免費方案可用）
```
npm install
npx wrangler login
npx wrangler deploy
```
完成後打開它給的網址即可。也可以把整個資料夾推到 GitHub，在 Cloudflare 後台用「Workers → 從 Git 匯入」自動部署。

## 檔案
- `src/game.js` 規則、計分、電腦玩家
- `src/index.js` 房間伺服器（每個房號一個 Durable Object，WebSocket）
- `public/` 前端（index.html / app.js / style.css / manifest / sw.js / icons）
- `test/` 模擬與連線測試

## iPhone 全螢幕
Safari →「分享」→「加入主畫面」，從主畫面圖示打開就是全螢幕。
