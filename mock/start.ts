// Runs the app against the mock: `npm run demo`. With `--built` it is the app as `npm run build` makes it, for the browser tests.

import { startMock } from '@traderspost/mock'
import { build, createServer, preview } from 'vite'

const { url } = await startMock({ port: Number(process.env.MOCK_PORT ?? 8898) })
process.env.VITE_TRADERSPOST_API = url
if (process.argv.includes('--built')) {
    const outDir = 'dist-mock'
    await build({ build: { outDir }, logLevel: 'warn' })
    await preview({ build: { outDir } })
} else {
    const page = await createServer()
    await page.listen()
}
// Without a symbol, as one in the address wins over the chart that was open last. Written out here: programs that run the app look for it in this file.
console.log(`
  The app runs on invented accounts and prices. Nothing in it is real.

  Open http://127.0.0.1:8899
`)
