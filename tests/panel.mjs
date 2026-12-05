/**
 * Panel render test: mounts the real client module in jsdom and asserts what a person sees.
 *
 * The client is a browser artifact, so the only meaningful check is a render: the module registers its
 * slots, the panel mounts, the host's tab strip appears with the right roles, and the strings come from
 * the locale dictionary rather than from hardcoded English. React, react-dom and jsdom are borrowed
 * from a sibling checkout because this plugin has no build step of its own.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

/**
 * Resolve React, react-dom and jsdom. They are devDependencies of this package and never ship; when
 * they are not installed the test says so and skips, so a checkout without `npm install` still runs
 * the rest of the suite. Under CI a missing dependency is a failure — the workflow installs them, and
 * a silent skip there would hide a broken install.
 */
const here = createRequire(new URL('../package.json', import.meta.url))
function loadDeps() {
  const candidates = [here]
  // `CREW_TEST_DEPS` lets a checkout borrow the toolchain from elsewhere (another profile's install).
  for (const base of [process.env.CREW_TEST_DEPS]) {
    if (!base) continue
    try {
      candidates.push(createRequire(`${base.replace(/\/$/, '')}/`))
    } catch {
      /* not a usable fallback */
    }
  }
  for (const resolve of candidates) {
    try {
      return {
        React: resolve('react'),
        ReactDOMClient: resolve('react-dom/client'),
        JSDOM: resolve('jsdom').JSDOM,
      }
    } catch {
      /* try the next candidate */
    }
  }
  return undefined
}
const deps = loadDeps()
if (!deps) {
  const reason = 'react, react-dom and jsdom are not installed'
  if (process.env.CI) {
    console.error(`panel: ${reason}. Run npm install before the suite in CI.`)
    process.exit(1)
  }
  console.log(`panel: skipped (${reason}; run npm install to include this test)`)
  process.exit(0)
}
const { React, ReactDOMClient, JSDOM } = deps

// --- DOM ------------------------------------------------------------------------------------
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://127.0.0.1:3080' })
globalThis.window = dom.window
globalThis.document = dom.window.document
// `navigator` is a getter on modern Node; define it instead of assigning.
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.IS_REACT_ACT_ENVIRONMENT = false

// --- a Crew state as /api/crew/state returns it ---------------------------------------------
const member = { id: 'mem_1', name: 'Rhodes', role: 'Go engineer', brief: 'Migrate the router.', groupId: 'grp_1', groupName: 'Platform',
  provider: '', model: '', reasoningEffort: '', cwd: '', approval: '', note: '', skill: '', sessionId: 'session-m', createdAt: 1, updatedAt: 2 }
const work = { id: 'wrk_1', memberId: 'mem_1', groupId: 'grp_1', title: 'Replace Fiber with net/http', brief: 'Do it.',
  status: 'waiting', stage: 'person/answer', stageLabel: 'Awaiting answer', attention: { question: 'Which module path should I use?', at: 3 },
  report: 'Blocked on a decision.', supplements: [], sessionId: 'session-m', createdAt: 1, updatedAt: 4, startedAt: 2, endedAt: 0 }
const state = {
  lead: { sessionId: 'session-lead' },
  counts: { needsPerson: 1, running: 0, done: 0, failed: 0, attention: 1, members: 1, groups: 1 },
  settings: { models: { provider: '', model: '', reasoningEffort: '' }, delegation: { maxParallel: 4 },
    approvals: { default: 'workspace-write' }, isolation: { mode: 'isolated', root: '', prepare: '' },
    lead: { persona: '', brief: '' }, schedule: { timeZone: '' }, memory: { notesMaxChars: 4000, skillsMaxChars: 4000, activityMax: 200 },
    language: { locale: 'en' }, report: { style: 'summary' } },
  members: [member],
  groups: [{ id: 'grp_1', name: 'Platform', brief: 'Infrastructure work.', createdAt: 1 }],
  work: [work],
  activity: [],
  debug: { build: '0.3.1', lastError: null },
}
const requests = []
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url: String(url), method: options.method || 'GET' })
  return { ok: true, status: 200, text: async () => JSON.stringify(state) }
}

