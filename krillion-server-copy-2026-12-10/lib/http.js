export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  })
}

/** Parse a JSON body the way the live handlers do: empty is {}, garbage is 400. */
export async function readJson(req) {
  const raw = await req.text()
  if (!raw) return { ok: true, value: {} }
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    return { ok: false }
  }
}

export const isStr = (v, max = 128) => typeof v === 'string' && v.length > 0 && v.length <= max
export const RUN_ID_RE = /^[A-Za-z0-9_-]{16,128}$/
