import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createServer } from 'vite'

// Keep the generated installer and service credentials in the setup process.
const setup = spawnSync(process.execPath, ['backend/services/commerce/db/local.js', 'up'], { stdio: 'inherit' })
if (setup.status !== 0) process.exit(setup.status ?? 1)

for (const key of Object.keys(process.env)) {
  if (key.startsWith('BAKONG_') || key.startsWith('MAIL_') || key === 'AUTH_DATA_KEY') delete process.env[key]
}
const servers = []
try {
  for (const [app, port] of [['web', 5173], ['admin', 5174]]) {
    const server = await createServer({
      root: resolve(app),
      server: { host: '127.0.0.1', port, strictPort: true },
    })
    servers.push(server)
    await server.listen()
    console.log(app + ' ready')
    server.printUrls()
  }
  console.log('Ctrl+C stops both UIs. Run npm run dev:stop to stop the local containers.')
} catch (error) {
  await Promise.all(servers.map(server => server.close()))
  console.error(error.message)
  console.error('If Vite is already running, refresh it or stop it with Ctrl+C before restarting.')
  process.exitCode = 1
}
