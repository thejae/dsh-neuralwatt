import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { API_PREFIX, type AnalyticsRange, type ApiResult } from '../shared/types.ts'
import { ANALYTICS_RANGES } from '../shared/types.ts'

export class HttpError extends Error {
  constructor(message: string, readonly status = 400, readonly code = 'BAD_REQUEST') {
    super(message)
  }
}

export function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

export async function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    size += buffer.byteLength
    if (size > maxBytes) throw new HttpError('Request body too large', 413, 'BODY_TOO_LARGE')
    chunks.push(buffer)
  }
  if (size === 0) return {}
  let parsed: unknown
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw new HttpError('Request body must be valid JSON', 400, 'INVALID_JSON') }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new HttpError('Request body must be a JSON object', 400, 'INVALID_JSON')
  return parsed as Record<string, unknown>
}

export function parseRange(value: string | null): AnalyticsRange {
  return value && (ANALYTICS_RANGES as readonly string[]).includes(value) ? value as AnalyticsRange : '30d'
}

export function parseLocale(value: string | null): string {
  return value && /^[a-zA-Z-]{2,12}$/.test(value) ? value : 'en'
}

export function queryOf(url: string): URLSearchParams {
  const index = url.indexOf('?')
  return new URLSearchParams(index >= 0 ? url.slice(index + 1) : '')
}

export interface RouteHandlers {
  state(query: URLSearchParams): Promise<unknown>
  analytics(query: URLSearchParams): Promise<unknown>
  settings(body: Record<string, unknown>): Promise<unknown>
  accounts(body: Record<string, unknown>): Promise<unknown>
  models(body: Record<string, unknown>): Promise<unknown>
  quota(body: Record<string, unknown>): Promise<unknown>
}

/**
 * Registers the plugin's same-origin JSON API on the Host web server. Routes
 * are exact-path, authenticated by the host's normal session admission, and
 * removed when the plugin disposes.
 */
export function registerServerRoutes(ctx: Context, handlers: RouteHandlers): void {
  ctx.inject(['webServer'], (scope) => {
    const webServer = (scope as unknown as { webServer: { register(route: { kind: 'exact'; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void> }): () => void } }).webServer
    scope.effect(() => {
      const disposes: Array<() => void> = []
      const handle = (name: string, method: 'GET' | 'POST', invoke: (req: IncomingMessage, res: ServerResponse, query: URLSearchParams, body: Record<string, unknown>) => Promise<unknown>) => {
        const path = `${API_PREFIX}/${name}`
        try {
          disposes.push(webServer.register({
            kind: 'exact', path,
            handler: async (req, res) => {
              try {
                if ((req.method ?? 'GET').toUpperCase() !== method) {
                  res.setHeader('allow', method)
                  sendJson(res, 405, { ok: false, error: `Use ${method} for ${path}`, code: 'METHOD_NOT_ALLOWED' } satisfies ApiResult<never>)
                  return
                }
                const url = req.url ?? path
                const query = queryOf(url)
                const body = method === 'POST' ? await readJsonBody(req) : {}
                const value = await invoke(req, res, query, body)
                sendJson(res, 200, { ok: true, value } satisfies ApiResult<unknown>)
              } catch (error) {
                const status = error instanceof HttpError ? error.status : 500
                const code = error instanceof HttpError ? error.code : 'INTERNAL'
                let message = error instanceof Error ? error.message : String(error)
                if (!(error instanceof HttpError)) message = `Neuralwatt: ${message}`
                if (status >= 500) ctx.logger?.warn?.(`dsh-neuralwatt: ${path} failed: ${message}`)
                sendJson(res, status, { ok: false, error: message, code } satisfies ApiResult<never>)
              }
            },
          }))
        } catch (error) {
          ctx.logger?.warn?.(`dsh-neuralwatt: could not register ${path}: ${String(error)}`)
        }
      }
      handle('state', 'GET', (_req, _res, query) => handlers.state(query))
      handle('analytics', 'GET', (_req, _res, query) => handlers.analytics(query))
      handle('settings', 'POST', (_req, _res, _query, body) => handlers.settings(body))
      handle('accounts', 'POST', (_req, _res, _query, body) => handlers.accounts(body))
      handle('models', 'POST', (_req, _res, _query, body) => handlers.models(body))
      handle('quota', 'POST', (_req, _res, _query, body) => handlers.quota(body))
      return () => { for (const dispose of disposes.splice(0)) { try { dispose() } catch { /* already gone */ } } }
    })
  })
}
