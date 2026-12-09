/**
 * GeoWeb: a real website, no address bar, and a pin on the map.
 *
 * The round is a real site opened through Ink's capability proxy, so its own
 * language, currency and local news are on screen and the visitor can click
 * around it. The site's address never reaches Ink's URL: a proxy session is
 * created for it and the frame carries only the opaque capability.
 *
 * A guess is a point on the map. The points fall with the distance to the city
 * the site is made in, GeoGuessr's own curve, so a near miss still scores and a
 * wild guess does not.
 */

export type GeoPoint = { lat: number; lng: number }

export type GeoSite = {
  id: string
  /** The site's own name, shown only after the answer. */
  name: string
  /** The real address. It travels inside a proxy session, never in Ink's URL. */
  url: string
  /** ISO code of the country the site is made in. */
  country: string
  /** The city the newsroom sits in, shown with the answer. */
  city: string
  lat: number
  lng: number
  /** The clue this site teaches, shown with the answer. */
  note: string
}

export const GEO_SITES: GeoSite[] = [
  { id: 'bbc', name: 'BBC', url: 'https://www.bbc.co.uk/', country: 'GB', city: 'London', lat: 51.51, lng: -0.13, note: 'A .co.uk address, British spelling and UK radio listings.' },
  { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/', country: 'GB', city: 'London', lat: 51.53, lng: -0.12, note: 'British politics, the NHS and prices in pounds.' },
  { id: 'lemonde', name: 'Le Monde', url: 'https://www.lemonde.fr/', country: 'FR', city: 'Paris', lat: 48.86, lng: 2.35, note: 'French headlines, prices in euros and the .fr address.' },
  { id: 'spiegel', name: 'Der Spiegel', url: 'https://www.spiegel.de/', country: 'DE', city: 'Hamburg', lat: 53.55, lng: 9.99, note: 'German compound words, the Bundestag and .de.' },
  { id: 'elpais', name: 'El País', url: 'https://elpais.com/', country: 'ES', city: 'Madrid', lat: 40.42, lng: -3.7, note: 'Spanish from Madrid, with football and .es links.' },
  { id: 'corriere', name: 'Corriere della Sera', url: 'https://www.corriere.it/', country: 'IT', city: 'Milan', lat: 45.46, lng: 9.19, note: 'Italian headlines from Milan and a .it address.' },
  { id: 'nos', name: 'NOS', url: 'https://nos.nl/', country: 'NL', city: 'Hilversum', lat: 52.22, lng: 5.18, note: 'Dutch news from Hilversum, with .nl links and euro prices.' },
  { id: 'aftonbladet', name: 'Aftonbladet', url: 'https://www.aftonbladet.se/', country: 'SE', city: 'Stockholm', lat: 59.33, lng: 18.07, note: 'Swedish tabloid news and prices in kronor.' },
  { id: 'vg', name: 'VG', url: 'https://www.vg.no/', country: 'NO', city: 'Oslo', lat: 59.91, lng: 10.75, note: 'Norwegian headlines and the .no address.' },
  { id: 'dr', name: 'DR', url: 'https://www.dr.dk/', country: 'DK', city: 'Copenhagen', lat: 55.68, lng: 12.57, note: 'Danish public service news, television and .dk.' },
  { id: 'yle', name: 'Yle', url: 'https://yle.fi/', country: 'FI', city: 'Helsinki', lat: 60.17, lng: 24.94, note: 'Finnish news from Helsinki, with .fi links.' },
  { id: 'onet', name: 'Onet', url: 'https://www.onet.pl/', country: 'PL', city: 'Warsaw', lat: 52.23, lng: 21.01, note: 'Polish portal with złoty prices and .pl.' },
  { id: 'yahoojp', name: 'Yahoo! Japan', url: 'https://www.yahoo.co.jp/', country: 'JP', city: 'Tokyo', lat: 35.68, lng: 139.69, note: 'Japanese headlines in kanji, with .co.jp links.' },
  { id: 'nhk', name: 'NHK', url: 'https://www3.nhk.or.jp/', country: 'JP', city: 'Tokyo', lat: 35.68, lng: 139.69, note: 'Japanese public broadcaster, news in Japanese.' },
  { id: 'naver', name: 'Naver', url: 'https://www.naver.com/', country: 'KR', city: 'Seongnam', lat: 37.42, lng: 127.13, note: 'Korean search portal, the country of hangul and won.' },
  { id: 'baidu', name: 'Baidu', url: 'https://www.baidu.com/', country: 'CN', city: 'Beijing', lat: 39.9, lng: 116.4, note: 'Chinese search portal, in Simplified Chinese.' },
  { id: 'indiatimes', name: 'The Times of India', url: 'https://timesofindia.indiatimes.com/', country: 'IN', city: 'Mumbai', lat: 19.08, lng: 72.88, note: 'Indian English, cricket and prices in rupees.' },
  { id: 'globo', name: 'G1', url: 'https://g1.globo.com/', country: 'BR', city: 'São Paulo', lat: -23.55, lng: -46.63, note: 'Portuguese headlines from Brazil, prices in reais.' },
  { id: 'uol', name: 'UOL', url: 'https://www.uol.com.br/', country: 'BR', city: 'São Paulo', lat: -23.55, lng: -46.63, note: 'A Brazilian portal, in Portuguese, with .com.br.' },
  { id: 'eluniversal', name: 'El Universal', url: 'https://www.eluniversal.com.mx/', country: 'MX', city: 'Mexico City', lat: 19.43, lng: -99.13, note: 'Mexican Spanish, pesos and a .com.mx address.' },
  { id: 'clarin', name: 'Clarín', url: 'https://www.clarin.com/', country: 'AR', city: 'Buenos Aires', lat: -34.6, lng: -58.38, note: 'Argentine Spanish, with football and the peso.' },
  { id: 'cbc', name: 'CBC', url: 'https://www.cbc.ca/', country: 'CA', city: 'Toronto', lat: 43.65, lng: -79.38, note: 'Canadian news, hockey and a .ca address.' },
  { id: 'abc', name: 'ABC News', url: 'https://www.abc.net.au/', country: 'AU', city: 'Sydney', lat: -33.87, lng: 151.21, note: 'Australian news, with .net.au and prices in dollars.' },
  { id: 'nzz', name: 'Neue Zürcher Zeitung', url: 'https://www.nzz.ch/', country: 'CH', city: 'Zurich', lat: 47.37, lng: 8.54, note: 'Swiss German news from Zurich, prices in francs.' },
  { id: 'standard', name: 'Der Standard', url: 'https://www.derstandard.at/', country: 'AT', city: 'Vienna', lat: 48.21, lng: 16.37, note: 'Austrian news from Vienna, with a .at address.' },
  { id: 'kathimerini', name: 'Kathimerini', url: 'https://www.kathimerini.gr/', country: 'GR', city: 'Athens', lat: 37.98, lng: 23.73, note: 'Greek news in the Greek alphabet, with .gr.' },
  { id: 'news24', name: 'News24', url: 'https://www.news24.com/', country: 'ZA', city: 'Cape Town', lat: -33.92, lng: 18.42, note: 'South African news, with .co.za links and the rand.' },
  { id: 'punch', name: 'The Punch', url: 'https://punchng.com/', country: 'NG', city: 'Lagos', lat: 6.52, lng: 3.38, note: 'Nigerian news, prices in naira and a .com.ng address.' },
  { id: 'nation', name: 'Nation Africa', url: 'https://nation.africa/', country: 'KE', city: 'Nairobi', lat: -1.29, lng: 36.82, note: 'Kenyan news on the .africa domain, with shillings.' },
  { id: 'arabnews', name: 'Arab News', url: 'https://www.arabnews.com/', country: 'SA', city: 'Riyadh', lat: 24.71, lng: 46.68, note: 'Saudi and Gulf news, with riyal prices.' },
  { id: 'detik', name: 'Detik', url: 'https://www.detik.com/', country: 'ID', city: 'Jakarta', lat: -6.21, lng: 106.85, note: 'Indonesian news in Bahasa Indonesia, with rupiah prices.' },
  { id: 'thairath', name: 'Thairath', url: 'https://www.thairath.co.th/', country: 'TH', city: 'Bangkok', lat: 13.76, lng: 100.5, note: 'Thai news in Thai script, with .co.th.' },
  { id: 'vnexpress', name: 'VnExpress', url: 'https://vnexpress.net/', country: 'VN', city: 'Hanoi', lat: 21.03, lng: 105.85, note: 'Vietnamese news in Vietnamese, prices in dong.' },
  { id: 'inquirer', name: 'Inquirer', url: 'https://www.inquirer.net/', country: 'PH', city: 'Manila', lat: 14.6, lng: 120.98, note: 'Philippine news in English, prices in pesos.' },
  { id: 'straits', name: 'The Straits Times', url: 'https://www.straitstimes.com/', country: 'SG', city: 'Singapore', lat: 1.35, lng: 103.82, note: 'Singaporean news, prices in Singapore dollars.' },
  { id: 'star', name: 'The Star', url: 'https://www.thestar.com.my/', country: 'MY', city: 'Kuala Lumpur', lat: 3.14, lng: 101.69, note: 'Malaysian news, with .com.my and ringgit.' },
  { id: 'dawn', name: 'Dawn', url: 'https://www.dawn.com/', country: 'PK', city: 'Karachi', lat: 24.86, lng: 67.01, note: 'Pakistani news, with rupee prices and .com.' },
  { id: 'emol', name: 'Emol', url: 'https://www.emol.com/', country: 'CL', city: 'Santiago', lat: -33.45, lng: -70.67, note: 'Chilean news in Spanish, prices in pesos.' },
  { id: 'eltiempo', name: 'El Tiempo', url: 'https://www.eltiempo.com/', country: 'CO', city: 'Bogotá', lat: 4.71, lng: -74.07, note: 'Colombian news in Spanish, prices in pesos.' },
  { id: 'elcomercio', name: 'El Comercio', url: 'https://elcomercio.pe/', country: 'PE', city: 'Lima', lat: -12.05, lng: -77.04, note: 'Peruvian news in Spanish, with a .pe address.' },
  { id: 'latimes', name: 'Los Angeles Times', url: 'https://www.latimes.com/', country: 'US', city: 'Los Angeles', lat: 34.05, lng: -118.24, note: 'A California newspaper, in American English.' },
  { id: 'mbl', name: 'Morgunblaðið', url: 'https://www.mbl.is/', country: 'IS', city: 'Reykjavik', lat: 64.15, lng: -21.94, note: 'Icelandic news in Icelandic, with an .is address.' },
  { id: 'idnes', name: 'iDNES', url: 'https://www.idnes.cz/', country: 'CZ', city: 'Prague', lat: 50.08, lng: 14.44, note: 'Czech news in Czech, prices in koruna.' },
]

/** Names for the countries a round can answer with. */
export const COUNTRY_NAMES: Record<string, string> = {
  GB: 'United Kingdom',
  FR: 'France',
  DE: 'Germany',
  ES: 'Spain',
  IT: 'Italy',
  NL: 'Netherlands',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  FI: 'Finland',
  PL: 'Poland',
  JP: 'Japan',
  KR: 'South Korea',
  CN: 'China',
  IN: 'India',
  BR: 'Brazil',
  MX: 'Mexico',
  AR: 'Argentina',
  CA: 'Canada',
  AU: 'Australia',
  CH: 'Switzerland',
  AT: 'Austria',
  GR: 'Greece',
  ZA: 'South Africa',
  NG: 'Nigeria',
  KE: 'Kenya',
  SA: 'Saudi Arabia',
  ID: 'Indonesia',
  TH: 'Thailand',
  VN: 'Vietnam',
  PH: 'Philippines',
  SG: 'Singapore',
  MY: 'Malaysia',
  PK: 'Pakistan',
  CL: 'Chile',
  CO: 'Colombia',
  PE: 'Peru',
  US: 'United States',
  IS: 'Iceland',
  CZ: 'Czechia',
}

/** Sites one game plays. */
export const GEO_ROUNDS = 5

/** A flag emoji for an ISO country code. */
export function flagOf(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .replace(/./g, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
}

/** Great-circle distance in kilometres between two points. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (value: number) => (value * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return Math.round(6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h))))
}

/**
 * Points for one round, 0 to 5000.
 *
 * GeoGuessr's curve: a perfect pin is 5000, and the score halves about every
 * thousand kilometres, so the right city matters and the right continent is
 * still worth something.
 */
export function pointsFor(guess: GeoPoint, actual: GeoPoint): number {
  const km = distanceKm(guess, actual)
  return Math.max(0, Math.round(5000 * Math.exp((-10 * km) / 14916)))
}

/** Five sites from five different countries, in a random order. */
export function drawSites(count = GEO_ROUNDS): GeoSite[] {
  const pool = [...GEO_SITES]
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[pool[index], pool[swap]] = [pool[swap], pool[index]]
  }
  const picked: GeoSite[] = []
  const taken = new Set<string>()
  for (const site of pool) {
    if (picked.length >= count) break
    if (taken.has(site.country)) continue
    taken.add(site.country)
    picked.push(site)
  }
  return picked
}

/** The host shown with an answer, without `www.`. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** "48.9° N, 2.4° E" — a pin's place, for the label under the map. */
export function formatPoint(point: GeoPoint): string {
  const lat = `${Math.abs(point.lat).toFixed(1)}° ${point.lat >= 0 ? 'N' : 'S'}`
  const lng = `${Math.abs(point.lng).toFixed(1)}° ${point.lng >= 0 ? 'E' : 'W'}`
  return `${lat}, ${lng}`
}
