// Vite dev and preview only. Keep the normal proxy error and show the recovery
// command once per outage, even when the catalog fires several requests.
export const proxy = {
  '/api/': {
    target: 'http://127.0.0.1:8090',
    configure(server) {
      let offline = false
      server.on('error', error => {
        if (error.code !== 'ECONNREFUSED' || offline) return
        offline = true
        console.warn('ByteBay gateway unavailable on port 8090. Start Docker Desktop, run npm run dev:up in a second terminal, then refresh.')
      })
      server.on('proxyRes', () => { offline = false })
    },
  },
}
