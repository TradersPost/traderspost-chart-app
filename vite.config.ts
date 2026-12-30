import { readFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

/** Where the page may connect to: the API and its streams, which can be on a host beside it. */
export function sourcesOf(api: string): string {
    const { protocol, hostname, host } = new URL(api)
    const isNumber = /^[\d.]+$/.test(hostname)
    const [, ...parent] = hostname.split('.')
    const hosts =
        isNumber || parent.length < 2 ? host : `${host} *.${parent.join('.')}`
    const stream = protocol === 'https:' ? 'wss:' : 'ws:'

    return hosts
        .split(' ')
        .flatMap(one => [`${protocol}//${one}`, `${stream}//${one}`])
        .join(' ')
}

export default defineConfig(({ mode }) => {
    const { VITE_TRADERSPOST_API: api = '' } = loadEnv(mode, process.cwd())

    return {
        plugins: [
            {
                name: 'content-security-policy',
                transformIndexHtml: html =>
                    html.replace('%API_SOURCES%', sourcesOf(api)),
            },
            {
                name: 'notice',
                apply: 'build',
                // Vela and Inter ask for it wherever the app is passed on.
                generateBundle() {
                    this.emitFile({
                        type: 'asset',
                        fileName: 'NOTICE.txt',
                        source: readFileSync('NOTICE'),
                    })
                },
            },
        ],
        // TradersPost sends the person back to this address after the sign-in, so it is always the same.
        server: { host: '127.0.0.1', port: 8899, strictPort: true },
        preview: { host: '127.0.0.1', port: 8899, strictPort: true },
        // The policy of the page allows no font from a data address.
        build: {
            target: 'es2024',
            sourcemap: true,
            assetsInlineLimit: 0,
            chunkSizeWarningLimit: 2_000,
        },
        test: { include: ['test/**/*.test.ts'] },
    }
})