// --- load the real client module -------------------------------------------------------------
let definition
globalThis.window.__ModuleLoader__ = { load: (d) => { definition = d } }
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
// The artifact registers itself on the global loader; evaluating it mirrors the browser.
new Function('window', source)(globalThis.window)
assert.ok(definition, 'the client registered a module definition')
assert.equal(definition.id, 'dsh-crew')

const dictionaries = {}
const registered = []
const api = definition.factory((specifier) => {
  if (specifier === 'react') return React
  throw new Error(`unexpected require: ${specifier}`)
})
assert.deepEqual([...api.inject].sort(), ['locale', 'sessions', 'slots', 'uiWorkspace'])

const ctx = {
  effect: (fn) => { const dispose = fn(); return () => dispose?.() },
  locale: {
    register: (ns, dicts) => { dictionaries[ns] = dicts; return () => {} },
    bind: (ns) => (key, vars) => {
      const template = dictionaries[ns]?.en?.[key] ?? key
      return vars ? String(template).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : String(template)
    },
  },
  slots: {
    inject: (_owner, fn) => fn(),
    register: (options, component) => { registered.push({ options, component }); return () => {} },
  },
  sessions: { list: { getSnapshot: () => ({ phase: 'ready', byId: {} }) }, refresh: async () => {} },
  uiWorkspace: { openSession: () => {} },
}
api.apply(ctx)

const main = registered.find((entry) => entry.options.name === 'main')
const sidebar = registered.find((entry) => entry.options.name === 'sidebar.panellist')
assert.ok(main, 'the main panel is registered')
assert.ok(sidebar, 'the sidebar entry is registered')
assert.equal(main.options.key, 'crew')
assert.equal(sidebar.options.id, 'crew')
assert.equal(sidebar.options.label(), 'Crew', 'the sidebar label comes from the dictionary')

// --- mount -----------------------------------------------------------------------------------
const text = () => document.body.textContent
const $ = (selector) => document.querySelector(selector)
const $$ = (selector) => [...document.querySelectorAll(selector)]
/** The declarations of one class rule from the panel stylesheet. */
const cssRule = (name) => {
  const sheet = $('style[data-plugin="dsh-crew"]')?.textContent ?? ''
  const match = sheet.match(new RegExp(`\\.${name} \\{([^}]*)\\}`))
  return match ? match[1] : ''
}

/**
 * Wait for a condition instead of sleeping. React renders asynchronously outside `act()`, so a fixed
 * delay is a race: it passed locally and failed on a slower runner. Polling makes the test say what it
 * is waiting for, and fails with that name instead of a null dereference.
 */
