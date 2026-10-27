/**
 * Image URL helpers.
 *
 * The MovieBox image CDN serves the original upload for every URL, which can be
 * 2-12 MP per poster (one observed poster was 8100x12000 / 7.4 MB). The CDN is
 * Aliyun OSS backed and supports on-the-fly transforms through the
 * `x-oss-process` query parameter, verified against both pbcdn hosts:
 *
 *   ?x-oss-process=image/resize,w_400  -> 4.1 MB JPEG down to 229 KB
 *   .../format,webp                   -> 30 KB, content-type image/webp
 *   ?x-oss-process=image/resize,l_1600 -> never upscales a smaller source
 *
 * Transforms are only applied to an explicit host allowlist and every caller
 * keeps the untouched original as a fallback, so a CDN change can never break
 * a poster or a detail backdrop.
 */
const RESIZABLE_HOSTS = new Set(['pbcdn.aoneroom.com', 'pbcdnw.aoneroom.com'])
const QUALITY = 78

function transform(url, process) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return url
  }

  if (!RESIZABLE_HOSTS.has(parsed.hostname)) return url
  if (parsed.searchParams.has('x-oss-process')) return url

  parsed.searchParams.set('x-oss-process', process)
  return parsed.toString()
}

/** Rail/grid poster: rendered at 138-300 CSS px, 400 covers 2x density. */
export function cardImage(url) {
  return transform(url, `image/resize,w_400/quality,q_${QUALITY}/format,webp`)
}

/** Landscape thumb (continue watching): 224-252 CSS px wide. */
export function thumbImage(url) {
  return transform(url, `image/resize,w_480/quality,q_${QUALITY}/format,webp`)
}

/** Detail poster: rendered at 112-208 CSS px wide. */
export function detailPosterImage(url) {
  return transform(url, `image/resize,w_500/quality,q_${QUALITY}/format,webp`)
}

/** Hero backdrop: displayed full-bleed, long-edge cap only (never upscales). */
export function heroImage(url) {
  return transform(url, `image/resize,l_1600/quality,q_75/format,webp`)
}

/** Hero/detail backdrop: long-edge cap, never upscales, lower quality for blur. */
export function backdropImage(url) {
  return transform(url, `image/resize,l_1280/quality,q_72/format,webp`)
}
