import { closesPlugin } from '@traderspost/indicators/node'
import { library, traderspost } from '@traderspost/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
    // `closesPlugin` answers `/volatility/VIX` and the like with the daily closes of Cboe, which a page can not get by itself.
    plugins: [react(), library(), traderspost({ port: 8899 }), closesPlugin()],
    build: {
        target: 'es2024',
        sourcemap: true,
        chunkSizeWarningLimit: 2_500,
    },
    test: { include: ['test/**/*.test.{ts,tsx}'] },
})