const waitFor = async (predicate, label, timeoutMs = 5000) => {
  const start = Date.now()
  for (;;) {
    if (predicate()) return
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${label}`)
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
}
const selectedTab = (index) => $$('[role="tab"]')[index]?.getAttribute('aria-selected') === 'true'

const root = ReactDOMClient.createRoot(document.getElementById('root'))
root.render(React.createElement(main.component, { t: () => '' }))
await waitFor(() => $('.cr-summary'), 'the panel to load and render its state')

assert.ok($('.cr-root'), 'the panel root renders')
assert.ok(requests.some((r) => r.url === '/api/crew/state'), 'the panel polls its state route')

// The host's tab strip: a labelled tablist of role=tab buttons with aria-selected.
const tablist = $('[role="tablist"]')
assert.ok(tablist, 'the tab strip renders as a tablist')
assert.equal(tablist.getAttribute('aria-label'), 'Crew sections')
const tabs = $$('[role="tab"]')
assert.deepEqual(tabs.map((tab) => tab.textContent.replace(/\s+/g, ' ').trim()),
  ['Overview', 'Members', 'Groups', 'Work', 'Settings'])
assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
assert.equal(tabs[0].getAttribute('data-active'), 'true')
assert.equal(tabs[1].getAttribute('tabindex'), '-1', 'unselected tabs are out of the tab order')

// Tab semantics the host implements: ids, aria-controls, a labelled panel, arrow-key movement.
assert.equal(tabs[0].id, 'cr-tab-overview')
assert.equal(tabs[0].getAttribute('aria-controls'), 'cr-panel')
const panel = $('[role="tabpanel"]')
assert.equal(panel.id, 'cr-panel')
assert.equal(panel.getAttribute('aria-labelledby'), 'cr-tab-overview')

// Header and the "what needs me" summary come from the dictionary.
assert.equal($('.cr-title').textContent, 'Crew')
assert.match($('.cr-summary').textContent, /1 need you/)

// Layout matches the host's management pages: one scroll page, one centered bounded column,
// and the tab strip inside it, so a wide panel does not leave a flush-left stack.
const page = $('.cr-root')
const column = $('.cr-column')
assert.ok(page && column, 'the page and its column render')
assert.equal(column.parentElement, page, 'the column is the page child that scrolls')
assert.ok($('.cr-column > .cr-tabs'), 'the tab strip sits inside the centered column')
assert.ok($('.cr-column > .cr-main'), 'the panel body sits inside the centered column')
const columnCss = cssRule('cr-column')
assert.match(columnCss, /max-width:\s*\d+px/)
assert.match(columnCss, /margin:\s*0 auto/)
assert.match(cssRule('cr-tabs'), /display:\s*flex/)
assert.match(cssRule('cr-tab'), /height:\s*34px/)

// The question a person must answer is on the page, with a control to answer it.
assert.match(text(), /Which module path should I use\?/)
assert.match(text(), /Awaiting answer/)
assert.ok($('.cr-question'), 'the question block renders')
const button = $$('button').find((b) => b.textContent.trim() === 'Answer')
assert.ok(button, 'the question has an answer control')

// Every tab renders its own content without crashing, and exactly one tab stays selected.
const click = async (index) => {
  $$('[role="tab"]')[index].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  await waitFor(() => selectedTab(index), `tab ${index} to become selected`)
  const strip = $$('[role="tab"]')
  assert.equal(strip.filter((tab) => tab.getAttribute('aria-selected') === 'true').length, 1, 'one selected tab')
  assert.equal(strip[index].getAttribute('aria-selected'), 'true')
}
// ArrowRight on the strip moves to the next tab.
tablist.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
await waitFor(() => selectedTab(1), 'ArrowRight to select the next tab')
assert.equal($('[role="tabpanel"]').getAttribute('aria-labelledby'), 'cr-tab-members')
assert.equal($('[role="tabpanel"]').getAttribute('aria-labelledby'), 'cr-tab-members')

await click(1)
assert.match(text(), /Rhodes/, 'the members tab lists the roster')
assert.match(text(), /Go engineer/)
await click(2)
assert.match(text(), /Platform/, 'the groups tab lists the groups')
assert.match(text(), /Infrastructure work\./)
await click(3)
assert.match(text(), /Replace Fiber with net\/http/, 'the work tab lists the board')
await click(4)
assert.match(text(), /Default policy/, 'the settings tab renders its groups')
assert.match(text(), /Prepare command/, 'the isolation group exposes the prepare command')

// Styles are tokens only: no literal colour anywhere in the stylesheet.
const css = $('style[data-plugin="dsh-crew"]')?.textContent ?? ''
assert.ok(css.length > 500, 'the stylesheet is injected with the panel')
const literalColour = css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g)
assert.equal(literalColour, null, `the stylesheet uses tokens only, found: ${literalColour}`)

// Both dictionaries cover the same keys: a missing translation would silently render the key.
const { en, ru } = dictionaries.dshCrew
assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort(), 'ru covers every en key')
const untranslated = Object.keys(en).filter((key) => en[key] === key)
assert.deepEqual(untranslated, [], 'no key renders as itself')
assert.equal(ru['tab.work'], 'Работа')

root.unmount()
console.log('panel: ok')
