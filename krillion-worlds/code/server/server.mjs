// krillion-worlds — a standalone localhost for the pack worlds.
// New project, new port (8790); it reads and writes nothing outside this folder.

import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(ROOT, 'public')
const PORT = Number(process.env.PORT || 8790)

const hash = (s) => createHash('sha256').update(String(s)).digest()

const PACKS = {
  movies: {
    title: 'Movies',
    blurb: 'Four reels, one projection booth, no usher.',
    palette: ['#1a0f22', '#3a1230', '#6d1f3f', '#c2456b'],
    labels: ['NOW SHOWING', 'REEL 2', 'THE PROJECTOR', 'MIDNIGHT FEATURE', 'CONCESSION'],
    prompts: [
      { id: 'm1', text: 'Name a movie everyone claims to have seen but hasn\'t.', deep: 'the power of myth', gem: 'The Magnificent Ambersons' },
      { id: 'm2', text: 'Name a sequel better than the film it follows.', deep: 'the road warrior', gem: 'The Color of Money' },
      { id: 'm3', text: 'Name a film that lost money and became a classic.', deep: 'heaven\'s gate', gem: 'The Night of the Hunter' },
      { id: 'm4', text: 'Name a director who disowned their own film.', deep: 'david fincher', gem: 'Piotr Szulkin' },
      { id: 'm5', text: 'Name a movie with a scene filmed in one unbroken take.', deep: 'children of men', gem: 'Russian Ark' },
      { id: 'm6', text: 'Name a film whose ending was changed after test screenings.', deep: 'blade runner', gem: 'The Desperate Hours' },
      { id: 'm7', text: 'Name a movie that invented a piece of technology.', deep: 'the abyss', gem: 'The Holmsey Tarantula' },
    ],
  },
  sports: {
    title: 'Sports',
    blurb: 'Terrace, tunnel, floodlights, mud.',
    palette: ['#0a1f1a', '#12432f', '#1f6b4a', '#4fd1a5'],
    labels: ['FLOODLIGHT', 'TERRACE 4', 'THE TUNNEL', 'EXTRA TIME', 'PIE STAND'],
    prompts: [
      { id: 's1', text: 'Name a sport where you\'re allowed to kick the ball.', deep: 'gaelic football', gem: 'Eton wall game' },
      { id: 's2', text: 'Name a country that has never lost a football match to Brazil.', deep: 'norway', gem: 'Nauru' },
      { id: 's3', text: 'Name a sport played professionally by fewer than 200 people.', deep: 'real tennis', gem: 'Buzkashi' },
      { id: 's4', text: 'Name a rule most fans cannot explain.', deep: 'offside', gem: 'The Mark (Australian rules)' },
      { id: 's5', text: 'Name a stadium older than the sport it hosts.', deep: 'the colosseum', gem: 'Folkestone Racecourse' },
      { id: 's6', text: 'Name a sport that was once an Olympic event and no longer is.', deep: 'tug of war', gem: 'Live pigeon shooting' },
      { id: 's7', text: 'Name a piece of equipment that is banned in its own sport.', deep: 'corked bat', gem: 'The Polara ball' },
    ],
  },
  geography: {
    title: 'Geography',
    blurb: 'A ridge line, a coastline, a border that moves.',
    palette: ['#0a1a2a', '#123a52', '#1f6382', '#7fd4ff'],
    labels: ['RIDGE LINE', 'TREELINE', 'THE PASS', 'SALT FLAT', 'LAST TOWN'],
    prompts: [
      { id: 'g1', text: 'Name a country with no rivers.', deep: 'saudi arabia', gem: 'Bahrain' },
      { id: 'g2', text: 'Name a place where two oceans meet but do not mix.', deep: 'gulf of alaska', gem: 'Skagerrak' },
      { id: 'g3', text: 'Name a capital city that is not the largest city in its country.', deep: 'canberra', gem: 'Ngerulmud' },
      { id: 'g4', text: 'Name a border that is shorter than a football pitch.', deep: 'gibraltar', gem: 'Baarle-Hertog' },
      { id: 'g5', text: 'Name a lake bigger than some countries.', deep: 'lake superior', gem: 'Lake Vostok' },
      { id: 'g6', text: 'Name an island with more than one country on it.', deep: 'borneo', gem: 'Saint Martin' },
      { id: 'g7', text: 'Name a place on Earth you cannot legally visit.', deep: 'svalbard', gem: 'North Sentinel Island' },
    ],
  },
  lexicon: {
    title: 'Lexicon',
    blurb: 'A library, a card catalogue, a word that has no translation.',
    palette: ['#1a1408', '#3a2c10', '#6b5220', '#ffd166'],
    labels: ['CARD CATALOGUE', 'REFERENCE', 'THE STACKS', 'RARE BOOKS', 'MARGINALIA'],
    prompts: [
      { id: 'l1', text: 'Name a word that has no English translation.', deep: 'saudade', gem: 'Gigil' },
      { id: 'l2', text: 'Name a word that English stole and never gave back.', deep: 'schadenfreude', gem: 'Velleity' },
      { id: 'l3', text: 'Name a word whose meaning has reversed over time.', deep: 'nice', gem: 'Egregious' },
      { id: 'l4', text: 'Name a letter that has been removed from the alphabet.', deep: 'thorn', gem: 'Wynn' },
      { id: 'l5', text: 'Name a punctuation mark most people use wrongly.', deep: 'semicolon', gem: 'Interrobang' },
      { id: 'l6', text: 'Name a word that only exists in one language.', deep: 'hygge', gem: 'Kummerspeck' },
      { id: 'l7', text: 'Name a dictionary entry that was invented by mistake.', deep: 'dord', gem: 'Phantomnation' },
    ],
  },
}

