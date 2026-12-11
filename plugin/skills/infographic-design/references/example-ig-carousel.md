# 案例：多益衝刺團 IG 輪播（2026-12-11，第一次實跑）

素材：`docs/product/gtm/brand-copy-kit.md` 的 `social-ig` 貼文。成品 6 張 1080×1350。

使用者評語變化：v1「目前看起來不太優」→ 兩張封面小稿「好像好很多了」。對照圖：`example-ig-carousel/v1.jpg`（島母題、手寫 SVG）、`example-ig-carousel/v2.jpg`（同一張書桌、Codex 生插畫）。

## v1 為什麼不行

做法：照 metaphor-catalog 的「島」母題，用 SVG 手寫半圓島嶼、日曆格、紀錄卡；冷讀 subagent 說得出 3 個重點，我就以為過關。

Codex 互評一針見血（使用者也同意）：
- **圖沒承擔敘事**：半圓像落日、饅頭、中心節點；「一群人一起學」全靠標題撐。冷讀說得出重點，是因為讀了標題，不是因為看了圖。
- **青色每張意思不同**：第 2、4 張是「你」，第 5 張是「回來那天」，第 6 張是沒標籤的島。
- **改寫歪了原文**：原文「最孤獨的時刻」被我寫成「最難」，焦點從「沒人可說」滑到「題目很難」。
- **少了因果**：回覆沒接在某一則紀錄下方，看不出「我隨手記一句，真的有人接住」。
- **CTA 放待填框**：「[團期待確認]」像半成品，削弱報名可信度。

## v2 怎麼做

1. **換母題：從 TA 的真實場景找實物**。考試族每天看到的是書桌、答案紙、手機，不是島。六張共用同一張書桌：封面全景 → 群桌 → 拉近手機 → 同一支手機收到回覆 → 週計畫頁 → 遠景很多亮著的書桌。島只留在 logo。
2. **兩件參考、兩張封面小稿**（RE:LAB 內頁）：
   - R027-05 國民法官手冊 → 等角鳥瞰、細線人物、場景裡的對話框 → 小稿 A（深夜一人一桌）。
   - R037-03 食品懶人包 → 大物件特寫、虛線引線到標籤、物件被下緣切掉、紙質顆粒 → 小稿 B（桌面特寫）。
   - 排成「參考｜小稿」對照圖給使用者；建議合併：A 當全景（第 1、2、6 張），B 當拉近特寫（第 3、4、5 張）。
3. **插畫交給 Codex 生圖，文字另外排**。插畫一律「不含任何文字」，留出標題區；標題、標註、手機畫面上的字用 HTML 疊上去（中文才不會亂碼，也能改字不重畫）。
4. **疊字的座標用程式量**：手機螢幕、週計畫的列線用 PIL 掃白色區塊與灰線取座標，不要目測。
5. **每張只有一處青**：手機螢幕（第 1、2 張）、紀錄被強調那列（第 3 張）、回覆標記（第 4 張）、「回來了」那行的螢光筆（第 5 張）。
6. **回覆接在紀錄下面**（第 4 張沿用第 3 張的同一支手機，只改螢幕內容），示意內容在螢幕內小字標「示意」。
7. **CTA 不放佔位框**：團期未確認時只寫「報名資訊在 bio」，交件時把「發布前要確認團期與招生狀態」列給使用者。

## Codex 生圖提示詞（島島色票）

指令（從 Claude Code 呼叫）：`codex exec --skip-git-repo-check -s workspace-write -c features.image_generation=true --add-dir <OUT> - < prompt.md`（提示詞從 stdin 給；Codex CLI 0.174.0 的 `image_generation` 已預設開啟，`-c` 只是保險）。在 Codex 裡執行 skill 時直接用自己的生圖工具，第二意見改請 Claude，見 SKILL.md「各環境怎麼生圖、誰當第二意見」。多張可平行跑，每張約 4–5 萬 tokens、1–2 分鐘。

