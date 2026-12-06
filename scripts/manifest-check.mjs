// چک manifest vs import — قانون ۲ قبل از commit/bundle
// برای هر فایل staged، مقصدهای import (نسبی و @/) باید در index/track باشند
import { execSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

const ROOT = process.cwd()
const staged = execSync('git diff --cached --name-only', { encoding: 'utf8' })
  .split('\n').filter(Boolean)
const tracked = new Set(execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean))

const EXT = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '/index.ts', '/index.tsx']
function resolveSpec(spec, fromFile) {
  let base
  if (spec.startsWith('@/')) base = join(ROOT, 'src', spec.slice(2))
  else if (spec.startsWith('.')) base = resolve(dirname(join(ROOT, fromFile)), spec)
  else return null // پکیج npm — خارج از manifest
  for (const e of EXT) {
    const p = base + e
    if (existsSync(p) && (tracked.has(p.slice(ROOT.length + 1).replaceAll('\\', '/')))) return p
    // برای مسیرهایی که با پسوند صریح import شده‌اند (مثل db.ts در تست‌ها)
    if (existsSync(p) && !tracked.has(p.slice(ROOT.length + 1).replaceAll('\\', '/'))) return { missing: p }
  }
  return { missing: base }
}

let fail = 0
for (const f of staged) {
  if (!/\.(ts|tsx|mts)$/.test(f)) continue
  const src = readFileSync(join(ROOT, f), 'utf8')
  const specs = [...src.matchAll(/(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g)].map(m => m[1])
  for (const spec of specs) {
    const r = resolveSpec(spec, f)
    if (r && r.missing) {
      console.error(`✗ ${f} → import '${spec}' در index نیست: ${r.missing}`)
      fail++
    }
  }
}
if (fail > 0) {
  console.error(`manifest-check: ${fail} import مشکل‌دار — commit متوقف شد`)
  process.exit(1)
}
console.log(`manifest-check: ✓ ${staged.length} فایل staged — همهٔ importها در index هستند`)
