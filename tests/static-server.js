import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.map': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.wasm': 'application/wasm',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ktx2': 'image/ktx2'
}

/**
 * Minimal static file server for a built lesson (its dist/ folder) on a random local port.
 */
export function serveDirectory(root) {
    const server = http.createServer((request, response) => {
        let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
        if (pathname.endsWith('/')) pathname += 'index.html'

        const file = path.join(root, pathname)
        const exists = file.startsWith(root) && fs.existsSync(file) && !fs.statSync(file).isDirectory()

        // Browsers ask for a favicon on their own, the lessons don't have one
        if (!exists && pathname === '/favicon.ico') {
            response.writeHead(204)
            response.end()
            return
        }

        if (!exists) {
            response.writeHead(404)
            response.end('Not found')
            return
        }

        response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream' })
        fs.createReadStream(file).pipe(response)
    })

    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            resolve({
                url: `http://127.0.0.1:${server.address().port}/`,
                close: () => new Promise((done) => server.close(done))
            })
        })
    })
}
