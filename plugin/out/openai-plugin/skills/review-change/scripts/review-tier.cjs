#!/usr/bin/env node
// 依「改了哪些檔案」決定本機 review 要叫幾個引擎（風險由變更決定，不看作者）。
//   light    只動文件、文案、圖片：不叫外部引擎，宿主 AI 自己讀 diff ＋ 既有 lint／測試
//   standard 一般變更：只跑 Codex（唯一能讀整個 repo 的引擎），不可用時改 Claude
//   deep     碰到資料庫、權限、金流、CI，或一次改超過 DEEP_LINES 行：三引擎全跑（Codex、OMP、Claude）
// 判斷不出來一律往高的那級算。
// 用法：git diff --numstat <base>..<head> | node review-tier.cjs [--force light|standard|deep]

const DEEP_LINES = 1000;
const TIERS = ['light', 'standard', 'deep'];

// 路徑切成 token 後，任一 token 以這些字開頭就是高風險
const DEEP_TOKEN_PREFIXES = [
  'authent', 'authoriz', 'oauth', 'login', 'password', 'credential', 'secret', 'jwt', 'cookie', 'session',
  'token', 'security', 'crypto', 'encrypt', 'tenant', 'webhook', 'admin',
  'permission', 'acl', 'rbac', 'role', 'polic', 'guard', 'middleware', 'privacy', 'visibility',
  'payment', 'billing', 'invoice', 'checkout', 'refund', 'stripe',
  'migrat', 'schema',
];

// 這些字要整個 token 相同才算（auth 開頭會誤中 author）
const DEEP_TOKENS = ['auth'];

// 改了會讓 agent 行為改變的 Markdown，不算「文件」
const AGENT_INSTRUCTION = /(^|\/)(CLAUDE|AGENTS|REVIEW|SKILL)\.md$|^(plugin\/skills|\.claude|\.agents|\.codex)\//;
const LIGHT_FILE = /\.(mdx?|png|jpe?g|gif|svg|webp|ico)$/i;
const LIGHT_DIR = /(^|\/)(docs|locales?|i18n)\//;

function tokens(path) {
  return path
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function deepReason(path) {
  if (/(^|\/)\.github\/(workflows|scripts)\//.test(path)) return 'CI 設定';
  if (/\.sql$/i.test(path)) return 'SQL';
  if (isLight(path)) return null; // docs/auth/*.md 是說明文件，不因資料夾名稱升級
  const hit = tokens(path).find(t => DEEP_TOKENS.includes(t) || DEEP_TOKEN_PREFIXES.some(p => t.startsWith(p)));
  return hit ? `路徑含 ${hit}` : null;
}

function isLight(path) {
  if (AGENT_INSTRUCTION.test(path)) return false;
  // .txt 只在 docs／locales 底下算文件：requirements.txt 這類是套件清單
  return LIGHT_FILE.test(path) || (LIGHT_DIR.test(path) && !/\.(c?js|mjs|tsx?|py|sh)$/.test(path));
}

// numstat 一行：added<TAB>deleted<TAB>path；二進位檔是 "-"；rename 會是 "old => new" 或 "dir/{a => b}/f"
function parseNumstat(text) {
  return text.split('\n').filter(l => l.trim()).map(line => {
    const [added, deleted, ...rest] = line.split('\t');
    const raw = rest.join('\t');
    // rename 時新舊路徑都要判斷：把 auth 程式搬成文件，等於刪掉 auth 程式
    const side = pick => raw.replace(/\{([^{}]*) => ([^{}]*)\}/g, (_, a, b) => (pick ? b : a)).replace(/\/\//g, '/');
    const paths = !raw.includes(' => ') ? [raw]
      : raw.includes('{') ? [side(true), side(false)]
      : raw.split(' => ').reverse();
    const n = v => (v === '-' ? 0 : Number(v) || 0);
    return { path: paths[0], paths, lines: n(added) + n(deleted) };
  });
}

function classify(files, { force } = {}) {
  if (force) {
    if (!TIERS.includes(force)) throw new Error(`未知等級：${force}`);
    return { tier: force, reasons: ['使用者指定'] };
  }
  if (files.length === 0) return { tier: 'standard', reasons: ['找不到變更檔案，無法判斷，往高算'] };
  const reasons = [];
  const total = files.reduce((s, f) => s + f.lines, 0);
  if (total > DEEP_LINES) reasons.push(`共改 ${total} 行，超過 ${DEEP_LINES}`);
  for (const f of files) {
    for (const p of f.paths || [f.path]) {
      const r = deepReason(p);
      if (r) reasons.push(`${p}（${r}）`);
    }
  }
  if (reasons.length) return { tier: 'deep', reasons };
  const heavier = files.filter(f => !(f.paths || [f.path]).every(isLight));
  if (heavier.length === 0) return { tier: 'light', reasons: ['只動文件、文案或圖片'] };
  return { tier: 'standard', reasons: heavier.slice(0, 5).map(f => `${f.path}（不是純文件或文案）`) };
}

module.exports = { classify, parseNumstat, DEEP_LINES };

if (require.main === module) {
  const i = process.argv.indexOf('--force');
  // 只認明確的 --force，不讀環境變數：shell 殘留的變數會悄悄降級
  const force = i > -1 ? process.argv[i + 1] : undefined;
  let input = '';
  process.stdin.on('data', d => (input += d));
  process.stdin.on('end', () => {
    try {
      process.stdout.write(JSON.stringify(classify(parseNumstat(input), { force })) + '\n');
    } catch (e) {
      console.error(e.message);
      process.exit(2);
    }
  });
}
