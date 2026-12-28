/**
 * Runs the built app with its Worker and a local database on http://localhost:4173.
 * Google is replaced by a small page on port 4174 that signs anyone in, so no real account is needed.
 * Nothing here is part of a deploy.
 */
import { spawn } from 'node:child_process'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { createServer } from 'node:http'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const kid = 'local'
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const now = () => Math.floor(Date.now() / 1000)

function sign(claims: object) {
  const body = `${b64({ alg: 'RS256', kid })}.${b64(claims)}`
  return `${body}.${createSign('RSA-SHA256').update(body).sign(privateKey, 'base64url')}`
}

const google = createServer((req, res) => {
  const url = new URL(req.url!, 'http://127.0.0.1:4174')
  const q = (k: string) => url.searchParams.get(k) ?? ''
  if (url.pathname === '/certs') {
    res.setHeader('content-type', 'application/json')
    return res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }] }))
  }
  // Tests may change single claims to show that a wrong token is refused.
  if (url.pathname === '/token' || q('email')) {
    const email = q('email')
    const token = sign({
      iss: 'https://accounts.google.com',
      aud: q('client_id'),
      sub: createHash('sha256').update(email).digest('hex').slice(0, 21),
      email,
      email_verified: true,
      nonce: q('nonce'),
      iat: now(),
      exp: now() + 3600,
      ...(JSON.parse(q('claims') || '{}') as object),
    })
    if (url.pathname === '/token') return res.end(token)
    res.setHeader('content-type', 'text/html')
    return res.end(
      `<form method="post" action="${escape(q('redirect_uri'))}"><input type="hidden" name="state" value="${escape(q('state'))}"><input type="hidden" name="id_token" value="${token}"></form><script>document.forms[0].submit()</script>`,
    )
  }
  res.setHeader('content-type', 'text/html')
  const hidden = [...url.searchParams].map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join('')
  res.end(
    `<!doctype html><meta name="viewport" content="width=device-width"><title>Local sign-in</title><h1>Local sign-in</h1><p>Stands in for Google on this computer. Any address works.</p><form><label>Test email <input name="email" type="email" required></label>${hidden}<button>Continue</button></form><form method="post" action="${escape(q('redirect_uri'))}"><input type="hidden" name="state" value="${escape(q('state'))}"><input type="hidden" name="error" value="access_denied"><button>Cancel</button></form>`,
  )
})
google.listen(4174, '127.0.0.1')

const worker = spawn(
  process.execPath,
  ['node_modules/wrangler/bin/wrangler.js', 'dev', '--env', 'local', '--port', '4173', '--show-interactive-dev-session=false'],
  {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  },
)
worker.on('exit', (code) => process.exit(code ?? 0))
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.on(s, () => {
    worker.kill(s)
    google.close()
  })
