import { ProxyAgent } from 'undici'

/**
 * Shared outbound HTTP transport. Proxy agents are cached per proxy URL and
 * closed on dispose; an empty proxy URL means a direct connection.
 */
export class HttpTransport {
  private readonly agents = new Map<string, ProxyAgent>()

  dispatcherFor(proxyURL: string): ProxyAgent | undefined {
    const key = proxyURL.trim()
    if (!key) return undefined
    let agent = this.agents.get(key)
    if (!agent) {
      agent = new ProxyAgent(key)
      this.agents.set(key, agent)
    }
    return agent
  }

  async fetch(url: string, init: RequestInit, proxyURL: string): Promise<Response> {
    const dispatcher = this.dispatcherFor(proxyURL)
    const options: Record<string, unknown> = { ...init }
    if (dispatcher) options.dispatcher = dispatcher
    return fetch(url, options as RequestInit)
  }

  async dispose(): Promise<void> {
    const agents = [...this.agents.values()]
    this.agents.clear()
    await Promise.allSettled(agents.map(agent => agent.close()))
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause
    const base = error.name === 'TimeoutError' || error.name === 'AbortError' ? 'request timed out' : error.message
    if (cause instanceof Error && cause.message && !base.includes(cause.message)) return `${base} (${cause.message})`
    return base || error.name
  }
  return String(error)
}
