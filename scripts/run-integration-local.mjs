// اجرای کامل integration مثل CI در sandbox — با PostgreSQL embedded (بدون root)
// start pg (postgres/postgres@5432, db=makan_test) → prisma db push → npm run test:integration → stop
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'

const require = createRequire('/tmp/pgenv/x.js')
const E = require('embedded-postgres')
const EmbeddedPostgres = E.default ?? E

const WT = '/tmp/d4rb'
rmSync('/tmp/pgdata', { recursive: true, force: true })

const pg = new EmbeddedPostgres({
  databaseDir: '/tmp/pgdata',
  user: 'postgres',
  password: 'postgres',
  port: 5432,
  persistent: false,
})

console.log('== initialise ==')
await pg.initialise()
console.log('== start ==')
await pg.start()
console.log('== createDatabase makan_test ==')
await pg.createDatabase('makan_test')

const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/makan_test',
  DIRECT_URL: 'postgresql://postgres:postgres@localhost:5432/makan_test',
}

console.log('== prisma db push ==')
const push = spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate'], { cwd: WT, env, stdio: 'inherit' })
if (push.status !== 0) {
  console.error('DB PUSH FAILED, exit', push.status)
  await pg.stop()
  process.exit(1)
}

console.log('== test:integration ==')
const t = spawnSync('npm', ['run', 'test:integration'], { cwd: WT, env, stdio: 'inherit' })
console.log('TEST EXIT CODE:', t.status)

console.log('== stop pg ==')
await pg.stop()
process.exit(t.status ?? 1)
