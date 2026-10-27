/**
 * React 18 does not forward the camelCase `fetchPriority` prop (it was added in
 * React 19), so passing it as a prop drops the hint from the DOM. Spreading a
 * lowercase attribute keeps the browser hint intact on both React versions.
 */
export const HIGH_PRIORITY = { fetchpriority: 'high' }

export default HIGH_PRIORITY
