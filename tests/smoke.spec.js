// Smoke test for every lesson: load its production build in Chromium and check that
//   - there are no page errors, console errors, three.js warnings or failed requests
//   - the WebGL canvas actually shows something (it is not a single flat color)
//
// Build the lessons first: npm run build-lessons
import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { PNG } from 'pngjs'
import { lessons, repoRoot } from './lessons.js'
import { serveDirectory } from './static-server.js'

const screenshotsDirectory = path.join(import.meta.dirname, 'output', 'screenshots')

// Share of canvas pixels that must differ from its most common color
const MIN_DETAIL_RATIO = 0.0002

// three.js warnings that come from inside a library (not lesson code), per dependency
const libraryWarnings = {
    // @react-three/fiber 9 still creates a THREE.Clock internally for `state.clock`
    '@react-three/fiber': [/^THREE\.Clock: This module has been deprecated/]
}

function allowedWarnings(lesson) {
    const { dependencies = {}, devDependencies = {} } = JSON.parse(fs.readFileSync(path.join(repoRoot, lesson, 'package.json'), 'utf8'))
    return Object.entries(libraryWarnings)
        .filter(([dependency]) => dependency in dependencies || dependency in devDependencies)
        .flatMap(([, patterns]) => patterns)
}

function canvasDetailRatio(png) {
    const { data, width, height } = PNG.sync.read(png)
    const counts = new Map()
    for (let i = 0; i < data.length; i += 4) {
        const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
        counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
    const [r, g, b] = [(background >> 16) & 255, (background >> 8) & 255, background & 255]

    let different = 0
    for (let i = 0; i < data.length; i += 4) {
        if (Math.max(Math.abs(data[i] - r), Math.abs(data[i + 1] - g), Math.abs(data[i + 2] - b)) > 4) different++
    }
    return different / (width * height)
}

for (const lesson of lessons(process.env.LESSONS ? process.env.LESSONS.split(',') : [])) {
    test(lesson, async ({ page }, testInfo) => {
        const dist = path.join(repoRoot, lesson, 'dist')
        expect(fs.existsSync(path.join(dist, 'index.html')), `${lesson} is not built, run "npm run build-lessons" first`).toBe(true)

        const problems = []
        const ignoredWarnings = allowedWarnings(lesson)
        page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
        page.on('console', (message) => {
            const text = message.text()
            if (message.type() === 'error') problems.push(`console error: ${text} (${message.location().url})`)
            // three.js reports removed / deprecated APIs as warnings, treat them as failures
            if (message.type() === 'warning' && /\bTHREE\./.test(text) && !ignoredWarnings.some((pattern) => pattern.test(text))) {
                problems.push(`three.js warning: ${text}`)
            }
        })
        page.on('requestfailed', (request) => problems.push(`request failed: ${request.url()} (${request.failure()?.errorText})`))
        page.on('response', (response) => {
            if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`)
        })

        const server = await serveDirectory(dist)
        try {
            await page.goto(server.url, { waitUntil: 'load' })
            // If the lesson crashed before showing a canvas, report why instead of just "not visible"
            await expect(page.locator('canvas').first()).toBeVisible().catch((error) => {
                if (problems.length) error.message += `\n\nErrors while loading the lesson:\n${problems.join('\n')}`
                throw error
            })
            // Bounded: some workers (e.g. drei's <Text>) keep a blob: request open forever
            await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
            // Let models / textures finish decoding and a few frames render
            await page.waitForTimeout(2000)

            fs.mkdirSync(screenshotsDirectory, { recursive: true })
            const pageScreenshot = await page.screenshot({ path: path.join(screenshotsDirectory, `${lesson}.png`) })
            await testInfo.attach('screenshot', { body: pageScreenshot, contentType: 'image/png' })

            expect(problems, 'errors while loading the lesson').toEqual([])

            // Hide debug panels, HTML overlays and helper canvases so only the WebGL output is measured
            const hasCanvas = await page.evaluate(() => {
                const canvases = [...document.querySelectorAll('canvas')]
                if (canvases.length === 0) return false
                const main = canvases.reduce((a, b) => (b.clientWidth * b.clientHeight > a.clientWidth * a.clientHeight ? b : a))
                main.dataset.smokeMain = ''
                const style = document.createElement('style')
                style.textContent = '* { visibility: hidden !important } canvas[data-smoke-main] { visibility: visible !important }'
                document.head.append(style)
                return true
            })
            expect(hasCanvas, 'the canvas disappeared after loading').toBe(true)

            const ratio = canvasDetailRatio(await page.locator('canvas[data-smoke-main]').screenshot())
            testInfo.annotations.push({ type: 'canvas detail', description: `${(ratio * 100).toFixed(2)}% of pixels` })
            expect(ratio, 'the canvas looks blank').toBeGreaterThan(MIN_DETAIL_RATIO)
        } finally {
            await server.close()
        }
    })
}
