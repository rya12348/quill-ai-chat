// Checks the engine against the behaviour the live deployment shows.
//   node test.mjs            (expects the engine on 127.0.0.1:8792)

const BASE = process.env.BASE || 'http://127.0.0.1:8792'
let pass = 0
let fail = 0

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS  ' + name) }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  -> ' + detail : '')) }
}

const post = async (path, body) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  let json = null
  try { json = await r.json() } catch {}
  return { status: r.status, body: json }
}

const health = await (await fetch(BASE + '/api/health')).json()
ok('health answers', health.ok === true)
ok('deck is the 2026-11-24 sheet', health.date === '2026-11-24')
ok('seven prompts', health.prompts === 7)
ok('383,479 accepted answers', health.answers === 383479)
ok('resets at midnight ET', health.resetsAt === '2026-11-25T05:00:00.000Z')

const base = { playerId: 'local', runId: 'run_0123456789abcdef', date: health.date, promptId: 'p1' }

const gem = await post('/api/submit', { ...base, answer: 'Eton wall game' })
ok('gem accepted', gem.body?.accepted === true)
ok('gem is a krillion', gem.body?.tier === 'krillion')
ok('gem scores 100', gem.body?.score === 100)
ok('gem carries a quip', typeof gem.body?.quip === 'string')
ok('receipt is two base64url parts', typeof gem.body?.receipt === 'string' && gem.body.receipt.split('.').length === 2)

const payload = JSON.parse(Buffer.from(gem.body.receipt.split('.')[0], 'base64url').toString('utf8'))
ok('receipt has v2 payload', payload.v === 2)
ok('receipt names the day', payload.game === 132 && payload.version === '2026-11-24')
ok('receipt names the round', payload.round === 'r1')
ok('receipt carries the score', payload.score === 100)

const verify = await post('/api/submit/verify', { receipt: gem.body.receipt })
ok('engine verifies its own receipt', verify.status === 200 && verify.body?.ok === true)

const tampered = gem.body.receipt.slice(0, -2) + 'xx'
const bad = await post('/api/submit/verify', { receipt: tampered })
ok('tampered receipt is refused', bad.status === 400 && bad.body?.ok === false, JSON.stringify(bad.body))

const miss = await post('/api/submit', { ...base, answer: 'zzzz not a sport' })
ok('a miss is 200 with accepted:false', miss.status === 200 && miss.body?.accepted === false)
ok('a miss still mints a receipt', typeof miss.body?.receipt === 'string')
ok('a miss scores nothing', miss.body?.score === undefined)

const wrongDay = await post('/api/submit', { ...base, date: '2020-01-01', answer: 'x' })
ok('closed day is 403', wrongDay.status === 403)
ok('closed day says so', wrongDay.body?.error === 'That puzzle is not open for play')

const noPrompt = await post('/api/submit', { ...base, promptId: 'zz', answer: 'x' })
ok('unknown puzzle is 404', noPrompt.status === 404 && noPrompt.body?.error === 'Unknown puzzle')

const badRun = await post('/api/submit', { ...base, runId: 'short', answer: 'x' })
ok('short run id is 400', badRun.status === 400 && badRun.body?.error === 'Bad request')

const badPlayer = await post('/api/submit', { ...base, playerId: '', answer: 'x' })
ok('empty player is 400', badPlayer.status === 400)

const badJson = await post('/api/submit', '{not json')
ok('garbage body is 400 Invalid JSON', badJson.status === 400 && badJson.body?.error === 'Invalid JSON')

const nonString = await post('/api/submit', { ...base, answer: 42 })
ok('non-string answer is 400', nonString.status === 400)

const tiers = await (await fetch(BASE + '/api/tiers')).json()
ok('six tiers', tiers.tiers?.length === 6)
ok('scores are 10/15/30/60/85/100', tiers.tiers.map((t) => t.score).join(',') === '10,15,30,60,85,100')
ok('max day score is 700', tiers.maxDayScore === 700)

console.log('')
console.log(pass + '/' + (pass + fail) + ' checks pass')
if (fail) process.exitCode = 1
