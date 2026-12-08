import { useEffect, useRef } from 'react'

const AD_SERVER_BASE = 'https://bancadeltempoidea.org'

function injectAd(target, slot) {
  if (target.querySelector('[data-adsterra-ad]')) return
  const adScript = document.createElement('script')
  adScript.type = 'text/javascript'
  adScript.setAttribute('data-adsterra-ad', slot.key)
  if (slot.atOptions) {
    adScript.textContent = `atOptions = ${JSON.stringify(slot.atOptions)};\n`
  }
  target.appendChild(adScript)

  const srcScript = document.createElement('script')
  srcScript.dataset.cfasync = 'false'
  srcScript.src = `${AD_SERVER_BASE}${slot.src}`
  if (slot.eager) {
    srcScript.setAttribute('async', '')
    srcScript.setAttribute('fetchpriority', 'high')
  }
  target.appendChild(srcScript)

  const container = document.createElement('div')
  container.id = `container-${slot.key}`
  target.appendChild(container)
}

/**
 * Adsterra ad slot.
 *
 * `src` follows the Adsterra publisher path, e.g. `/22/<zoneId>` for banners
 * or `/21/<zoneId>` / `/14/<zoneId>` for native placements. `format` selects
 * whether an `atOptions` block is emitted (`banner`) or not (`native`).
 */
export function AdsterraAd({
  zoneKey,
  src,
  format = 'banner',
  height,
  width,
  params,
  eager = false,
  className,
  style,
}) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    injectAd(el, {
      key: zoneKey,
      src: src || `/${format === 'native' && eager ? '21' : '22'}/${zoneKey}`,
      eager: Boolean(eager) || format === 'native',
      atOptions:
        format === 'banner'
          ? { key: zoneKey, format: 'iframe', height: height || 0, width: width || 0, params: params || {} }
          : undefined,
    })
  }, [zoneKey, src, format, height, width, params, eager])

  return <div ref={ref} className={className} style={style} />
}

export default AdsterraAd