const W = {
  segments: [
    { at: 0, label: 'SURFACE', tint: 0 },
    { at: 260, label: 'THE TERRACE', tint: 1 },
    { at: 620, label: 'THE STACKS', tint: 2 },
    { at: 980, label: 'DEEP END', tint: 3 },
  ],
  tiers: [
    { id: 'plankton', name: 'Plankton', score: 10, at: 30 },
    { id: 'schooler', name: 'Schooler', score: 30, at: 160 },
    { id: 'rare', name: 'Rare', score: 60, at: 380 },
    { id: 'deepcut', name: 'Deep Cut', score: 85, at: 700 },
    { id: 'krillion', name: 'One in a Krillion', score: 100, at: 1040 },
  ],
}

function packDeck(id) {
  const p = PACKS[id]
  if (!p) return null
  return { pack: id, title: p.title, blurb: p.blurb, palette: p.palette, labels: p.labels, world: W, prompts: p.prompts }
}

/** Stand-in for Krillion's server-side rarity table: deterministic per answer. */
function grade(prompt, raw) {
  const answer = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9 ]+/g, '')
  if (!answer) return { accepted: false }
  if (answer === prompt.gem.toLowerCase()) return { accepted: true, tier: 'krillion', score: 100, answer: prompt.gem }
  if (answer === prompt.deep.toLowerCase()) return { accepted: true, tier: 'deepcut', score: 85, answer: prompt.deep }
  const h = hash(prompt.id + '|' + answer)
  const bucket = h[0] % 100
  if (bucket < 22) return { accepted: false }
  const tier = bucket < 52 ? 'plankton' : bucket < 78 ? 'schooler' : 'rare'
  const score = { plankton: 10, schooler: 30, rare: 60 }[tier]
  return { accepted: true, tier, score, answer: raw.trim() }
}

const runs = new Map()

const json = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  })
  res.end(JSON.stringify(body))
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const readBody = async (req) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  try { return JSON.parse(raw) } catch { return null }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname

  if (path === '/api/packs') {
    return json(res, 200, {
      packs: Object.entries(PACKS).map(([id, p]) => ({ id, title: p.title, blurb: p.blurb, prompts: p.prompts.length })),
    })
  }

  const packMatch = /^\/api\/packs\/([a-z]+)$/.exec(path)
  if (packMatch) {
    const deck = packDeck(packMatch[1])
    if (!deck) return json(res, 404, { error: 'Unknown pack' })
    return json(res, 200, deck)
  }

  if (path === '/api/submit' && req.method === 'POST') {
    const body = await readBody(req)
    if (!body) return json(res, 400, { error: 'Invalid JSON' })
    const deck = packDeck(body.pack)
    if (!deck) return json(res, 404, { error: 'Unknown pack' })
    const prompt = deck.prompts.find((p) => p.id === body.promptId)
    if (!prompt) return json(res, 404, { error: 'Unknown prompt' })
    if (typeof body.answer !== 'string') return json(res, 400, { error: 'Bad request' })
    const hit = grade(prompt, body.answer)
    if (!hit.accepted) return json(res, 200, { accepted: false })
    return json(res, 200, { ...hit, promptId: prompt.id, quip: hit.tier === 'krillion' ? 'Nobody else has found this one.' : undefined })
  }

  if (path === '/api/run' && req.method === 'POST') {
    const body = await readBody(req)
    const id = createHash('sha256').update(String(Date.now()) + Math.random()).digest('hex').slice(0, 16)
    runs.set(id, { pack: body?.pack || 'movies', score: 0, at: Date.now() })
    return json(res, 200, { runId: id })
  }

  if (path === '/api/archive') {
    return json(res, 200, { days: [] })
  }

  if (path === '/api/unlimited') {
    return json(res, 404, { error: 'Not found' })
  }

  if (path === '/api/unlock' && req.method === 'POST') {
    return json(res, 402, { error: 'Unknown session' })
  }

  if (path === '/api/restore' && req.method === 'POST') {
    return json(res, 400, { error: 'Bad request' })
  }

  if (path.startsWith('/api/')) return json(res, 404, { error: 'Not found' })

  if (path === '/health') {
    return json(res, 200, { ok: true, packs: Object.keys(PACKS).length, port: PORT })
  }

  const file = path === '/' ? 'index.html' : path.slice(1)
  const target = join(PUBLIC, file)
  if (target.startsWith(PUBLIC) && existsSync(target)) {
    const ext = target.slice(target.lastIndexOf('.'))
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' })
    return res.end(readFileSync(target))
  }

  json(res, 404, { error: 'Not found' })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('krillion worlds  http://127.0.0.1:' + PORT)
})
