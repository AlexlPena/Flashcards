import { randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from 'jose'
import { parseBackup } from '../src/model.ts'
import { privateStore, type LibraryStore } from './storage.ts'

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const sessionSeconds = 7 * 24 * 60 * 60
const sessionIssuer = 'flashcards'
const googleIssuers = ['https://accounts.google.com', 'accounts.google.com']

export async function googleIdentity(credential: string, clientId: string) {
  const { payload } = await jwtVerify(credential, keys, {
    issuer: googleIssuers, audience: clientId, algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'iat', 'nonce'], maxTokenAge: '10m', clockTolerance: 10,
  })
  return payload
}

type Account = {
  email: string
  sub: string
  clientId: string
  secret: string
  origin: string
  store: LibraryStore
  identify: (token: string, clientId: string) => Promise<JWTPayload>
}

function json(status: number, data: unknown = {}) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  } })
}

function readCookie(request: Request, name: string) {
  const prefix = name + '='
  return request.headers.get('cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length)
}

async function readJson(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) return null
  const text = await request.text()
  if (Buffer.byteLength(text) > limit) return null
  try { return JSON.parse(text) } catch { return null }
}

export function accountApi(config: Account) {
  const { email, sub, clientId, origin, store, identify } = config
  const signingKey = new TextEncoder().encode(config.secret)
  const secure = origin.startsWith('https://')
  const prefix = secure ? '__Host-flashcards-' : 'flashcards-'
  const session = prefix + 'session'
  const challenge = prefix + 'nonce'

  function cookie(response: Response, name: string, value: string, seconds: number) {
    response.headers.append('Set-Cookie', name + '=' + value +
      '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + seconds + (secure ? '; Secure' : ''))
    return response
  }

  async function signedIn(request: Request) {
    const token = readCookie(request, session)
    if (!token) return false
    try {
      const { payload } = await jwtVerify(token, signingKey, {
        algorithms: ['HS256'], issuer: sessionIssuer, audience: clientId, subject: sub,
        requiredClaims: ['exp', 'iat'],
      })
      return payload.email === email
    } catch { return false }
  }

  async function login(request: Request) {
    const nonce = readCookie(request, challenge)
    const body = await readJson(request, 16384)
    if (!nonce || typeof body?.credential !== 'string') return json(401)
    let identity: JWTPayload
    try { identity = await identify(body.credential, clientId) } catch { return json(401) }
    if (identity.nonce !== nonce) return json(401)
    if (identity.sub !== sub || identity.email_verified !== true ||
      typeof identity.email !== 'string' || identity.email.toLowerCase() !== email) return json(403)

    const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt().setIssuer(sessionIssuer).setSubject(sub).setAudience(clientId)
      .setExpirationTime(Math.floor(Date.now() / 1000) + sessionSeconds).sign(signingKey)
    const response = cookie(json(200, { authenticated: true, email }), challenge, '', 0)
    return cookie(response, session, token, sessionSeconds)
  }

  return async (request: Request, route: 'session' | 'library') => {
    const method = request.method
    const source = request.headers.get('origin')
    if ((source || method !== 'GET') && source !== origin) return json(403)
    if (request.headers.get('sec-fetch-site') === 'cross-site') return json(403)
    if (['POST', 'PUT'].includes(method) &&
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json(415)

    if (route === 'session') {
      if (method === 'DELETE') return cookie(json(200, { authenticated: false }), session, '', 0)
      if (method === 'POST') return login(request)
      if (method !== 'GET') return json(405)
      if (await signedIn(request)) return json(200, { authenticated: true, email })
      const previous = readCookie(request, challenge)
      if (previous && /^[a-zA-Z0-9_-]{43}$/.test(previous)) {
        return json(200, { authenticated: false, clientId, nonce: previous })
      }
      const nonce = randomBytes(32).toString('base64url')
      return cookie(json(200, { authenticated: false, clientId, nonce }), challenge, nonce, 600)
    }

    if (!await signedIn(request)) return json(401)
    if (method === 'GET') return json(200, await store.read())
    if (method !== 'PUT') return json(405)
    const body = await readJson(request, 4_000_000)
    if (!body || (body.version !== null && (typeof body.version !== 'string'
      || !/^"[a-zA-Z0-9_-]{1,128}"$/.test(body.version)))) return json(400)
    let library
    try { library = parseBackup(JSON.stringify(body.library)) } catch { return json(400) }
    const version = await store.write(library, body.version)
    return version ? json(200, { version }) : json(409)
  }
}

export async function handle(request: Request, route: 'session' | 'library', env = process.env) {
  const email = env.FLASHCARDS_OWNER_EMAIL?.trim().toLowerCase()
  const sub = env.FLASHCARDS_OWNER_SUB?.trim()
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const secret = env.SESSION_SECRET?.trim()
  const token = env.BLOB_READ_WRITE_TOKEN?.trim()
  if (!email || !sub || !clientId || !secret || secret.length < 32 || !token) {
    return json(503, { error: 'configuration' })
  }
  const url = new URL(request.url)
  const local = !env.VERCEL && ['127.0.0.1:5173', 'localhost:5173'].includes(url.host)
  const origin = local ? url.origin : 'https://flashcards-rouge-omega.vercel.app'
  try {
    return await accountApi({
      email, sub, clientId, secret, origin, store: privateStore(token, sub), identify: googleIdentity,
    })(request, route)
  } catch {
    // Do not include credentials, library content or provider errors in responses.
    return json(503, { error: 'unavailable' })
  }
}
