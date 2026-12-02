// Run a task in every lesson folder, a few at a time.
//
//   node scripts/lessons.mjs install [lesson...]   npm ci
//   node scripts/lessons.mjs build   [lesson...]   npm ci + npm run build
//   node scripts/lessons.mjs audit   [lesson...]   npm audit --audit-level=high
//
// Lessons can be given as full names or prefixes ("15", "49-portal").
import { spawn } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { lessons, repoRoot } from '../lessons.js'

const tasks = {
    install: [['npm', 'ci', '--no-audit', '--no-fund']],
    build: [['npm', 'ci', '--no-audit', '--no-fund'], ['npm', 'run', 'build']],
    audit: [['npm', 'audit', '--audit-level=high']]
}

const [taskName, ...filters] = process.argv.slice(2)
const steps = tasks[taskName]
if (!steps) {
    console.error(`Usage: node scripts/lessons.mjs <${Object.keys(tasks).join('|')}> [lesson...]`)
    process.exit(1)
}

const selected = lessons(filters)
if (selected.length === 0) {
    console.error(`No lesson matches: ${filters.join(', ')}`)
    process.exit(1)
}

const concurrency = Number(process.env.LESSONS_CONCURRENCY) || Math.min(4, os.availableParallelism())

function run(cwd, [command, ...args]) {
    return new Promise((resolve) => {
        const child = spawn(command, args, { cwd, shell: process.platform === 'win32' })
        let output = ''
        child.stdout.on('data', (chunk) => (output += chunk))
        child.stderr.on('data', (chunk) => (output += chunk))
        child.on('close', (code) => resolve({ code, output }))
    })
}

const failures = []
const queue = [...selected]

async function worker() {
    for (let lesson = queue.shift(); lesson; lesson = queue.shift()) {
        const started = Date.now()
        for (const step of steps) {
            const { code, output } = await run(path.join(repoRoot, lesson), step)
            if (code !== 0) {
                failures.push({ lesson, step: step.join(' '), output })
                console.log(`✗ ${lesson} (${step.join(' ')} failed)`)
                break
            }
        }
        if (!failures.some((failure) => failure.lesson === lesson)) {
            console.log(`✓ ${lesson} (${((Date.now() - started) / 1000).toFixed(1)}s)`)
        }
    }
}

await Promise.all(Array.from({ length: concurrency }, worker))

for (const { lesson, step, output } of failures) {
    console.log(`\n──── ${lesson}: ${step} ────\n${output.trim()}`)
}
console.log(`\n${taskName}: ${selected.length - failures.length}/${selected.length} lessons passed`)
process.exit(failures.length ? 1 : 0)
