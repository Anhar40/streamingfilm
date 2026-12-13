// The football endpoint actually serves several sports: the league name is the
// only reliable hint (e.g. "NBA", "KBL", "Spanish Futsal Division De Honor").
// Rules are checked in order, so the first (most specific) match wins.
const SPORT_RULES = [
  { key: 'nba', label: 'NBA', test: /\bnba\b|\bwnba\b/i },
  {
    key: 'basket',
    label: 'Basket',
    test: /\bbasket|b\.?\s?league\b|\bkbl\b|\bnbl\b|euroleague|eurobasket|\bacb\b|\bbsn\b|\bvtb\b|\bpba\b|\bcba\b|\bncaa\b|super ligi/i,
  },
  { key: 'futsal', label: 'Futsal', test: /futsal/i },
  { key: 'voli', label: 'Voli', test: /volley|\bvoli\b/i },
  { key: 'tenis', label: 'Tenis', test: /tennis|\batp\b|\bwta\b|davis cup/i },
  {
    key: 'esports',
    label: 'Esports',
    test: /e-?sport|\bdota\b|valorant|league of legends|counter[- ]?strike|mobile legends|\bmlbb\b|pubg|free fire/i,
  },
  {
    key: 'motorsport',
    label: 'Motorsport',
    test: /motogp|formula|\bf1\b|nascar|superbike|\brally\b|indycar|speedway/i,
  },
  { key: 'baseball', label: 'Baseball', test: /baseball|bisbol|\bmlb\b|\bnpb\b|\bkbo\b/i },
  { key: 'hockey', label: 'Hoki', test: /hockey|hoki\b|\bnhl\b/i },
  { key: 'nfl', label: 'NFL', test: /\bnfl\b|american football/i },
]

const SPORT_LABELS = {
  bola: 'Bola',
  ...SPORT_RULES.reduce((labels, rule) => ({ ...labels, [rule.key]: rule.label }), {}),
}

// A sport can belong to a broader category too (NBA is basketball), so a chip
// like "Basket" still lists every basketball match.
const CATEGORY_MEMBERSHIP = {
  nba: ['basket'],
}

// Order used for the category chips. Football is the default bucket, so it
// comes right after "Semua"; basketball then NBA before the rarer sports.
const CATEGORY_ORDER = [
  'bola',
  'basket',
  'nba',
  'futsal',
  'voli',
  'tenis',
  'esports',
  'motorsport',
  'baseball',
  'hockey',
  'nfl',
]

export function sportOf(match) {
  const league = String(match?.league || '')
  if (!league) return 'bola'
  const rule = SPORT_RULES.find((item) => item.test.test(league))
  return rule ? rule.key : 'bola'
}

function categoriesOf(match) {
  const key = sportOf(match)
  return [key, ...(CATEGORY_MEMBERSHIP[key] || [])]
}

export function sportLabel(key) {
  return SPORT_LABELS[key] || 'Lainnya'
}

export function categoryChips(matches = []) {
  const counts = new Map()
  matches.forEach((match) => {
    categoriesOf(match).forEach((key) => {
      counts.set(key, (counts.get(key) || 0) + 1)
    })
  })
  const chips = [{ key: 'all', label: 'Semua', count: matches.length }]
  CATEGORY_ORDER.forEach((key) => {
    const count = counts.get(key) || 0
    // Hide empty sports so the row only shows categories that can be watched.
    if (!count) return
    chips.push({ key, label: sportLabel(key), count })
  })
  return chips
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function searchText(match) {
  const home = match?.home?.name || ''
  const away = match?.away?.name || ''
  return normalizeText(`${home} vs ${away} ${match?.league || ''}`)
}

export function filterMatches(matches = [], { query = '', category = 'all' } = {}) {
  const needle = normalizeText(query)
  return matches.filter((match) => {
    if (category !== 'all' && !categoriesOf(match).includes(category)) return false
    if (!needle) return true
    return searchText(match).includes(needle)
  })
}

export function filterByQuery(items = [], query = '', pick = (item) => item?.name) {
  const needle = normalizeText(query)
  if (!needle) return items
  return items.filter((item) => normalizeText(pick(item)).includes(needle))
}
