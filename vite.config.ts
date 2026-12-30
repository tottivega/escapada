import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

/** Runs the serverless functions in api/ during development, as Vercel does in production. */
function api(): Plugin {
  const serve: Connect.NextHandleFunction = async (request, response, next) => {
    const name = request.url?.match(/^\/api\/([a-z-]+)/)?.[1]
    if (!name) return next()
    const { GET } = await import(new URL(`./api/${name}.ts`, import.meta.url).href)
    const answer: Response = await GET()
    response.statusCode = answer.status
    answer.headers.forEach((value, key) => response.setHeader(key, value))
    response.end(Buffer.from(await answer.arrayBuffer()))
  }
  return {
    name: 'api',
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
  }
}

export default defineConfig({
  plugins: [react(), api()],
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: { input: ['index.html', 'estado.html'] },
  },
})
