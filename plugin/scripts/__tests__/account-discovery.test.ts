import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')
const registry = 'plugin/skills/test-acceptance/references/actors.json'
const actors = JSON.parse(read(registry)).actors as { key: string; audience: string; email: string; expectedRoles: string[] }[]

describe('DEV 驗收帳號入口', () => {
  it('在安裝版缺名錄時提供可直接讀取的 main 路徑', () => {
    expect(read('AGENTS.md')).toContain('git show origin/main:' + registry)
  })
  it.each(['develop', 'test-acceptance', 'verify-deploy'])('%s 能直接定位正式名錄', skill => {
    const file = 'plugin/skills/' + skill + '/SKILL.md'
    const links = [...read(file).matchAll(/\]\(([^)]+actors\.json)\)/g)]
    expect(links.some(m => resolve(root, file, '..', m[1]) === resolve(root, registry))).toBe(true)
  })
  it('依 key 查到唯一的 PM 身分，避免依文件順序把管理員當學員', () => {
    const guide = read('plugin/skills/test-acceptance/references/environment.md')
    for (const [key, role] of [['pm-user', 'User'], ['pm-admin', 'Admin']]) {
      const matches = actors.filter(a => a.key === key)
      expect(matches).toHaveLength(1)
      expect(matches[0]).toMatchObject({ audience: 'pm', expectedRoles: [role] })
      const row = guide.split('\n').find(line => line.startsWith('|') && line.includes('`' + key + '`'))
      expect(row).toContain(matches[0].email)
    }
  })
})
