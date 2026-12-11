// v2：同一張書桌貫穿 6 張。插畫由 Codex 生成（art/*.png，無文字），文字與標註在這裡排。
import fs from 'fs'; import os from 'os'; import path from 'path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const C = { dark: '#0D3036', t2: '#295E5C', gray: '#536166', mid: '#9FB5B8', light: '#E4EAE9', vl: '#F4F6F6', acc: '#16B9B3', pale: '#DEF5F5' };
const logo = (f) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(DIR, '../assets', f)).toString('base64');
const lead = (x1, y1, x2, y2, c) => `<path d="M${x1} ${y1} L${x1} ${y2} L${x2} ${y2}" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/><circle cx="${x1}" cy="${y1}" r="9" fill="${c}"/>`;
const page = ({ n, dark, art, title, sub, svg = '', html = '' }) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700;800&display=block" rel="stylesheet"><style>
*{margin:0;padding:0;box-sizing:border-box}body{width:1080px;height:1350px;overflow:hidden;position:relative;font-family:"Noto Sans TC",sans-serif;color:${dark ? '#fff' : C.dark}}
.bg{position:absolute;left:0;top:0;width:1080px;height:1350px;object-fit:cover;object-position:center bottom}
.t{position:absolute;left:88px;top:104px;font-size:74px;font-weight:800;line-height:1.2}
.s{position:absolute;left:88px;top:300px;font-size:36px;color:${dark ? C.mid : C.t2}}
svg{position:absolute;left:0;top:0} text{font-family:"Noto Sans TC"}
.ft{position:absolute;left:88px;right:88px;top:1262px;display:flex;justify-content:space-between;align-items:center;font-size:26px;color:${dark ? C.mid : C.gray}}
.ft img{height:56px;padding:6px 12px;border-radius:10px;${dark ? '' : `background:${C.vl}`}} .ft span{padding:2px 12px;border-radius:10px;${dark ? '' : `background:${C.vl}`}}
.scr{position:absolute;font-size:44px;color:${C.dark}}
</style></head><body><img class="bg" src="art/${art}">
<div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}
<svg width="1080" height="1350">${svg}</svg>${html}
<div class="ft"><img src="${logo(dark ? 'horizontal-full-white.svg' : 'horizontal-full.svg')}"><span>${n} / 6</span></div></body></html>`;

// 手機螢幕（phone.png 1122x1402 縮成 1080 寬：螢幕約 x308–772、y400–1282）
const SCR = { x: 330, y: 430, w: 420 };
const row = (day, txt, style = '') => `<div style="display:flex;gap:20px;align-items:center;padding:30px 16px;border-bottom:2px solid ${C.light};${style}">
  <span style="font-size:30px;color:${C.gray};flex:none">${day}</span><span style="white-space:nowrap;font-size:38px">${txt}</span></div>`;
const screen = (inner, hdr = '我的多益紀錄（示意）') => `<div class="scr" style="left:${SCR.x}px;top:${SCR.y}px;width:${SCR.w}px">
  <div style="font-size:28px;font-weight:700;color:${C.t2};padding:8px 16px 18px">${hdr}</div>${inner}</div>`;

// 週計畫（calendar.png 1024x1280 ×1.0547：列界線 y 422,525,626,726,826,921,1021,1127；日欄 x76–219）
const RY = [422, 525, 626, 726, 826, 921, 1021, 1127];
const plan = [['週一', 'Part 5 寫了 20 題'], ['週二', '😮‍💨'], ['週三', ''], ['週四', ''], ['週五', ''], ['週六', '回來了，從 Part 6 開始'], ['週日', 'Part 6 寫了 16 題']];
let planHtml = '';
plan.forEach(([d, t], i) => {
  const y = RY[i], h = RY[i + 1] - RY[i];
  const back = i === 5;
  planHtml += `<div class="scr" style="left:86px;top:${y}px;height:${h}px;width:124px;display:flex;align-items:center;justify-content:center;font-size:30px;color:${C.gray}">${d}</div>`;
  if (t) planHtml += `<div class="scr" style="left:240px;top:${y}px;height:${h}px;display:flex;align-items:center;font-size:36px;${back ? 'font-weight:700' : ''}">
    ${t === '😮‍💨' ? '<span style="font-size:56px">😮‍💨</span>' : back ? `<span style="background:linear-gradient(transparent 55%, ${C.acc}66 55%);padding:0 4px">${t}</span>` : t}</div>`;
});
planHtml += `<div class="scr" style="left:88px;top:384px;font-size:26px;font-weight:700;color:${C.t2}">我的備考紀錄（示意）</div>`;
planHtml += `<div class="scr" style="left:240px;top:${RY[2]}px;height:${RY[5] - RY[2]}px;display:flex;align-items:center;font-size:32px;color:${C.mid}">空著也沒關係</div>`;

const slides = [
  page({ n: 1, dark: true, art: 'cover-a.png', title: '對完答案的那個晚上，<br>最孤獨', sub: '分數不上不下',
    svg: `${lead(764, 862, 992, 470, C.mid)}<text x="992" y="450" text-anchor="end" font-size="38" font-weight="700" fill="#fff">沒有人可以說</text>` }),
  page({ n: 2, dark: true, art: 'group.png', title: '把一個人的事，<br>變成一群人的事',
    svg: `<path d="M506 680 L506 590" stroke="${C.mid}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/><circle cx="506" cy="680" r="9" fill="${C.mid}"/><text x="506" y="572" text-anchor="middle" font-size="40" font-weight="700" fill="#fff">你</text>
          ${lead(886, 575, 992, 470, C.mid)}<text x="992" y="450" text-anchor="end" font-size="34" fill="${C.mid}">同一場考試的人</text>` }),
  page({ n: 3, dark: false, art: 'phone.png', title: '每天記一句話，<br>就夠了',
    html: screen(row('週一', 'Part 5 寫了 20 題') + row('週二', '<span style="font-size:64px">😮‍💨</span>', `background:${C.pale};border-left:8px solid ${C.acc}`) +
      `<div style="margin:22px 16px;padding:16px;border:2px dashed ${C.mid};border-radius:10px;color:${C.mid};font-size:36px">今天讀了什麼？</div>`),
    svg: `${lead(760, 640, 800, 640, C.gray)}<text x="812" y="628" font-size="34" font-weight="700" fill="${C.dark}">心情差</text>
          <text x="812" y="672" font-size="32" fill="${C.t2}">打一個</text><text x="812" y="714" font-size="32" fill="${C.t2}">emoji 也算</text>` }),
  page({ n: 4, dark: false, art: 'phone.png', title: '同一場考試的人，<br>看得見你、會回你',
    html: screen(row('週二', '<span style="font-size:52px">😮‍💨</span>') +
      ['我也卡在 Part 7', '辛苦了，明天見'].map((t) => `<div style="display:flex;gap:14px;margin:18px 8px 0 16px;align-items:center">
        <span style="width:48px;height:48px;border-radius:50%;background:${C.mid};flex:none"></span>
        <span style="background:${C.pale};border-radius:10px;padding:12px 16px;font-size:34px;white-space:nowrap">${t}</span></div>`).join(''), '互動示意'),
    svg: `${lead(760, 690, 800, 690, C.gray)}<circle cx="760" cy="690" r="9" fill="${C.acc}"/>
          <text x="812" y="680" font-size="34" font-weight="700" fill="${C.dark}">同考的人</text><text x="812" y="722" font-size="34" font-weight="700" fill="${C.dark}">也能回你</text>` }),
  page({ n: 5, dark: false, art: 'calendar.png', title: '斷了三天？<br>回來就好', sub: '這裡不算連續天數，沒有人會罰你', html: planHtml }),
  page({ n: 6, dark: true, art: 'cta.png', title: '多益衝刺團，<br>正在集合', sub: '一起把這次考試讀完',
    html: `<div style="position:absolute;left:88px;right:88px;top:1120px;text-align:center;font-size:44px;font-weight:700">報名資訊在 bio</div>` }),
];
fs.mkdirSync(path.join(DIR, 'out'), { recursive: true });
const { chromium } = await import(`${os.homedir()}/node_modules/playwright/index.mjs`);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
for (const [i, html] of slides.entries()) {
  const f = path.join(DIR, `slide-${i + 1}.html`); fs.writeFileSync(f, html);
  await p.goto('file://' + f, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(DIR, 'out', `slide-${i + 1}.png`) });
}
await b.close(); console.log('done');
