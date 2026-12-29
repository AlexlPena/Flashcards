import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handle } from './server/account.ts'

export default defineConfig(({ mode }) => {
  // Only Vite's server gets the unprefixed variables. No secrets enter the app bundle.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), {
      name: 'flashcards-local-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.headers.host === 'localhost:5173') res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
          const route = req.url?.split('?')[0]
          if (route !== '/api/library' && route !== '/api/session') return next()
          if (!['localhost:5173', '127.0.0.1:5173'].includes(req.headers.host ?? '')) {
            res.writeHead(403).end()
            return
          }
          try {
            const chunks: Buffer[] = []
            let size = 0
            for await (const chunk of req) {
              size += chunk.length
              if (size > 4_000_000) {
                res.writeHead(413).end()
                return
              }
              chunks.push(chunk)
            }
            const request = new Request('http://' + req.headers.host + route, {
              method: req.method, headers: req.headers as HeadersInit,
              body: size ? Buffer.concat(chunks) : undefined,
            })
            const response = await handle(request, route === '/api/session' ? 'session' : 'library', env)
            response.headers.forEach((value, name) => {
              if (name !== 'set-cookie') res.setHeader(name, value)
            })
            res.setHeader('Set-Cookie', response.headers.getSetCookie())
            res.writeHead(response.status).end(await response.text())
          } catch { res.writeHead(500).end() }
        })
      },
    }],
  }
})
