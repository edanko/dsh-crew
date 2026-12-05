/** Crew host entry: store, domain, sessions, Lead tools and the management API. */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Store } from './lib/store.js'
import { Crew } from './lib/crew.js'
import { Sessions } from './lib/sessions.js'
import { leadTools } from './lib/tools.js'
import { registerRoutes } from './lib/http.js'
import { resolveSettings } from './lib/settings.js'

export const name = '@local/dsh-crew'
export const inject = ['agents', 'sessionController', 'subagents', 'tools', 'systemPrompt', 'webServer', 'workspaceRegistry']

/** The directory that holds `state.json` and isolated member directories. */
function stateDirectory() {
  return process.env.DSH_CREW_DIR || join(homedir(), '.dsh-crew')
}

export function apply(ctx) {
  const log = ctx.logger
  const config = {
    stateDir: stateDirectory(),
    leadPreset: process.env.DSH_CREW_LEAD_PRESET || 'dsh-crew-lead',
    memberPreset: process.env.DSH_CREW_MEMBER_PRESET || 'standard',
    subagentProvider: process.env.DSH_CREW_PROVIDER || 'spawn',
  }
  const store = new Store(config.stateDir, { onError: (error) => log?.warn?.(`crew store: ${String(error)}`) })
  const crew = new Crew(store, {
    settings: () => resolveSettings(store.state.settings),
    limits: { promptMaxChars: 8000, workMaxChars: 20000 },
  })
  const sessions = new Sessions({ ctx, config, store, crew, log })
  sessions.storeSettings = () => resolveSettings(store.state.settings)
  sessions.toolsFactory = (agent) => leadTools({ crew, sessions, ctx, config })

  const disposers = [sessions.install(), registerRoutes({ ctx, crew, sessions, store, log })]
  disposers.push(() => sessions.dispose())

  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose?.()
      } catch {
        /* best effort */
      }
    }
  }
}