開頭固定寫：`Use your image generation tool to create ONE portrait image (about 1024x1280), save the PNG to exactly: <OUT>/<name>.png`，接著寫場景，最後貼下面其中一段風格。

**全景（等角、深夜）**

```
Style (strict): flat vector editorial illustration like a Taiwanese government handbook infographic, isometric 30-degree bird-eye view, thin uniform outlines #0D3036 on light objects, flat fills only, no gradients, no 3D render, no photorealism. Palette only: background #0D3036, floor #1E4549, desks and chairs #295E5C and #536166, paper and skin #F4F6F6 and #FFFFFF, light gray #E4EAE9, mid gray #9FB5B8, lamp light pools #DEF5F5 at low opacity. The ONLY saturated accent is teal #16B9B3, used solely on <one object>. No text, no letters, no numbers, no logos anywhere.
```

**特寫（俯視、紙質）**

```
Style (strict): flat vector editorial infographic illustration with a subtle paper grain, clean shapes, gentle flat shading blocks, soft flat cast shadows, no outlines, no gradients except faint grain, no 3D render, no photorealism. Palette only: background #F4F6F6 with a very faint #E4EAE9 grid-paper pattern, desk #E4EAE9, objects #FFFFFF #9FB5B8 #536166 #295E5C, dark #0D3036. No text, no letters, no numbers, no logos anywhere.
```

場景描述的寫法：
- 指定**留白區**（「Leave the top 32% as empty background for a title」）。
- 要疊字的物件寫**正俯視、不旋轉、空白螢幕／空白列**（「strictly top-down, perfectly upright, screen is a plain EMPTY WHITE rectangle」），才量得到座標。
- 答案紙寫「bubbles and crosses only, NO letters, NO numbers」，否則會出現亂碼字。
- 青色只指定給一個物件。

## 終評（Codex 第 2 輪＋冷讀第 2 輪）後再改的

- 第 4 張標註「接在你那句下面回」會被讀成固定的介面位置、保證有人回 → 改「同考的人也能回你」，螢幕標「互動示意」。
- 第 5 張補「我的備考紀錄（示意）」，空白三天的日期字加深；週一、週二內容改成跟第 3 張同一份紀錄，前後才對得上。
- 第 3、4 張手機下半部空、字太小 → 螢幕字放大到 38–44px。
- 仍未解決、交給使用者決定：第 6 張的團期與招生狀態（未確認不上圖）、第 2 張仍是中心連四角的構圖。

## 踩過的坑

- 冷讀 subagent 說對重點 ≠ 圖有用：它可能只讀了標題。冷讀時另問「不看字，圖本身告訴你什麼」。
- 用自己的話改寫文案會改掉重點（「最孤獨」→「最難」）；標題盡量用原文的詞。
- 同一隻 subagent 冷讀第二輪前，先確認它沒看過上一輪的圖與結論。
- 生成圖的實際尺寸不一定是要求的（要 1024×1280 給了 1122×1402）；比例對就好，排版時用 `object-fit:cover` 並重量座標。
- 深底上的 logo 用 `-white` 版；淺底物件密集處，logo 和頁碼加淺灰底片才讀得到。

- 排版腳本範本：`example-ig-carousel/slides.example.mjs`（插畫路徑、座標、字串都是這次的，換案子要重量座標）。
- 模板字串裡夾 `''` 之類的殘字會直接渲染到畫面上；每次重跑都要看截圖，不要只看程式。
- 中文長句在窄欄裡會斷成孤字（「20 題」掉到第二行）：手機畫面內的短句加 `white-space:nowrap`，放不下就刪字。

## 成本

- v1（手寫 SVG）：約 15 分鐘，冷讀 1 輪、Codex 評 1 輪。
- v2：Codex 生圖 6 張（2 張封面小稿＋4 張場景）、排版腳本 1 支、冷讀 1 輪、Codex 終評 1 輪，約 40 分鐘。
