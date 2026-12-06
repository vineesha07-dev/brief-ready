/// <reference types="vitest" />
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Local development only: serves /api/analyze from api/analyze.ts, like Vercel does in production. */
function devApi(): Plugin {
  return {
    name: 'briefready-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/analyze', async (req: IncomingMessage, res: ServerResponse) => {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const body = Buffer.concat(chunks).toString('utf8')
        const mod = await server.ssrLoadModule('/api/analyze.ts')
        const r = res as ServerResponse & { status: (c: number) => typeof r; json: (b: unknown) => void }
        r.status = (c: number) => {
          res.statusCode = c
          return r
        }
        r.json = (b: unknown) => {
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(b))
        }
        await mod.default({ method: req.method, body, headers: req.headers, socket: req.socket }, r)
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Make ANTHROPIC_API_KEY from .env.local available to the dev API (never sent to the browser).
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  return {
    plugins: [react(), devApi()],
    test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  }
})
