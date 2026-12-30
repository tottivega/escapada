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

/** Link previews need full addresses, which are only known when Vercel builds the site. */
function previews(): Plugin {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return {
    name: 'previews',
    transformIndexHtml: () =>
      host
        ? Object.entries({
            'og:type': 'website',
            'og:image': `https://${host}/preview.jpg`,
            'og:image:width': '1200',
            'og:image:height': '630',
            'twitter:card': 'summary_large_image',
          }).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } }))
        : [],
  }
}

export default defineConfig({
  plugins: [react(), api(), previews()],
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: { input: ['index.html', 'estado.html'] },
  },
})
