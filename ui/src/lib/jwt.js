// Decode (not verify) a JWT for display. Verification is the gateway's job.
export function decodeJwt (token) {
  const parts = token?.split('.')
  if (!parts || parts.length !== 3) return null
  const decode = (part) => {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes))
  }
  try {
    return { header: decode(parts[0]), payload: decode(parts[1]) }
  } catch {
    return null
  }
}
