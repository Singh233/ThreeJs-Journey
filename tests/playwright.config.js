import { defineConfig } from '@playwright/test'

export default defineConfig({
    testDir: '.',
    testMatch: 'smoke.spec.js',
    outputDir: 'output/test-results',
    timeout: 120_000,
    fullyParallel: true,
    retries: process.env.CI ? 1 : 0,
    workers: process.env.CI ? 2 : undefined,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
        trace: 'off',
        launchOptions: {
            // Use SwiftShader for WebGL on machines without a GPU (CI runners)
            args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
            // Optional: point at an already installed Chromium instead of `npx playwright install chromium`
            executablePath: process.env.CHROMIUM_PATH || undefined
        }
    }
})
