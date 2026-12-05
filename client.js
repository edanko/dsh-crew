/** Crew Web panel: a calm board for the lead conversation, the roster, the work and the settings. */
window.__ModuleLoader__.load({
  id: '@local/dsh-crew',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const API = '/api/crew'
    const POLL_MS = 4000

    // ------------------------------------------------------------------ utils

    async function request(path, { method = 'GET', body } = {}) {
      const res = await fetch(API + path, {
        method,
        headers: { 'x-crew': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
      const raw = await res.text()
      let data = null
      try {
        data = raw ? JSON.parse(raw) : null
      } catch {
        data = { error: raw }
      }
      if (!res.ok) throw new Error(String((data && (data.error || data.message)) || `HTTP ${res.status}`))
      return data
    }

    function when(ts) {
      if (!ts) return ''
      const diff = Date.now() - ts
      if (diff < 60_000) return 'now'
      if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
      if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
      return `${Math.floor(diff / 86_400_000)}d`
    }

    // One tone per stage, so every view colours the same state the same way.
    const STAGE_TONE = {
      'person/answer': 'warn',
      'person/review': 'warn',
      'person/blocked': 'err',
      'person/failed': 'err',
      'working/queued': 'idle',
      working: 'run',
      ended: 'idle',
    }

    const needsPerson = (work) => typeof work?.stage === 'string' && work.stage.startsWith('person/')
    const stageLabel = (work) => work?.stageLabel || work?.stage || work?.status || ''

    // ------------------------------------------------------------------- atoms

    function Btn({ children, onClick, tone, disabled, title }) {
      return h(
        'button',
        {
          className: `crew-btn${tone ? ` crew-btn--${tone}` : ''}`,
          onClick,
          disabled: disabled || undefined,
          title,
          type: 'button',
        },
        children,
      )
    }

    /** The stage a piece of work is in, said the same way everywhere. */
    function Badge({ work, stage }) {
      const value = stage || work?.stage || 'ended'
      return h('span', { className: `crew-badge crew-badge--${STAGE_TONE[value] || 'idle'}` }, stage ? value : stageLabel(work))
    }

    /** The one question a piece of work waits on, with the box that answers it. */
    function Question({ work, act, onError }) {
      const [answer, setAnswer] = useState('')
      const question = work?.attention?.question
      if (!question) return null
      const submit = async () => {
        if (!answer.trim()) return
        try {
          await act('/work', { action: 'answer', id: work.id, text: answer })
          setAnswer('')
        } catch (error) {
          onError?.(error)
        }
      }
      return h('div', { className: 'crew-question' },
        h('div', { className: 'crew-question-text' }, question),
        h('div', { className: 'crew-row' },
          h(Input, {
            value: answer,
            onChange: (event) => setAnswer(event.target.value),
            placeholder: 'Your answer…',
            onKeyDown: (event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                submit()
              }
            },
          }),
          h(Btn, { tone: 'primary', disabled: !answer.trim(), onClick: submit }, 'Answer'),
        ),
      )
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'crew-field' }, h('span', { className: 'crew-field-label' }, label), children, hint ? h('span', { className: 'crew-hint' }, hint) : null)
    }

    function Input(props) {
      return h('input', { className: 'crew-input', ...props })
    }

    function Area(props) {
      return h('textarea', { className: 'crew-area', rows: 3, ...props })
    }

    function Skeleton() {
      return h('div', { className: 'crew-empty' }, 'Loading…')
    }

    // ------------------------------------------------------------- membership

    function MemberForm({ initial, groups, onSave, onCancel, busy }) {
      const [form, setForm] = useState(() => ({
        name: initial?.name || '',
        role: initial?.role || '',
        brief: initial?.brief || '',
        group: initial?.groupName || '',
        provider: initial?.provider || '',
        model: initial?.model || '',
        reasoningEffort: initial?.reasoningEffort || '',
        approval: initial?.approval || '',
        cwd: initial?.cwd || '',
      }))
      const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))
      return h(
        'div',
        { className: 'crew-card' },
        h('div', { className: 'crew-grid' },
          h(Field, { label: 'Name', hint: 'One word is enough.' }, h(Input, { value: form.name, onChange: set('name'), autoFocus: !initial })),
          h(Field, { label: 'Role' }, h(Input, { value: form.role, onChange: set('role'), placeholder: 'researcher' })),
          h(Field, { label: 'Group', hint: groups.map((g) => g.name).join(', ') || 'No groups yet' }, h(Input, { value: form.group, onChange: set('group'), placeholder: 'optional' })),
        ),
        h(Field, { label: 'Brief', hint: 'How this person works; it is the only context they get for a task.' }, h(Area, { value: form.brief, onChange: set('brief'), rows: 5 })),
        h('details', { className: 'crew-details' },
          h('summary', null, 'Model, directory and permissions'),
          h('div', { className: 'crew-grid' },
            h(Field, { label: 'Directory', hint: 'Empty uses the isolation setting.' }, h(Input, { value: form.cwd || '', onChange: set('cwd'), placeholder: 'empty = isolated' })),
            h(Field, { label: 'Provider' }, h(Input, { value: form.provider, onChange: set('provider'), placeholder: 'inherit' })),
            h(Field, { label: 'Model' }, h(Input, { value: form.model, onChange: set('model'), placeholder: 'inherit' })),
            h(Field, { label: 'Reasoning' }, h(Input, { value: form.reasoningEffort, onChange: set('reasoningEffort'), placeholder: 'inherit' })),
            h(Field, { label: 'Approval' }, h('select', { className: 'crew-input', value: form.approval, onChange: set('approval') },
              h('option', { value: '' }, 'inherit'),
              h('option', { value: 'read-only' }, 'read-only'),
              h('option', { value: 'workspace-write' }, 'workspace-write'),
              h('option', { value: 'danger-full-access' }, 'danger-full-access'),
            )),
          ),
        ),
        h('div', { className: 'crew-row crew-row--end' },
          h(Btn, { onClick: onCancel }, 'Cancel'),
          h(Btn, { tone: 'primary', disabled: busy || !form.name.trim(), onClick: () => onSave(form) }, busy ? 'Saving…' : initial ? 'Save member' : 'Hire member'),
        ),
      )
    }

    function MemberDetail({ member, groups, onSave, onArchive, onOpen, onError }) {
      const [editing, setEditing] = useState(false)
      return h(
        'div',
        { className: 'crew-stack' },
        h('div', { className: 'crew-row crew-row--between' },
          h('div', null,
            h('div', { className: 'crew-title' }, member.name, member.archived ? h('span', { className: 'crew-muted' }, ' · archived') : null),
            h('div', { className: 'crew-muted' }, `${member.role}${member.groupName ? ` · ${member.groupName}` : ''}`),
          ),
          h('div', { className: 'crew-row' },
            h(Btn, { onClick: () => onOpen(member) }, 'Open conversation'),
            h(Btn, { onClick: () => setEditing((v) => !v) }, editing ? 'Close' : 'Edit'),
          ),
        ),
        member.brief ? h('p', { className: 'crew-prose' }, member.brief) : null,
        editing
          ? h(MemberForm, {
              initial: member,
              groups,
              busy: false,
              onCancel: () => setEditing(false),
              onSave: async (form) => {
                try {
                  await onSave(member.id, form)
                  setEditing(false)
                } catch (error) {
                  onError(error)
                }
              },
            })
          : null,
        h(MemberNotes, { member, onError }),
        h('div', { className: 'crew-row crew-row--end' },
          h(Btn, { tone: 'danger', onClick: () => onArchive(member) }, 'Archive'),
        ),
      )
    }

    function MemberNotes({ member, onError }) {
      const [notes, setNotes] = useState(member.note || '')
      const [skills, setSkills] = useState(member.skill || '')
      const [saved, setSaved] = useState('')
      useEffect(() => {
        setNotes(member.note || '')
        setSkills(member.skill || '')
      }, [member.id, member.note, member.skill])
      const save = async () => {
        try {
          await request('/note', { method: 'POST', body: { id: member.id, notes, skills } })
          setSaved('Saved')
          setTimeout(() => setSaved(''), 1500)
        } catch (error) {
          onError(error)
        }
      }
      return h('details', { className: 'crew-details' },
        h('summary', null, 'Notes and skills'),
        h(Field, { label: 'Standing notes', hint: 'Injected into this member’s next work.' }, h(Area, { value: notes, onChange: (e) => setNotes(e.target.value), rows: 4 })),
        h(Field, { label: 'Skills handbook', hint: 'Practices this member follows.' }, h(Area, { value: skills, onChange: (e) => setSkills(e.target.value), rows: 4 })),
        h('div', { className: 'crew-row crew-row--end' }, saved ? h('span', { className: 'crew-muted' }, saved) : null, h(Btn, { onClick: save }, 'Save notes')),
      )
    }

    // ------------------------------------------------------------------ views

    function Overview({ data, act, openSession }) {
      const needs = data.work.filter(needsPerson)
      const active = data.work.filter((w) => w.stage === 'working' || w.stage === 'working/queued')
      const memberName = (id) => data.members.find((m) => m.id === id)?.name || 'former member'
      return h('div', { className: 'crew-stack' },
        data.debug?.lastError
          ? h('div', { className: 'crew-error' }, `Plugin error — ${data.debug.lastError.where}${data.debug.lastError.at ? ` (${when(data.debug.lastError.at)} ago)` : ''}: ${data.debug.lastError.message}`)
          : null,
        h('section', { className: 'crew-section' },
          h('h2', { className: 'crew-h2' }, 'Needs you', needs.length ? h('span', { className: 'crew-muted' }, ` · ${needs.length}`) : null),
          needs.length
            ? needs.map((work) => h('article', { key: work.id, className: 'crew-card' },
                h('div', { className: 'crew-row crew-row--between' },
                  h('div', null,
                    h('div', { className: 'crew-title' }, work.title),
                    h('div', { className: 'crew-muted' }, `${memberName(work.memberId)} · ${when(work.updatedAt)}`),
                  ),
                  h(Badge, { work }),
                ),
                h(Question, { work, act }),
                work.report ? h('p', { className: 'crew-prose crew-clamp' }, work.report) : null,
                h('div', { className: 'crew-row crew-row--end' },
                  h(Btn, { onClick: () => openSession(work.sessionId) }, 'Open session'),
                  h(Btn, { onClick: () => act('/work', { action: 'settle', id: work.id, status: 'done' }) }, 'Done'),
                  h(Btn, { onClick: () => act('/work', { action: 'rerun', id: work.id }) }, 'Rerun'),
                  h(Btn, { tone: 'danger', onClick: () => act('/work', { action: 'stop', id: work.id }) }, 'Stop'),
                ),
              ))
            : h('p', { className: 'crew-muted' }, 'Nothing needs you. Open the Lead to ask for something.'),
        ),
        h('section', { className: 'crew-section' },
          h('h2', { className: 'crew-h2' }, 'Running', active.length ? h('span', { className: 'crew-muted' }, ` · ${active.length}`) : null),
          active.length
            ? active.map((work) => h('div', { key: work.id, className: 'crew-line' },
                h('span', { className: 'crew-line-main' }, work.title),
                h(Badge, { work }),
                h('span', { className: 'crew-muted' }, memberName(work.memberId)),
              ))
            : h('p', { className: 'crew-muted' }, 'Nothing is running.'),
        ),
        h('section', { className: 'crew-section' },
          h('h2', { className: 'crew-h2' }, 'Crew'),
          h('p', { className: 'crew-muted' }, `${data.counts.members} member${data.counts.members === 1 ? '' : 's'} · ${data.counts.groups} group${data.counts.groups === 1 ? '' : 's'}`),
          data.members.length ? h('div', { className: 'crew-chiplist' }, data.members.map((m) => h('span', { key: m.id, className: 'crew-chip' }, m.name, m.groupName ? ` · ${m.groupName}` : ''))) : null,
        ),
      )
    }

    function Members({ data, act, openSession, refresh, onError }) {
      const [hiring, setHiring] = useState(false)
      const [selectedId, setSelectedId] = useState('')
      const selected = data.members.find((m) => m.id === selectedId) || data.members[0]
      const save = async (id, form) => {
        try {
          if (id) await act('/member', { action: 'update', id, ...form })
          else await act('/member', { action: 'add', ...form })
          setHiring(false)
        } catch {
          /* the panel reports it */
        }
      }
      return h('div', { className: 'crew-split' },
        h('aside', { className: 'crew-list' },
          h('div', { className: 'crew-row crew-row--between' },
            h('strong', null, 'Members'),
            h(Btn, { onClick: () => setHiring((v) => !v) }, hiring ? 'Close' : 'Hire'),
          ),
          data.members.filter((m) => !m.archived).map((m) => h('button', {
            key: m.id,
            type: 'button',
            className: `crew-listrow${selected?.id === m.id ? ' is-on' : ''}`,
            onClick: () => { setSelectedId(m.id); setHiring(false) },
          },
            h('span', { className: 'crew-listrow-name' }, m.name),
            h('span', { className: 'crew-muted' }, m.role),
          )),
        ),
        h('div', { className: 'crew-detail' },
          hiring
            ? h(MemberForm, { groups: data.groups, busy: false, onCancel: () => setHiring(false), onSave: (form) => save('', form) })
            : selected
              ? h(MemberDetail, {
                  member: selected,
                  groups: data.groups,
                  onOpen: (m) => openSession(m.sessionId),
                  onSave: (id, form) => save(id, form),
                  onError,
                  onArchive: async (m) => {
                    try {
                      await act('/member', { action: 'archive', id: m.id })
                    } catch (error) {
                      onError(error)
                    }
                  },
                })
              : h('p', { className: 'crew-muted' }, 'No members yet. Hire one, or ask the Lead to hire one for you.'),
        ),
      )
    }

    function Groups({ data, act, openSession, onError }) {
      const [selectedId, setSelectedId] = useState('')
      const [name, setName] = useState('')
      const group = data.groups.find((g) => g.id === selectedId) || data.groups[0]
      const members = group ? data.members.filter((m) => m.groupId === group.id) : []
      const feed = group ? data.work.filter((w) => w.groupId === group.id).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50) : []
      const add = async () => {
        if (!name.trim()) return
        try {
          await act('/group', { action: 'add', name })
          setName('')
        } catch {
          /* the panel reports it */
        }
      }
      return h('div', { className: 'crew-split' },
        h('aside', { className: 'crew-list' },
          h('strong', null, 'Groups'),
          data.groups.map((g) => h('button', {
            key: g.id,
            type: 'button',
            className: `crew-listrow${group?.id === g.id ? ' is-on' : ''}`,
            onClick: () => setSelectedId(g.id),
          }, h('span', { className: 'crew-listrow-name' }, g.name), h('span', { className: 'crew-muted' }, g.brief || ' '))),
          h('div', { className: 'crew-row' },
            h(Input, { value: name, onChange: (e) => setName(e.target.value), placeholder: 'New group' }),
            h(Btn, { onClick: add, disabled: !name.trim() }, 'Add'),
          ),
        ),
        h('div', { className: 'crew-detail' },
          group
            ? h(React.Fragment, null,
                h('div', { className: 'crew-row crew-row--between' },
                  h('div', null, h('div', { className: 'crew-title' }, group.name), h('div', { className: 'crew-muted' }, `${members.length} member${members.length === 1 ? '' : 's'}`)),
                  h(Btn, { tone: 'danger', onClick: () => act('/group', { action: 'remove', id: group.id }) }, 'Remove'),
                ),
                group.brief ? h('p', { className: 'crew-prose' }, group.brief) : null,
                h('div', { className: 'crew-chiplist' }, members.map((m) => h('span', { key: m.id, className: 'crew-chip' }, m.name))),
                h('h3', { className: 'crew-h3' }, 'Merged feed'),
                feed.length
                  ? feed.map((w) => h('article', { key: w.id, className: 'crew-card' },
                      h('div', { className: 'crew-row crew-row--between' },
                        h('div', null, h('div', { className: 'crew-title' }, w.title), h('div', { className: 'crew-muted' }, `${data.members.find((m) => m.id === w.memberId)?.name || 'former member'} · ${when(w.updatedAt)}`)),
                        h(Badge, { work: w }),
                      ),
                      w.report ? h('p', { className: 'crew-prose crew-clamp' }, w.report) : null,
                      h('div', { className: 'crew-row crew-row--end' }, h(Btn, { onClick: () => openSession(w.sessionId) }, 'Open session')),
                    ))
                  : h('p', { className: 'crew-muted' }, 'Nothing in this group yet.'),
              )
            : h('p', { className: 'crew-muted' }, 'No groups yet. Create one, or give a member a group when you hire or edit it.'),
        ),
      )
    }

    function NewWork({ data, act, onClose }) {
      const [memberId, setMemberId] = useState(data.members.filter((m) => !m.archived)[0]?.id || '')
      const [title, setTitle] = useState('')
      const [brief, setBrief] = useState('')
      const submit = async () => {
        try {
          await act('/work', { action: 'dispatch', memberId, title, brief })
          onClose()
        } catch {
          /* the panel reports it */
        }
      }
      return h('div', { className: 'crew-card' },
        h(Field, { label: 'Member' }, h('select', { className: 'crew-input', value: memberId, onChange: (e) => setMemberId(e.target.value) },
          data.members.filter((m) => !m.archived).map((m) => h('option', { key: m.id, value: m.id }, m.name)),
        )),
        h(Field, { label: 'Title' }, h(Input, { value: title, onChange: (e) => setTitle(e.target.value), placeholder: 'optional' })),
        h(Field, { label: 'Brief', hint: 'Complete and self-contained.' }, h(Area, { value: brief, onChange: (e) => setBrief(e.target.value), rows: 6 })),
        h('div', { className: 'crew-row crew-row--end' },
          h(Btn, { onClick: onClose }, 'Cancel'),
          h(Btn, { tone: 'primary', disabled: !memberId || !brief.trim(), onClick: submit }, 'Dispatch'),
        ),
      )
    }

    function Work({ data, act, openSession, onError }) {
      const [creating, setCreating] = useState(false)
      const [selectedId, setSelectedId] = useState('')
      const [filter, setFilter] = useState('all')
      const memberName = (id) => data.members.find((m) => m.id === id)?.name || 'former member'
      const work = data.work.filter((w) => filter === 'all' || (filter === 'needs' ? needsPerson(w) : w.stage === filter))
      const selected = data.work.find((w) => w.id === selectedId)
      return h('div', { className: 'crew-stack' },
        h('div', { className: 'crew-row crew-row--between' },
          h('div', { className: 'crew-row crew-chips' }, ['all', 'needs', 'working', 'ended'].map((f) =>
            h('button', { key: f, type: 'button', className: `crew-chipbtn${filter === f ? ' is-on' : ''}`, onClick: () => setFilter(f) }, f),
          )),
          h(Btn, { onClick: () => setCreating((v) => !v) }, creating ? 'Close' : 'New work'),
        ),
        creating ? h(NewWork, { data, act, onClose: () => setCreating(false) }) : null,
        h('div', { className: 'crew-worklist' },
          work.length
            ? work.map((w) => h('button', {
                key: w.id,
                type: 'button',
                className: `crew-workrow${selectedId === w.id ? ' is-on' : ''}`,
                onClick: () => setSelectedId(w.id),
              },
                h('span', { className: 'crew-workrow-main' }, h('span', { className: 'crew-title' }, w.title), h('span', { className: 'crew-muted' }, `${memberName(w.memberId)} · ${when(w.updatedAt)}`)),
                h(Badge, { work: w }),
              ))
            : h('p', { className: 'crew-muted' }, 'No work here.'),
        ),
        selected
          ? h('article', { className: 'crew-card' },
              h('div', { className: 'crew-row crew-row--between' },
                h('div', null, h('div', { className: 'crew-title' }, selected.title), h('div', { className: 'crew-muted' }, `${memberName(selected.memberId)} · ${when(selected.updatedAt)}`)),
                h(Badge, { work: selected }),
              ),
              h(Question, { work: selected, act, onError }),
              h('p', { className: 'crew-prose' }, selected.brief),
              selected.report ? h('p', { className: 'crew-prose crew-report' }, selected.report) : null,
              selected.supplements?.length ? h('details', { className: 'crew-details' },
                h('summary', null, `Supplements (${selected.supplements.length})`),
                selected.supplements.map((s, i) => h('p', { key: i, className: 'crew-prose crew-muted' }, s.text)),
              ) : null,
              h('div', { className: 'crew-row crew-row--end' },
                h(Btn, { onClick: () => openSession(selected.sessionId) }, 'Open session'),
                h(Btn, { onClick: () => act('/work', { action: 'rerun', id: selected.id }) }, 'Rerun'),
                h(Btn, { tone: 'danger', onClick: () => act('/work', { action: 'stop', id: selected.id }) }, 'Stop'),
              ),
              h(SupplementBox, { id: selected.id, act, onError }),
            )
          : null,
      )
    }

    function SupplementBox({ id, act, onError }) {
      const [text, setText] = useState('')
      return h('div', { className: 'crew-row' },
        h(Input, { value: text, onChange: (e) => setText(e.target.value), placeholder: 'Add a correction or extra requirement…' }),
        h(Btn, {
          disabled: !text.trim(),
          onClick: async () => {
            try {
              await act('/work', { action: 'supplement', id, text })
              setText('')
            } catch (error) {
              onError(error)
            }
          },
        }, 'Send'),
      )
    }

    const SETTINGS_FIELDS = [
      ['models', 'Models', [
        ['provider', 'Provider', 'text', 'inherit'],
        ['model', 'Model', 'text', 'inherit'],
        ['reasoningEffort', 'Reasoning effort', 'text', 'inherit'],
      ]],
      ['delegation', 'Delegation', [['maxParallel', 'Max parallel work', 'number']]],
      ['approvals', 'Approvals', [['default', 'Default policy', 'select', ['workspace-write', 'read-only', 'danger-full-access']]]],
      ['isolation', 'Isolation', [
        ['mode', 'Mode', 'select', ['isolated', 'shared', 'custom']],
        ['root', 'Root directory', 'text', 'empty = inside .dsh-crew'],
        ['prepare', 'Prepare command', 'area', 'Runs once in an empty member directory, e.g. git worktree add "$DSH_CREW_DIR" -b "crew/$DSH_CREW_MEMBER_ID" HEAD'],
      ]],
      ['lead', 'Lead', [['persona', 'Persona', 'area'], ['brief', 'Standing brief', 'area']]],
      ['schedule', 'Schedules', [['timeZone', 'Time zone', 'text', 'IANA, e.g. Europe/Moscow']]],
      ['memory', 'Memory', [['notesMaxChars', 'Notes limit', 'number'], ['skillsMaxChars', 'Skills limit', 'number'], ['activityMax', 'Activity records', 'number']]],
      ['language', 'Language', [['locale', 'Panel language', 'select', ['en', 'ru']]]],
      ['report', 'Reports', [['style', 'Style', 'select', ['summary', 'detailed', 'quiet']]]],
    ]

    function Settings({ data, act, onError }) {
      const [form, setForm] = useState(() => data.settings)
      const [dirty, setDirty] = useState(false)
      const [saving, setSaving] = useState(false)
      const dirtyRef = React.useRef(dirty)
      useEffect(() => {
        dirtyRef.current = dirty
      }, [dirty])
      useEffect(() => {
        // Polling must not discard an edit in progress.
        if (!dirtyRef.current) setForm(data.settings)
      }, [data.settings])
      const setDeep = (group, key) => (event) => {
        const value = event.target.type === 'number' ? Number(event.target.value) : event.target.value
        setForm((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }))
        setDirty(true)
      }
      const save = async () => {
        setSaving(true)
        try {
          await act('/settings', { patch: form })
          setDirty(false)
        } catch (error) {
          onError(error)
        } finally {
          setSaving(false)
        }
      }
      return h('div', { className: 'crew-stack' },
        SETTINGS_FIELDS.map(([group, title, fields]) =>
          h('section', { key: group, className: 'crew-card' },
            h('h3', { className: 'crew-h3' }, title),
            h('div', { className: 'crew-grid' }, fields.map(([key, label, kind, extra]) =>
              h(Field, { key, label, hint: typeof extra === 'string' && group === 'isolation' ? extra : undefined },
                kind === 'select'
                  ? h('select', { className: 'crew-input', value: form[group]?.[key] || '', onChange: setDeep(group, key) },
                      (Array.isArray(extra) ? extra : []).map((option) => h('option', { key: option, value: option }, option)))
                  : kind === 'area'
                    ? h(Area, { value: form[group]?.[key] || '', onChange: setDeep(group, key), rows: 3 })
                    : h(Input, { type: kind === 'number' ? 'number' : 'text', value: form[group]?.[key] ?? '', onChange: setDeep(group, key), placeholder: typeof extra === 'string' ? extra : '' }),
              ),
            )),
          ),
        ),
        h('div', { className: 'crew-row crew-row--end crew-savebar' },
          dirty ? h('span', { className: 'crew-muted' }, 'Unsaved changes') : null,
          h(Btn, { tone: 'primary', disabled: !dirty || saving, onClick: save }, saving ? 'Saving…' : 'Save settings'),
        ),
      )
    }

    // ------------------------------------------------------------------- shell

    const TABS = [
      ['overview', 'Overview'],
      ['members', 'Members'],
      ['groups', 'Groups'],
      ['work', 'Work'],
      ['settings', 'Settings'],
    ]

    function Panel({ openSession }) {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [toast, setToast] = useState('')
      const [tab, setTab] = useState('overview')

      const load = useCallback(async () => {
        try {
          const next = await request('/state')
          setData(next)
          setError('')
        } catch (err) {
          setError(String(err?.message || err))
        }
      }, [])

      useEffect(() => {
        load()
        const interval = setInterval(load, POLL_MS)
        return () => clearInterval(interval)
      }, [load])

      const flash = (message) => {
        setToast(message)
        setTimeout(() => setToast(''), 2500)
      }

      const act = useCallback(async (path, body) => {
        try {
          await request(path, { method: 'POST', body })
          await load()
        } catch (err) {
          flash(String(err?.message || err))
          throw err
        }
      }, [load])
      const safe = (path, body) => act(path, body).catch(() => undefined)

      const openLead = useCallback(async () => {
        try {
          const result = await request('/lead', { method: 'POST', body: {} })
          const opened = await openSession(result.sessionId)
          await load()
          if (!opened) flash('The Lead was created. Refresh the page and open “Crew Lead” from the session list.')
        } catch (err) {
          flash(String(err?.message || err))
        }
      }, [load, openSession])

      return h('div', { className: 'crew-root' },
        h('header', { className: 'crew-head' },
          h('div', null,
            h('div', { className: 'crew-head-title' }, 'Crew'),
            data ? h('div', { className: 'crew-muted' }, `${data.counts.needsPerson} need you · ${data.counts.running} running · ${data.counts.members} members`) : null,
          ),
          h('div', { className: 'crew-row' },
            h(Btn, { tone: 'primary', onClick: openLead }, 'Open Lead'),
            h(Btn, { onClick: load, title: 'Refresh' }, 'Refresh'),
          ),
        ),
        h('nav', { className: 'crew-tabs' }, TABS.map(([key, label]) =>
          h('button', { key, type: 'button', className: `crew-tab${tab === key ? ' is-on' : ''}`, onClick: () => setTab(key) }, label,
            key === 'overview' && data?.counts.needsPerson ? h('span', { className: 'crew-dot' }) : null),
        )),
        error ? h('div', { className: 'crew-error' }, error) : null,
        h('main', { className: 'crew-body' },
          !data
            ? h(Skeleton)
            : tab === 'overview'
              ? h(Overview, { data, act: safe, openSession })
              : tab === 'members'
                ? h(Members, { data, act: safe, openSession, refresh: load, onError: (err) => flash(String(err?.message || err)) })
                : tab === 'groups'
                  ? h(Groups, { data, act: safe, openSession, onError: (err) => flash(String(err?.message || err)) })
                  : tab === 'work'
                  ? h(Work, { data, act: safe, openSession, onError: (err) => flash(String(err?.message || err)) })
                  : h(Settings, { data, act, onError: (err) => flash(String(err?.message || err)) }),
        ),
        toast ? h('div', { className: 'crew-toast' }, toast) : null,
      )
    }

    function SidebarIcon(props) {
      const size = props.size || 18
      return h('span', { style: { display: 'inline-flex', width: size, height: size } },
        h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('circle', { cx: 9, cy: 8, r: 2.6 }),
          h('path', { d: 'M4 19c0-2.8 2.2-4.6 5-4.6s5 1.8 5 4.6' }),
          h('circle', { cx: 16.5, cy: 9.5, r: 1.9 }),
          h('path', { d: 'M14.5 18.4c0-2.1 1.4-3.5 3.2-3.5 1.9 0 3.3 1.4 3.3 3.5' }),
        ),
      )
    }

    const CSS = `
.crew-root{--crew-bg:var(--dsw-alias-bg-base,#fff);--crew-layer:var(--dsw-alias-bg-layer-1,#fafafa);--crew-layer2:var(--dsw-alias-bg-layer-2,#f2f2f2);--crew-border:var(--dsw-alias-border-l1,#e5e5e5);--crew-border2:var(--dsw-alias-border-l2,#d4d4d4);--crew-text:var(--dsw-alias-label-primary,#1a1a1a);--crew-muted:var(--dsw-alias-label-secondary,#666);--crew-brand:var(--dsw-alias-brand-primary,#4c8dff);--crew-err:var(--dsw-alias-state-error-primary,#c33);--crew-ok:var(--dsw-alias-state-success-primary,#2a8a5f);--crew-warn:var(--dsw-alias-state-warn-primary,#9a6b00);--crew-idle:var(--dsw-alias-state-idle-primary,#888);
  display:flex;flex-direction:column;height:100%;min-height:0;width:100%;background:var(--crew-bg);color:var(--crew-text);font-size:13.5px;box-sizing:border-box}
.crew-root *{box-sizing:border-box}
.crew-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;border-bottom:1px solid var(--crew-border)}
.crew-head-title{font-size:15px;font-weight:600}
.crew-muted{color:var(--crew-muted);font-size:12.5px}
.crew-tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--crew-border);background:var(--crew-layer)}
.crew-tab{appearance:none;border:0;background:transparent;color:var(--crew-muted);padding:10px 12px;font:inherit;cursor:pointer;border-bottom:2px solid transparent;display:inline-flex;align-items:center;gap:6px}
.crew-tab.is-on{color:var(--crew-text);border-bottom-color:var(--crew-brand)}
.crew-dot{width:6px;height:6px;border-radius:50%;background:var(--crew-warn);display:inline-block}
.crew-body{flex:1;min-height:0;overflow:auto;padding:18px 20px 28px}
.crew-stack{display:flex;flex-direction:column;gap:14px;max-width:980px}
.crew-section{display:flex;flex-direction:column;gap:8px}
.crew-h2{font-size:13px;font-weight:600;margin:0;letter-spacing:.02em;text-transform:uppercase;color:var(--crew-muted)}
.crew-h3{font-size:13px;font-weight:600;margin:0 0 8px}
.crew-card{border:1px solid var(--crew-border);border-radius:10px;background:var(--crew-layer);padding:14px;display:flex;flex-direction:column;gap:10px}
.crew-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.crew-row--between{justify-content:space-between}
.crew-row--end{justify-content:flex-end}
.crew-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.crew-line{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--crew-border)}
.crew-line-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crew-title{font-weight:500;font-size:13.5px}
.crew-prose{margin:0;line-height:1.5;white-space:pre-wrap;font-size:13px}
.crew-clamp{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.crew-report{border-left:2px solid var(--crew-border2);padding-left:10px}
.crew-btn{appearance:none;border:1px solid var(--crew-border2);background:var(--crew-layer);color:var(--crew-text);border-radius:7px;padding:6px 10px;font:inherit;font-size:12.5px;cursor:pointer}
.crew-btn:hover{background:var(--crew-layer2)}
.crew-btn:disabled{opacity:.45;cursor:default}
.crew-btn--primary{background:var(--crew-brand);border-color:var(--crew-brand);color:#fff}
.crew-btn--danger{color:var(--crew-err)}
.crew-badge{font-size:11px;padding:2px 7px;border-radius:999px;border:1px solid var(--crew-border2);color:var(--crew-muted);white-space:nowrap}
.crew-badge--ok{color:var(--crew-ok);border-color:currentColor}
.crew-badge--err{color:var(--crew-err);border-color:currentColor}
.crew-badge--warn{color:var(--crew-warn);border-color:currentColor}
.crew-badge--run{color:var(--crew-brand);border-color:currentColor}
.crew-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.crew-field-label{font-size:12px;color:var(--crew-muted)}
.crew-hint{font-size:11.5px;color:var(--crew-muted)}
.crew-input,.crew-area{width:100%;border:1px solid var(--crew-border2);border-radius:7px;background:var(--crew-bg);color:var(--crew-text);padding:7px 9px;font:inherit;font-size:13px}
.crew-area{resize:vertical}
.crew-input:focus,.crew-area:focus{outline:2px solid var(--crew-brand);outline-offset:-1px}
.crew-split{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;align-items:start}
.crew-list{display:flex;flex-direction:column;gap:4px}
.crew-listrow{appearance:none;border:1px solid transparent;background:transparent;color:inherit;text-align:left;padding:8px;border-radius:7px;font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:2px}
.crew-listrow:hover{background:var(--crew-layer)}
.crew-listrow.is-on{background:var(--crew-layer2);border-color:var(--crew-border2)}
.crew-listrow-name{font-weight:500}
.crew-detail{min-width:0;display:flex;flex-direction:column;gap:12px}
.crew-worklist{display:flex;flex-direction:column;border:1px solid var(--crew-border);border-radius:10px;overflow:hidden}
.crew-workrow{appearance:none;border:0;border-bottom:1px solid var(--crew-border);background:transparent;color:inherit;text-align:left;font:inherit;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer}
.crew-workrow:last-child{border-bottom:0}
.crew-workrow:hover,.crew-workrow.is-on{background:var(--crew-layer)}
.crew-workrow-main{display:flex;flex-direction:column;gap:2px;min-width:0}
.crew-chipbtn{appearance:none;border:1px solid var(--crew-border2);background:transparent;color:var(--crew-muted);border-radius:999px;padding:3px 9px;font:inherit;font-size:12px;cursor:pointer;text-transform:capitalize}
.crew-chipbtn.is-on{background:var(--crew-layer2);color:var(--crew-text)}
.crew-chiplist{display:flex;flex-wrap:wrap;gap:6px}
.crew-chip{border:1px solid var(--crew-border);border-radius:999px;padding:3px 9px;font-size:12px;color:var(--crew-muted)}
.crew-details{border-top:1px solid var(--crew-border);padding-top:8px}
.crew-details summary{cursor:pointer;color:var(--crew-muted);font-size:12.5px;margin-bottom:8px}
.crew-empty{color:var(--crew-muted);padding:24px 0}
.crew-error{border:1px solid var(--crew-err);color:var(--crew-err);border-radius:8px;margin:12px 20px 0;padding:8px 10px;font-size:12.5px}
.crew-toast{position:absolute;right:16px;bottom:16px;background:var(--crew-layer2);border:1px solid var(--crew-border2);border-radius:8px;padding:8px 10px;font-size:12.5px;max-width:320px}
.crew-savebar{padding-top:4px}
.crew-question{border:1px solid var(--crew-warn);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;background:transparent}
.crew-question-text{font-weight:500;line-height:1.4}
.crew-root{position:relative}
@media (max-width:760px){.crew-split{grid-template-columns:1fr}}
`

    return {
      inject: ['slots', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        /**
         * Open a Session only after the catalog actually lists it. A freshly created Session
         * can take a moment to appear; opening an unlisted id falls through to DSH's
         * "choose workspace" flow and silently opens a different chat.
         */
        const openSession = async (sessionId) => {
          if (!sessionId) return false
          for (let attempt = 0; attempt < 8; attempt++) {
            try {
              const snapshot = ctx.sessions.list.getSnapshot()
              if (snapshot.phase === 'ready' && snapshot.byId[sessionId]) {
                ctx.uiWorkspace.openSession(sessionId)
                return true
              }
              await ctx.sessions.refresh()
            } catch {
              /* retry */
            }
            await new Promise((resolve) => setTimeout(resolve, 250))
          }
          return false
        }
        const style = React.createElement('style', null, CSS)
        const wrap = (Component) => function CrewMount(props) {
          return h(React.Fragment, null, style, h(Component, { ...props, openSession }))
        }
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'crew', order: 7, label: () => 'Crew' }, SidebarIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'crew' }, wrap(Panel)))
      },
    }
  },
})
