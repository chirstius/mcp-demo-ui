// Minimal MCP streamable-HTTP client. Hand-rolled (instead of the SDK) so the
// demo can show every HTTP exchange, including gateway rejections.

const PROTOCOL_VERSION = '2025-06-18'

let nextId = 1
let nextTrafficId = 1

function redactAuth (token) {
  if (!token) return null
  return `Bearer ${token.slice(0, 12)}…${token.slice(-6)}`
}

// Response bodies arrive as plain JSON or as an SSE stream of JSON-RPC messages.
async function readBody (res) {
  const text = await res.text()
  const type = res.headers.get('content-type') || ''
  if (type.includes('text/event-stream')) {
    const messages = text.split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => { try { return JSON.parse(line.slice(5).trim()) } catch { return null } })
      .filter(Boolean)
    return { kind: 'sse', raw: text, json: messages.at(-1) ?? null }
  }
  if (!text) return { kind: 'empty', raw: '', json: null }
  try { return { kind: 'json', raw: text, json: JSON.parse(text) } } catch { return { kind: 'text', raw: text, json: null } }
}

export class McpClient {
  constructor (url, onTraffic) {
    this.url = url
    this.onTraffic = onTraffic
    this.sessionId = null
    this.serverInfo = null
  }

  reset () {
    this.sessionId = null
    this.serverInfo = null
  }

  async post (payload, token) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    }
    if (token) headers.Authorization = `Bearer ${token}`
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId

    const started = performance.now()
    const entry = {
      id: nextTrafficId++,
      time: new Date(),
      rpcMethod: payload.method,
      request: { url: this.url, auth: redactAuth(token), sessionId: this.sessionId, body: payload },
    }
    try {
      const res = await fetch(this.url, { method: 'POST', headers, body: JSON.stringify(payload) })
      const body = await readBody(res)
      const sid = res.headers.get('mcp-session-id')
      if (sid) this.sessionId = sid
      Object.assign(entry, { status: res.status, ok: res.ok, durationMs: Math.round(performance.now() - started), response: body })
    } catch (e) {
      Object.assign(entry, { status: 0, ok: false, durationMs: Math.round(performance.now() - started), response: { kind: 'error', raw: String(e), json: null } })
    }
    this.onTraffic?.(entry)
    return entry
  }

  // Returns { ok, entry, result, error } where error is a display-ready message.
  async request (method, params, token) {
    const entry = await this.post({ jsonrpc: '2.0', id: nextId++, method, params }, token)
    const json = entry.response.json
    if (!entry.ok) {
      const msg = json?.error_description || json?.error || json?.message || entry.response.raw || 'Request failed'
      return { ok: false, entry, error: `HTTP ${entry.status || 'network error'}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}` }
    }
    if (json?.error) {
      const { code, message, data } = json.error
      return { ok: false, entry, rpcError: json.error, error: `JSON-RPC ${code}: ${message}${data ? ` (${typeof data === 'string' ? data : JSON.stringify(data)})` : ''}` }
    }
    return { ok: true, entry, result: json?.result }
  }

  async connect (token) {
    this.reset()
    const init = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'mcp-gateway-demo-ui', version: '0.1.0' },
    }, token)
    if (!init.ok) return init
    this.serverInfo = init.result?.serverInfo ?? null
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }, token)
    return init
  }

  listTools (token) {
    return this.request('tools/list', {}, token)
  }

  callTool (name, args, token) {
    return this.request('tools/call', { name, arguments: args }, token)
  }
}
