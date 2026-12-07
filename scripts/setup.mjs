// =====================================================================
// ONE-TIME SETUP for the whole project (works on Windows, Mac, Linux).
//   Run:   npm run setup        (or:  node scripts/setup.mjs)
//
// It installs everything for BOTH parts:
//   PART 1  website/                   -> npm install
//   PART 2  resume-studio/frontend     -> npm install
//   PART 2  resume-studio/backend      -> Python virtual environment + pip install
// and creates the two small settings files if they do not exist yet.
// =====================================================================
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const step = (n, text) => console.log(`\n\x1b[1m\x1b[34m[${n}]\x1b[0m ${text}`)

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: isWin })
  if (r.status !== 0) {
    console.error(`\n\x1b[31mFailed:\x1b[0m ${cmd} ${args.join(' ')}   (in ${path.relative(root, cwd) || '.'})`)
    process.exit(1)
  }
}
const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: isWin }).status === 0

// ---- checks ----
const nodeMajor = Number(process.versions.node.split('.')[0])
if (nodeMajor < 20) {
  console.error(`Node.js 20 or newer is needed (you have ${process.versions.node}). Install it from https://nodejs.org`)
  process.exit(1)
}
const python = ['python3', 'python', 'py'].find(has)
if (!python) {
  console.error('Python 3.11+ is needed for the Resume Studio backend. Install it from https://www.python.org/downloads/')
  process.exit(1)
}

// ---- PART 1: website ----
step('1/4', 'PART 1  website: installing packages (npm install)')
run('npm', ['install', '--no-audit', '--no-fund'], path.join(root, 'website'))

// ---- PART 2: studio frontend ----
step('2/4', 'PART 2  resume-studio/frontend: installing packages (npm install)')
run('npm', ['install', '--no-audit', '--no-fund'], path.join(root, 'resume-studio', 'frontend'))

// ---- PART 2: studio backend ----
step('3/4', 'PART 2  resume-studio/backend: Python environment + packages')
const backend = path.join(root, 'resume-studio', 'backend')
const venvPython = path.join(backend, '.venv', isWin ? 'Scripts' : 'bin', isWin ? 'python.exe' : 'python')
if (!fs.existsSync(venvPython)) run(python, ['-m', 'venv', '.venv'], backend)
run(venvPython, ['-m', 'pip', 'install', '-r', 'requirements-dev.txt'], backend)

// ---- settings files ----
step('4/4', 'Creating settings files (only if missing)')
const copyIfMissing = (from, to) => {
  if (fs.existsSync(to)) return console.log(`  keep    ${path.relative(root, to)} (already there)`)
  fs.copyFileSync(from, to)
  console.log(`  created ${path.relative(root, to)}`)
}
copyIfMissing(path.join(root, 'website', '.env.example'), path.join(root, 'website', '.env'))
copyIfMissing(path.join(root, 'resume-studio', 'frontend', '.env.local.example'), path.join(root, 'resume-studio', 'frontend', '.env.local'))

console.log(`
\x1b[32mSetup finished.\x1b[0m
Next:   npm run dev      (starts everything)
Then open:  http://localhost:5173   (HR Bridge website)
Read README.md for the full guide.`)
