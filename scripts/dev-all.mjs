// =====================================================================
// START EVERYTHING with one command:   npm run dev     (or: node scripts/dev-all.mjs)
//
//   name        part   what it is                           address
//   website     1      HR Bridge website (Vite + React)     http://localhost:5173
//   mail        1      HR Bridge mail server (Express)      http://localhost:5000
//   studio-web  2      Resume Studio screens (Next.js)      http://localhost:3001
//   studio-api  2      Resume Studio brain (FastAPI)        http://127.0.0.1:8102
//   database    2      PostgreSQL (Docker)                  127.0.0.1:5434
//
// Press Ctrl+C once to stop all of them.
// =====================================================================
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const studio = path.join(root, 'resume-studio')
const venvPython = path.join(studio, 'backend', '.venv', isWin ? 'Scripts' : 'bin', isWin ? 'python.exe' : 'python')

// ---------- checks ----------
if (!fs.existsSync(path.join(root, 'website', 'node_modules')) || !fs.existsSync(venvPython)) {
  console.error('Setup has not been run yet.\nRun this first:   npm run setup')
  process.exit(1)
}

// ---------- database (PART 2 needs PostgreSQL) ----------
const dbUrl = process.env.DATABASE_URL || 'postgresql://dev:dev@127.0.0.1:5434/resume_builder'
if (!process.env.DATABASE_URL) {
  const docker = spawnSync('docker', ['--version'], { stdio: 'ignore', shell: isWin }).status === 0
  if (!docker) {
    console.warn('\x1b[33m! Docker was not found.\x1b[0m The Resume Studio needs PostgreSQL.\n  Either install Docker Desktop, or install PostgreSQL yourself and set DATABASE_URL (see README.md).\n')
  } else {
    console.log('[database] starting PostgreSQL in Docker (first time can take a minute)...')
    spawnSync('docker', ['compose', '-f', path.join(studio, 'docker-compose.yml'), 'up', '-d'], { stdio: 'inherit', shell: isWin })
    for (let i = 0; i < 30; i++) {
      const r = spawnSync('docker', ['inspect', 'resume-builder-db', '--format', '{{.State.Health.Status}}'], { encoding: 'utf8', shell: isWin })
      if (String(r.stdout).trim() === 'healthy') break
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

// ---------- the four programs ----------
const programs = [
  { name: 'website   ', color: 34, cwd: path.join(root, 'website'), cmd: 'npm', args: ['run', 'dev'] },
  { name: 'mail      ', color: 36, cwd: path.join(root, 'website'), cmd: 'node', args: ['--watch', 'server/index.js'] },
  { name: 'studio-web', color: 35, cwd: path.join(studio, 'frontend'), cmd: 'npm', args: ['run', 'dev'] },
  { name: 'studio-api', color: 33, cwd: path.join(studio, 'backend'), cmd: venvPython,
    args: ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8102'], env: { DATABASE_URL: dbUrl } },
]

const children = programs.map((p) => {
  const child = spawn(p.cmd, p.args, { cwd: p.cwd, env: { ...process.env, ...p.env }, shell: isWin })
  const tag = `\x1b[${p.color}m[${p.name}]\x1b[0m `
  const pipe = (stream) => stream.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((line) => console.log(tag + line)))
  pipe(child.stdout)
  pipe(child.stderr)
  child.on('exit', (code) => code && console.log(`${tag}stopped (exit code ${code})`))
  return child
})

console.log(`
\x1b[1mHR Bridge (PART 1) + Resume Studio (PART 2) are starting...\x1b[0m
  Website        http://localhost:5173      <- open this one
  Resume Studio  http://localhost:3001
  Mail server    http://localhost:5000      (emails are saved in website/server/outbox until SMTP is set)
  Studio API     http://127.0.0.1:8102
Press Ctrl+C to stop everything.
`)

const stop = () => {
  children.forEach((c) => {
    if (isWin) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else c.kill('SIGTERM')
  })
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
