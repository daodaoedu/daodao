const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const cp = require('node:child_process');
const { classify, parseNumstat } = require('../review-tier.cjs');

const tierOf = (numstat, opts) => classify(parseNumstat(numstat), opts).tier;
const SCRIPT = path.join(__dirname, '..', 'review-tier.cjs');

test('只改文件、文案或圖片：light', () => {
  assert.equal(tierOf('3\t1\tdocs/product/notification/frd.md\n10\t0\tREADME.md\n-\t-\tapps/web/public/hero.png'), 'light');
  assert.equal(tierOf('4\t4\tapps/product/src/locales/zh-TW/common.json'), 'light');
});

test('改到 agent 指令檔不算文件：至少 standard', () => {
  assert.equal(tierOf('5\t2\tplugin/skills/develop/SKILL.md'), 'standard');
  assert.equal(tierOf('1\t1\tAGENTS.md'), 'standard');
  assert.equal(tierOf('1\t1\tREVIEW.md'), 'standard');
});

test('套件清單等 .txt 不算文件，docs 底下的 .txt 才算', () => {
  assert.equal(tierOf('1\t1\trequirements.txt'), 'standard');
  assert.equal(tierOf('1\t1\tdocs/notes/todo.txt'), 'light');
});

test('docs 底下的程式碼不算文件', () => {
  assert.equal(tierOf('20\t0\tdocs/automation/examples/run.py'), 'standard');
});

test('一般功能程式：standard', () => {
  assert.equal(tierOf('40\t12\tapps/product/src/components/CohortCard.tsx\n8\t2\tsrc/services/practice.service.ts'), 'standard');
});

test('資料庫、權限、金流、CI：deep', () => {
  for (const p of [
    'migrate/sql/20261202_add_column.sql',
    'prisma/schema.prisma',
    'src/middlewares/auth.middleware.ts',
    'src/hooks/useAuth.ts',
    'src/services/permissionService.ts',
    'src/modules/payment/refund.ts',
    '.github/workflows/code-review.yml',
    'src/routes/session.ts',
    'src/lib/token.ts',
    'src/security/verify.ts',
    'src/utils/crypto.ts',
    'src/tenant/scope.ts',
    'src/routes/webhooks.ts',
    'src/routes/admin/users.ts',
  ]) assert.equal(tierOf(`3\t1\t${p}`), 'deep', p);
});

test('文件裡混一個高風險檔就是 deep，最嚴的檔案決定等級', () => {
  assert.equal(tierOf('3\t1\tdocs/a.md\n1\t1\tsrc/guards/owner.guard.ts'), 'deep');
});

test('名字只是剛好包含字母的檔案不誤判成 deep', () => {
  assert.equal(tierOf('3\t1\tsrc/controllers/practice.controller.ts\n2\t2\tsrc/utils/author-name.ts'), 'standard');
});

test('放在 auth 資料夾的說明文件仍是 light', () => {
  assert.equal(tierOf('30\t2\tdocs/auth/login-flow-overview.md'), 'light');
});

test('超過 1000 行一律 deep，剛好 1000 行不算', () => {
  assert.equal(tierOf('600\t401\tsrc/components/Big.tsx'), 'deep');
  assert.equal(tierOf('600\t400\tsrc/components/Big.tsx'), 'standard');
});

test('rename 新舊路徑都判斷，任一邊高風險就是 deep', () => {
  assert.equal(tierOf('0\t0\tsrc/{utils => auth}/token.ts'), 'deep');
  assert.equal(tierOf('0\t0\tsrc/{auth => utils}/token.ts'), 'deep');
  assert.equal(tierOf('0\t0\tsrc/auth/old.ts => docs/old.md'), 'deep');
  assert.equal(tierOf('0\t0\tdocs/{a => b}/guide.md'), 'light');
});

test('沒有變更檔案時判斷不出來，往高算成 standard', () => {
  assert.equal(tierOf(''), 'standard');
});

test('使用者可以指定等級，未知等級報錯', () => {
  assert.equal(tierOf('3\t1\tdocs/a.md', { force: 'deep' }), 'deep');
  assert.throws(() => tierOf('3\t1\tdocs/a.md', { force: 'max' }));
});

test('deep 的理由列出是哪個檔案觸發', () => {
  const { reasons } = classify(parseNumstat('3\t1\tmigrate/sql/x.sql'));
  assert.ok(reasons.some(r => r.includes('migrate/sql/x.sql')));
});

test('CLI 讀 stdin 的 numstat 輸出 JSON，--force 生效', () => {
  const run = args => JSON.parse(cp.execFileSync('node', [SCRIPT, ...args], { input: '3\t1\tdocs/a.md\n' }).toString());
  assert.equal(run([]).tier, 'light');
  assert.equal(run(['--force', 'deep']).tier, 'deep');
});

test('shell 殘留的 REVIEW_TIER 環境變數不會悄悄改等級', () => {
  const out = cp.execFileSync('node', [SCRIPT], { input: '3\t1\tsrc/auth/login.ts\n', env: { ...process.env, REVIEW_TIER: 'light' } }).toString();
  assert.equal(JSON.parse(out).tier, 'deep');
});
