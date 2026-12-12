// Completion receipts: the exact token the live server issues.
//
// shape: base64url(json) + '.' + base64url(HMAC-SHA256(json))
// json:  {v:2,scope,game,version,round,playerId,runId,score,issuedAt}
// observed live 2026-11-24 on /api/submit.
//
// TTL 2h and a 5 minute future-skew window match the client constants
// COMPLETION_RECEIPT_TTL_MS (7200000) / COMPLETION_RECEIPT_FUTURE_SKEW_MS (300000).

import { createHmac, timingSafeEqual } from 'node:crypto';

export const RECEIPT_TTL_MS = 7200000;
export const RECEIPT_FUTURE_SKEW_MS = 300000;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (secret, data) => b64url(createHmac('sha256', secret).update(data).digest());

export function mintReceipt(fields, secret, now = Date.now()) {
  const payload = {
    v: 2,
    scope: fields.scope,
    game: fields.game,
    version: fields.version,
    round: fields.round,
    playerId: fields.playerId,
    runId: fields.runId,
    score: fields.score,
    issuedAt: now,
  };
  const body = b64url(JSON.stringify(payload));
  return body + '.' + sign(secret, body);
}

export function readReceipt(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return { ok: false, error: 'Bad receipt' };
  const cut = token.lastIndexOf('.');
  if (cut <= 0) return { ok: false, error: 'Bad receipt' };
  const body = token.slice(0, cut);
  const mac = token.slice(cut + 1);
  const expected = sign(secret, body);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, error: 'Bad signature' };

  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); }
  catch { return { ok: false, error: 'Bad payload' }; }
  if (!payload || payload.v !== 2) return { ok: false, error: 'Bad version' };

  const issued = Number(payload.issuedAt);
  if (!Number.isFinite(issued)) return { ok: false, error: 'Bad timestamp' };
  if (issued - now > RECEIPT_FUTURE_SKEW_MS) return { ok: false, error: 'Receipt from the future' };
  if (now - issued > RECEIPT_TTL_MS) return { ok: false, error: 'Receipt expired' };

  return { ok: true, payload };
}

export function receiptRoundFor(promptId) {
  const m = /^p([1-9]\d?)$/.exec(String(promptId || ''));
  return m ? 'r' + m[1] : null;
}
