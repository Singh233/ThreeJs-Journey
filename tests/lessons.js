import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Every lesson folder (e.g. "15-lights") that has its own package.json.
 * Pass names or prefixes (e.g. "15", "49-portal") to only keep matching lessons.
 */
export function lessons(filters = []) {
    return fs
        .readdirSync(repoRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^\d+-/.test(entry.name))
        .map((entry) => entry.name)
        .filter((name) => fs.existsSync(path.join(repoRoot, name, 'package.json')))
        .filter((name) => filters.length === 0 || filters.some((filter) => name.startsWith(filter)))
        .sort()
}
