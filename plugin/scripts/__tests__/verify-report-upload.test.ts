import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCRIPT = resolve(import.meta.dirname, '..', '..', 'skills', 'develop', 'references', 'verify-report', 'upload-report.py')

function rewrite(html: string, lsjson: unknown[]) {
  const dir = mkdtempSync(join(tmpdir(), 'verify-report-'))
  writeFileSync(join(dir, 'report.html'), html)
  writeFileSync(join(dir, 'ids.json'), JSON.stringify(lsjson))
  return spawnSync('python3', [SCRIPT, 'rewrite', '--html', join(dir, 'report.html'), '--ids', join(dir, 'ids.json')], {
    encoding: 'utf8',
  })
}

describe('verify report 上傳腳本：截圖網址替換', () => {
  const lsjson = [
    { Name: 'a.png', ID: 'ID_A', IsDir: false },
    { Name: 'b c.png', ID: 'ID_B', IsDir: false },
  ]

  it('evidence/ 的截圖換成 Drive 嵌入網址，其他內容不動', () => {
    const r = rewrite(`<h3>登入</h3><img src="evidence/a.png" width="480"><img src='evidence/b c.png'><a href="evidence/a.png">原圖</a>`, lsjson)
    expect(r.status).toBe(0)
    expect(r.stdout).toBe(
      `<h3>登入</h3><img src="https://drive.google.com/uc?export=view&id=ID_A" width="480"><img src='https://drive.google.com/uc?export=view&id=ID_B'><a href="evidence/a.png">原圖</a>`,
    )
  })

  it('引用了沒上傳的截圖就失敗並列出檔名，不產出缺圖的報告', () => {
    const r = rewrite('<img src="evidence/a.png"><img src="evidence/missing.png">', lsjson)
    expect(r.status).not.toBe(0)
    expect(r.stdout).toBe('')
    expect(r.stderr).toContain('missing.png')
  })
})

function files(html: string, evidence: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'verify-report-files-'))
  const evidenceDir = join(dir, 'evidence')
  mkdirSync(evidenceDir)
  for (const [name, body] of Object.entries(evidence)) writeFileSync(join(evidenceDir, name), body)
  writeFileSync(join(dir, 'report.html'), html)
  return spawnSync('python3', [SCRIPT, 'files', '--html', join(dir, 'report.html'), '--evidence', evidenceDir], {
    encoding: 'utf8',
  })
}

