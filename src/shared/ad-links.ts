/**
 * Every address Ink answers on, in one tracked list.
 *
 * The daily Shorts used a hand-picked list of about forty hostnames. The site
 * now answers on every name in ink-links.txt, and platform captions have a hard
 * length limit (YouTube 5,000 characters, Instagram 2,200), so the full list is
 * split between the clips of one day's queue rather than cut off at the end of
 * a single caption.
 */

/** 100 names on the new inkharbor.dpdns.org zone. */
const HARBOR_HOSTS = [
  'a', 'aa', 'ab', 'ac', 'ae', 'af', 'ag', 'ah',
  'ai', 'aj', 'ak', 'al', 'am', 'an', 'ao', 'ap',
  'aq', 'ar', 'as', 'at', 'au', 'av', 'aw', 'ax',
  'ay', 'az', 'b', 'ba', 'bb', 'bc', 'bd', 'be',
  'bf', 'bg', 'bh', 'bi', 'bj', 'bk', 'bl', 'bm',
  'bn', 'bo', 'bp', 'bq', 'br', 'bs', 'bt', 'bu',
  'bv', 'bw', 'bx', 'by', 'bz', 'c', 'ca', 'cb',
  'cc', 'cd', 'ce', 'cf', 'cg', 'ch', 'ci', 'cj',
  'ck', 'cl', 'cm', 'cn', 'co', 'cp', 'cq', 'cr',
  'cs', 'ct', 'cu', 'cv', 'cw', 'd', 'e', 'f',
  'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n',
  'o', 'p', 'q', 'r', 's', 't', 'u', 'v',
  'w', 'x', 'y', 'z',
]

/** 199 names on the older inkbrowser.dpdns.org zone. */
const BROWSER_HOSTS = [
  'a', 'ab', 'ac', 'ae', 'aha', 'app', 'arc', 'assets',
  'ax', 'ayo', 'az', 'b', 'bok', 'c', 'cache', 'cdn',
  'cub', 'cy', 'd', 'di', 'docs', 'dojo', 'dun', 'e',
  'edge', 'elf', 'ez', 'f', 'fff', 'fig', 'files', 'fu',
  'fyi', 'g', 'games', 'gg', 'go', 'gu', 'h', 'hd',
  'help', 'hmm', 'hub', 'i', 'img', 'ink', 'ink-01', 'ink-02',
  'ink-03', 'ink-04', 'ink-05', 'ink-06', 'ink-07', 'ink-08', 'ink-09', 'ink-10',
  'ink-11', 'ink-12', 'ink-13', 'ink-14', 'ink-15', 'ink-16', 'ink-17', 'ink-18',
  'ink-19', 'ink-20', 'ink-21', 'ink-22', 'ink-23', 'ink-24', 'ink-25', 'ink-26',
  'ink-27', 'ink-28', 'ink-29', 'ink-30', 'ink-31', 'ink-32', 'ink-33', 'ink-34',
  'ink-35', 'ink-36', 'ink-37', 'ink-38', 'ink-39', 'ink-40', 'ink-41', 'ink-42',
  'ink-43', 'ink-44', 'ink-45', 'ink-46', 'ink-47', 'ink-48', 'ink-49', 'ink-50',
  'io', 'j', 'ja', 'jk', 'jolt', 'jot', 'juju', 'k',
  'k1', 'k2', 'k3', 'k4', 'k5', 'ka', 'kb', 'kin',
  'kit', 'kyu', 'l', 'lu', 'lux', 'm', 'm1', 'm2',
  'm3', 'm4', 'm5', 'media', 'mi', 'mojo', 'moxy', 'n',
  'nexo', 'node', 'nova', 'nub', 'ny', 'o', 'odd', 'oof',
  'open', 'orb', 'oz', 'p', 'perk', 'pew', 'play', 'pxy',
  'q', 'qq', 'r', 's', 's1', 's2', 's3', 's4',
  's5', 'static', 'status', 'support', 't', 'talk', 'tug', 'tv',
  'u', 'uv', 'v', 'v1', 'v2', 'v3', 'v4', 'v5',
  'vex', 'vibe', 'vox', 'vp', 'w', 'w1', 'w2', 'w3',
  'w4', 'w5', 'wiz', 'www', 'x', 'xx', 'y', 'yak',
  'yam', 'yay', 'yep', 'yolo', 'yup', 'yy', 'z', 'z1',
  'z2', 'zap', 'zen', 'zing', 'zip', 'zonk', 'zz',
]

export const INK_SUBDOMAIN_LINKS: readonly string[] = [
  ...HARBOR_HOSTS.map((host) => 'https://' + host + '.inkharbor.dpdns.org'),
  ...BROWSER_HOSTS.map((host) => 'https://' + host + '.inkbrowser.dpdns.org'),
]

/**
 * The roots that are not a DDNS subdomain. ink.is-cool.dev is absent because
 * the school filter already blocks it; the two pages.dev backups use the same
 * family a school filter blocks by default.
 */
export const INK_FREE_ROOTS: readonly string[] = [
  'https://ink.runs-on.dev',
  'https://ink.runs-at.dev',
  'https://inkapp.weblet.tech',
  'https://inkgames.us.ci',
  'https://inkgames.cc.cd',
  'https://inkgames.ccwu.cc',
]

/** Every live address an ad may carry. */
export const AD_LINKS: readonly string[] = [...INK_SUBDOMAIN_LINKS, ...INK_FREE_ROOTS]

/** The 0-based part and the number of parts in a day's queue. */
export function linkPartNumber(slot: number, total: number): { index: number; parts: number } {
  const parts = Math.max(1, Math.floor(total))
  const index = ((Math.floor(slot) % parts) + parts) % parts
  return { index, parts }
}

/**
 * One clip's share of the full list. The split is round-robin so every clip
 * carries a mix of both zones, and every link appears in exactly one clip.
 */
export function linkPart(slot: number, total: number): string[] {
  const { index, parts } = linkPartNumber(slot, total)
  return AD_LINKS.filter((_, position) => position % parts === index)
}

/** The heading that sits above a clip's share of the links. */
export function linkPartHeading(slot: number, total: number): string {
  const { index, parts } = linkPartNumber(slot, total)
  return 'UNBLOKCKED GAME WEBSITE URLS — ALL THE LINKS, part ' + (index + 1) + ' of ' + parts + ' (' + AD_LINKS.length + ' links); if one is blocked, try the next one down:'
}
