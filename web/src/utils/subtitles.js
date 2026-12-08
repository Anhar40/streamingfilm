export function srtToVtt(input) {
  const text = String(input)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()

  if (!text) throw new Error('Subtitle kosong.')
  if (text.startsWith('WEBVTT')) return `${text}\n`

  if (!text.includes('-->')) throw new Error('Format subtitle tidak dikenali.')

  const converted = text.replace(
    /(\d{1,2}:\d{2}:\d{2})[,.](\d{1,3})/g,
    (_match, time, millis) => `${time}.${String(millis).padEnd(3, '0')}`,
  )

  return `WEBVTT\n\n${converted}\n`
}

function subtitleFailure(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

export async function loadSubtitleTrack(url, { signal, timeout = 20000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort)
  }

  let response
  try {
    response = await fetch(url, { signal: controller.signal })
  } catch (error) {
    if (error.name === 'AbortError') throw subtitleFailure('Subtitle dibatalkan.', 'ABORT')
    throw subtitleFailure(
      'Subtitle tidak dapat diunduh. Server subtitle mungkin membatasi akses (CORS).',
      'NETWORK',
    )
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  if (!response.ok) {
    // The proxy reports an expired/invalid token in the JSON body. That is
    // recoverable by re-fetching the caption list (fresh opaque URLs).
    let detail = ''
    let code = 'HTTP'
    try {
      const payload = JSON.parse(await response.text())
      detail = typeof payload?.detail === 'string' ? payload.detail : ''
      if (payload?.code === 'INVALID_STREAM_TOKEN') code = 'TOKEN'
    } catch {
      // Non-JSON error body: keep the generic message below.
    }
    throw subtitleFailure(
      detail || `Subtitle gagal dimuat (HTTP ${response.status}).`,
      code,
    )
  }

  const raw = await response.text()
  const vtt = srtToVtt(raw)
  return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))
}