// daodao#451：整個 evidence/ 同步到公開 Drive 資料夾，未遮罩截圖、log、含信箱的 API 回應跟著外流
describe('verify report 上傳腳本：只上傳報告引用的檔案', () => {
  it('只列出 HTML 引用的截圖，evidence/ 裡其他檔案（log、未遮罩截圖）不上傳', () => {
    const r = files('<img src="evidence/masked.png"><img src="evidence/masked.png"><img src=\'evidence/b c.png\'>', {
      'masked.png': 'x',
      'b c.png': 'x',
      'unmasked.png': 'x',
      'server.log': 'token',
      'api-roundtrip.txt': 'someone@gmail.com',
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('b c.png\nmasked.png\n')
  })

  it('引用本機不存在的檔案就失敗並列出檔名', () => {
    const r = files('<img src="evidence/missing.png">', { 'a.png': 'x' })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('missing.png')
  })

  it('檔名帶路徑（跳出 evidence/）就失敗', () => {
    const r = files('<img src="evidence/../secret.png">', { 'a.png': 'x' })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('../secret.png')
  })
})

// 2026-12：資安驗證報告（未修漏洞細節）放在公開根資料夾底下，連結貼在公開 issue 上任何人都能開；
// 繼承來的公開權限在文件上刪不掉（cannotDeletePermission）。
// 假 Drive 模擬權限繼承：檔案的有效權限 = 自己的 + 上層資料夾一路繼承的，繼承來的只能在來源資料夾上刪。
type Perm = { id: string; type: string; role: string; inherited?: boolean }
type FakeDriveOptions = { failDelete?: boolean; rateLimitPermissionCalls?: number; rootPublic?: boolean }

function fakeDrive(opts: FakeDriveOptions = {}) {
  const parent = new Map<string, string>([
    ['PRIVATE_ROOT', ''],
    ['PUBLIC_ROOT', ''],
    ['FOLDER', 'PRIVATE_ROOT'],
    ['IMG_A', 'FOLDER'],
  ])
  const own = new Map<string, Perm[]>()
  const anyone = (): Perm => ({ id: 'anyoneWithLink', type: 'anyone', role: 'reader' })
  own.set('PUBLIC_ROOT', [anyone()])
  if (opts.rootPublic) own.set('PRIVATE_ROOT', [anyone()])
  let throttle = opts.rateLimitPermissionCalls ?? 0
  const state = { throttled: 0, imagesPublicAtConversion: false, docCreated: false }

  const effective = (id: string): Perm[] => {
    const mine = own.get(id) ?? []
    const up = parent.get(id)
    return [...mine, ...(up ? effective(up).map((p) => ({ ...p, inherited: true })) : [])]
  }
  const send = (res: ServerResponse, code: number, body?: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  const forbidden = (reason: string) => ({ error: { code: 403, errors: [{ reason }] } })

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    req.resume()
    req.on('end', () => {
      const path = new URL(req.url ?? '', 'http://x').pathname
      if (path === '/upload/drive/v3/files' && req.method === 'POST') {
        parent.set('DOC', 'FOLDER')
        state.docCreated = true
        state.imagesPublicAtConversion = effective('IMG_A').some((p) => p.type === 'anyone')
        return send(res, 200, { id: 'DOC', webViewLink: 'https://docs.google.com/document/d/DOC/edit' })
      }
      const m = path.match(/^\/drive\/v3\/files\/([^/]+)\/permissions(?:\/([^/]+))?$/)
      if (!m) return send(res, 404, { error: 'unknown route' })
      if (throttle > 0) {
        throttle -= 1
        state.throttled += 1
        return send(res, 403, forbidden('rateLimitExceeded'))
      }
      const [, fileId, permId] = m
      if (req.method === 'GET') return send(res, 200, { permissions: effective(fileId) })
      if (req.method === 'POST') {
        own.set(fileId, [...(own.get(fileId) ?? []), anyone()])
        return send(res, 200, anyone())
      }
      if (req.method === 'DELETE') {
        const mine = own.get(fileId) ?? []
        if (opts.failDelete || !mine.some((p) => p.id === permId)) return send(res, 403, forbidden('cannotDeletePermission'))
        own.set(
          fileId,
          mine.filter((p) => p.id !== permId),
        )
        res.writeHead(204)
        return res.end()
      }
      return send(res, 405)
    })
  })
  return { server, state, isPublic: (id: string) => effective(id).some((p) => p.type === 'anyone') }
}

// 假 rclone：記下每次呼叫的參數，回固定的資料夾／截圖 ID
const FAKE_RCLONE = `#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
with open(os.environ['FAKE_RCLONE_LOG'], 'a') as f:
    f.write(' '.join(args) + '\\n')
if args[:2] == ['config', 'dump']:
    print(json.dumps({'gdrive': {'token': json.dumps({'access_token': 'T'})}}))
elif args[0] == 'lsjson' and '--dirs-only' in args:
    if args[-1].endswith(':'):
        print(json.dumps([{'Name': 'daodao-verify-reports-private', 'ID': 'PRIVATE_ROOT', 'IsDir': True},
                          {'Name': 'dev-task-verify-reports', 'ID': 'PUBLIC_ROOT', 'IsDir': True}]))
    else:
        print(json.dumps([{'Name': 'security-task', 'ID': 'FOLDER', 'IsDir': True}]))
elif args[0] == 'lsjson':
    print(json.dumps([{'Name': 'a.png', 'ID': 'IMG_A', 'IsDir': False}]))
`

async function runUpload(extraArgs: string[], opts: FakeDriveOptions = {}, env: Record<string, string> = {}) {
  const drive = fakeDrive(opts)
  await new Promise<void>((ok) => drive.server.listen(0, '127.0.0.1', ok))
  const { port } = drive.server.address() as AddressInfo
  const dir = mkdtempSync(join(tmpdir(), 'verify-report-private-'))
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'rclone'), FAKE_RCLONE)
  chmodSync(join(bin, 'rclone'), 0o755)
  mkdirSync(join(dir, 'evidence'))
  writeFileSync(join(dir, 'evidence', 'a.png'), 'x')
  writeFileSync(join(dir, 'report.html'), '<h3>未授權存取被擋</h3><img src="evidence/a.png">')
  const log = join(dir, 'rclone.log')
  const args = [SCRIPT, '--slug', 'security-task', '--evidence', join(dir, 'evidence'), '--html', join(dir, 'report.html'), '--title', 'T', ...extraArgs]
  const result = await new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    const child = spawn('python3', args, {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        FAKE_RCLONE_LOG: log,
        DAODAO_DRIVE_API: `http://127.0.0.1:${port}`,
        DAODAO_DRIVE_BACKOFF_BASE: '0.01',
        DAODAO_VERIFY_REPORT_PRIVATE: '',
        NO_PROXY: '*',
        no_proxy: '*',
        ...env,
      },
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (status) => done({ status, stdout, stderr }))
  })
  await new Promise((ok) => drive.server.close(ok))
  return { ...result, drive, rcloneLog: existsSync(log) ? readFileSync(log, 'utf8') : '' }
}

