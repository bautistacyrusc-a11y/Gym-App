/** Starts the local app for the server tests, unless it already runs. */
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

const up = () =>
  fetch('http://localhost:4173/api/me').then(
    (r) => r.status === 401,
    () => false,
  )
export default async function () {
  if (await up()) return
  const app = spawn('npm', ['start'], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 100 && !(await up()); i++) await wait(300)
  return () => void process.kill(-app.pid!, 'SIGTERM')
}
