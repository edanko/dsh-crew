/** Durable JSON state for one Crew workspace: atomic writes, serialized mutations, listeners. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { now } from './util.js'

const VERSION = 1

/** The shape a fresh Crew starts with. Keep every field; the panel and tools assume them. */
export function emptyState() {
  return {
    version: VERSION,
    createdAt: now(),
    lead: { sessionId: '', agentPreset: '' },
    groups: [],
    members: [],
    work: [],
    notes: {},
    skills: {},
    settings: {},
    activity: [],
    lastError: null,
  }
}

/** Fill missing fields from `emptyState` without overwriting present values. */
export function normalizeState(raw) {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const state = { ...base, ...raw }
  state.version = VERSION
  state.lead = raw.lead && typeof raw.lead === 'object'
    ? { sessionId: String(raw.lead.sessionId || ''), agentPreset: String(raw.lead.agentPreset || '') }
    : base.lead
  state.groups = Array.isArray(raw.groups) ? raw.groups.filter((g) => g && g.id && g.name) : []
  state.members = Array.isArray(raw.members) ? raw.members.filter((m) => m && m.id && m.name) : []
  state.work = Array.isArray(raw.work) ? raw.work.filter((w) => w && w.id) : []
  state.notes = raw.notes && typeof raw.notes === 'object' ? raw.notes : {}
  state.skills = raw.skills && typeof raw.skills === 'object' ? raw.skills : {}
  state.settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
  state.activity = Array.isArray(raw.activity) ? raw.activity : []
  state.lastError = raw.lastError && typeof raw.lastError === 'object' ? raw.lastError : null
  return state
}

export class Store {
  /** @param {string} root directory that holds `state.json` */
  constructor(root, { onError } = {}) {
    this.root = root
    this.path = join(root, 'state.json')
    this.onError = onError
    this.state = this.#read()
    this.listeners = new Set()
  }

  #read() {
    try {
      if (!existsSync(this.path)) return emptyState()
      return normalizeState(JSON.parse(readFileSync(this.path, 'utf8')))
    } catch (error) {
      this.onError?.(error)
      return emptyState()
    }
  }

  /** Flush the current in-memory state to disk atomically. */
  #persist() {
    mkdirSync(dirname(this.path), { recursive: true })
    const tmp = `${this.path}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8')
    renameSync(tmp, this.path)
  }

  /**
   * Mutate a copy, then persist and notify, all synchronously, so a caller can read
   * what it just wrote. JavaScript's single thread makes this the whole lock.
   */
  update(mutator) {
    const draft = structuredClone(this.state)
    const result = mutator(draft)
    this.state = draft
    this.#persist()
    for (const listener of this.listeners) {
      try {
        listener(this.state)
      } catch (error) {
        this.onError?.(error)
      }
    }
    return result
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Append one bounded activity record. Call inside `update`. */
  static note(state, entry, max = 200) {
    state.activity.push({ at: now(), ...entry })
    if (state.activity.length > max) state.activity.splice(0, state.activity.length - max)
  }
}
