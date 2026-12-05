/** Crew settings: defaults, merge, and validation. The panel writes them into state.settings. */
import { clip, text } from './util.js'

export const APPROVAL_PRESETS = ['read-only', 'workspace-write', 'danger-full-access']
export const ISOLATION_MODES = ['isolated', 'shared', 'custom']
export const LOCALES = ['en', 'ru']
export const REPORT_STYLES = ['summary', 'detailed', 'quiet']

/** Every default is a deliberate choice, not a placeholder. Empty strings mean "inherit DSH". */
export const DEFAULT_SETTINGS = {
  models: { provider: '', model: '', reasoningEffort: '' },
  delegation: { maxParallel: 4 },
  approvals: { default: 'workspace-write' },
  isolation: { mode: 'isolated', root: '', prepare: '' },
  lead: { persona: '', brief: '' },
  schedule: { timeZone: '' },
  memory: { notesMaxChars: 4000, skillsMaxChars: 4000, activityMax: 200 },
  language: { locale: 'en' },
  report: { style: 'summary' },
}

const numberIn = (value, min, max, fallback) => {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

function pickString(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback
}

/** Merge stored settings over defaults, ignoring out-of-range or unknown values. */
export function resolveSettings(stored) {
  const s = stored && typeof stored === 'object' ? stored : {}
  const d = DEFAULT_SETTINGS
  const models = s.models && typeof s.models === 'object' ? s.models : {}
  const delegation = s.delegation && typeof s.delegation === 'object' ? s.delegation : {}
  const approvals = s.approvals && typeof s.approvals === 'object' ? s.approvals : {}
  const isolation = s.isolation && typeof s.isolation === 'object' ? s.isolation : {}
  const lead = s.lead && typeof s.lead === 'object' ? s.lead : {}
  const schedule = s.schedule && typeof s.schedule === 'object' ? s.schedule : {}
  const memory = s.memory && typeof s.memory === 'object' ? s.memory : {}
  const report = s.report && typeof s.report === 'object' ? s.report : {}
  return {
    models: {
      provider: text(models.provider) || d.models.provider,
      model: text(models.model) || d.models.model,
      reasoningEffort: text(models.reasoningEffort) || d.models.reasoningEffort,
    },
    delegation: { maxParallel: numberIn(delegation.maxParallel, 1, 16, d.delegation.maxParallel) },
    approvals: { default: pickString(approvals.default, APPROVAL_PRESETS, d.approvals.default) },
    isolation: {
      mode: pickString(isolation.mode, ISOLATION_MODES, d.isolation.mode),
      root: text(isolation.root) || d.isolation.root,
      prepare: clip(text(isolation.prepare), 4000),
    },
    lead: { persona: clip(text(lead.persona), 2000), brief: clip(text(lead.brief), 4000) },
    schedule: { timeZone: text(schedule.timeZone) || d.schedule.timeZone },
    memory: {
      notesMaxChars: numberIn(memory.notesMaxChars, 500, 20000, d.memory.notesMaxChars),
      skillsMaxChars: numberIn(memory.skillsMaxChars, 500, 20000, d.memory.skillsMaxChars),
      activityMax: numberIn(memory.activityMax, 20, 2000, d.memory.activityMax),
    },
    language: { locale: pickString(text((s.language && s.language.locale) || '') || d.language.locale, LOCALES, d.language.locale) },
    report: { style: pickString(report.style, REPORT_STYLES, d.report.style) },
  }
}

/** Validate a partial settings patch and return the merged stored value, or throw a user-facing message. */
export function mergeSettings(stored, patch, limits) {
  if (!patch || typeof patch !== 'object') throw new Error('Settings must be an object')
  const next = { ...(stored && typeof stored === 'object' ? stored : {}) }
  const assign = (key, value) => {
    if (value === undefined) return
    if (Array.isArray(value) || typeof value !== 'object' || value === null) throw new Error(`settings.${key} must be an object`)
    next[key] = { ...(next[key] && typeof next[key] === 'object' ? next[key] : {}), ...value }
  }
  for (const key of Object.keys(patch)) {
    if (!(key in DEFAULT_SETTINGS)) throw new Error(`Unknown settings group: ${key}`)
    assign(key, patch[key])
  }
  const resolved = resolveSettings(next)
  if (resolved.memory.notesMaxChars > limits.notesMaxChars) throw new Error(`Notes are limited to ${limits.notesMaxChars} characters`)
  if (resolved.memory.skillsMaxChars > limits.skillsMaxChars) throw new Error(`Skills are limited to ${limits.skillsMaxChars} characters`)
  return next
}
