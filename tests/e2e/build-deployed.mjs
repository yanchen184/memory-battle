import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// 從 git 匯出最後一次成功部署的版本，建置時連到本機 server。
const COMMIT = 'ec62b21'
const dir = 'dist/deployed'
const vite = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin/vite.js')

rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
execFileSync('git', ['archive', '--format=tar', '-o', `${dir}/source.tar`, COMMIT])
execFileSync('tar', ['-xf', 'source.tar'], { cwd: dir })
execFileSync(process.execPath, [vite, 'build'], {
  cwd: dir,
  stdio: 'inherit',
  env: { ...process.env, VITE_WS_URL: 'ws://localhost:3102' },
})