describe('verify report 上傳腳本：私人模式（資安報告）', { timeout: 20_000 }, () => {
  it('放進私人根資料夾，轉檔時截圖可讀，結束後資料夾、文件、截圖都沒有公開權限', async () => {
    const r = await runUpload(['--private'])
    expect(r.status).toBe(0)
    expect(r.rcloneLog).toContain('daodao-verify-reports-private/security-task/evidence')
    expect(r.rcloneLog).not.toContain('dev-task-verify-reports/')
    expect(r.drive.state.imagesPublicAtConversion).toBe(true)
    for (const id of ['FOLDER', 'DOC', 'IMG_A', 'PRIVATE_ROOT']) expect(r.drive.isPublic(id)).toBe(false)
    expect(JSON.parse(r.stdout)).toMatchObject({ docId: 'DOC', private: true })
  })

  it('環境變數 DAODAO_VERIFY_REPORT_PRIVATE=1 也會啟用私人模式', async () => {
    const r = await runUpload([], {}, { DAODAO_VERIFY_REPORT_PRIVATE: '1' })
    expect(r.status).toBe(0)
    expect(r.rcloneLog).toContain('daodao-verify-reports-private/security-task/evidence')
    expect(r.drive.isPublic('DOC')).toBe(false)
  })

  it('公開權限撤不掉就以非零結束、不印出文件連結', async () => {
    const r = await runUpload(['--private'], { failDelete: true })
    expect(r.status).not.toBe(0)
    expect(r.stdout).not.toContain('docUrl')
    expect(r.stderr).toContain('不要貼出連結')
    expect(r.stderr).toContain('FOLDER')
  })

  it('Drive 回 rateLimitExceeded 時退避重試，最後仍撤乾淨', async () => {
    const r = await runUpload(['--private'], { rateLimitPermissionCalls: 4 })
    expect(r.status).toBe(0)
    expect(r.drive.state.throttled).toBe(4)
    for (const id of ['FOLDER', 'DOC', 'IMG_A']) expect(r.drive.isPublic(id)).toBe(false)
  })

  it('私人根資料夾已被分享出去時，什麼都不上傳就失敗', async () => {
    const r = await runUpload(['--private'], { rootPublic: true })
    expect(r.status).not.toBe(0)
    expect(r.rcloneLog).not.toMatch(/^copy /m)
    expect(r.drive.state.docCreated).toBe(false)
  })

  it('一般任務預設仍是公開模式（PM 要能用連結開）', async () => {
    const r = await runUpload([])
    expect(r.status).toBe(0)
    expect(r.rcloneLog).toContain('dev-task-verify-reports/security-task/evidence')
    expect(r.drive.isPublic('DOC')).toBe(true)
  })
})
