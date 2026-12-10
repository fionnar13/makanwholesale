// PostgreSQL پایدار برای جلسهٔ بصری sandbox — مثل run-integration-local ولی persistent و بدون تست
// مصرف: node scripts/pg-keep.mjs  (در پس‌زمینه اجرا می‌شود و زنده می‌ماند)
import { createRequire } from 'node:module'

const require = createRequire('/tmp/pgenv/x.js')
const E = require('embedded-postgres')
const EmbeddedPostgres = E.default ?? E

import { rmSync } from 'node:fs'
rmSync('/tmp/pgdata-keep', { recursive: true, force: true })

const pg = new EmbeddedPostgres({
  databaseDir: '/tmp/pgdata-keep',
  user: 'postgres',
  password: 'postgres',
  port: 5433, // پورت متفاوت تا با اجراهای تست تداخل نکند
  persistent: true,
})

await pg.initialise()
await pg.start()
try {
  await pg.createDatabase('makan_dev')
  console.log('DB_READY postgresql://postgres:postgres@localhost:5433/makan_dev')
} catch {
  console.log('DB_ALREADY_EXISTS postgresql://postgres:postgres@localhost:5433/makan_dev')
}
// زنده نگه‌داشتن پروسه تا وقتی kill شود
setInterval(() => {}, 60_000)
