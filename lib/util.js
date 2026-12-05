/** Small, dependency-free helpers shared by the Crew host modules. */

let counter = 0

/** Monotonic-ish id: prefix + time + counter + random tail. */
export function id(prefix) {
  const t = Date.now().toString(36)
  const c = (counter++).toString(36).padStart(2, '0')
  const r = Math.random().toString(36).slice(2, 6)
  return `${prefix}_${t}${c}${r}`
}

export const now = () => Date.now()

/** Lowercase, hyphenated, bounded slug used for member and group names. */
export function slug(value, fallback = 'member') {
  const s = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return s || fallback
}

/** Clamp a string to a character budget without splitting a surrogate pair. */
export function clip(value, max) {
  const s = String(value ?? '')
  if (s.length <= max) return s
  return s.slice(0, Math.max(0, max - 1)).replace(/[\uD800-\uDBFF]$/, '') + '…'
}

/** Keep only keys whose value is not undefined. */
export function defined(object) {
  return Object.fromEntries(Object.entries(object || {}).filter(([, v]) => v !== undefined))
}

/** Coerce to a non-empty trimmed string or return ''. */
export function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Run a callback and swallow its failure, returning undefined. */
export function attempt(fn, onError) {
  try {
    return fn()
  } catch (error) {
    onError?.(error)
    return undefined
  }
}

/** Serialize async work so state writes never interleave. */
export function serial() {
  let tail = Promise.resolve()
  return (fn) => {
    const run = tail.then(fn, fn)
    tail = run.then(() => undefined, () => undefined)
    return run
  }
}
