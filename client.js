/**
 * Crew Web panel.
 *
 * The panel follows the host's own UI rules (dsh-doc `references/practices.md`): it renders in a slot as
 * React, styles with `--dsw-alias-*` / `--dsw-radius-*` / `--dsw-focus-ring-*` tokens only, copies the
 * host's markup and measurements instead of importing a Client package, and routes every visible string
 * through the Client locale service. The tab strip, section headers, list rows and buttons mirror the
 * Plugin Manager and the Plugins settings section, which are the host's management references.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-crew',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const NS = 'dshCrew'
    const API = '/api/crew'
    const POLL_MS = 4000

    // ------------------------------------------------------------------- copy

    const en = {
      'app.title': 'Crew',
      'app.summary': '{need} need you · {working} working · {members} members',
      'app.summaryQuiet': 'Nothing needs you',
      'action.openLead': 'Open Lead',
      'action.refresh': 'Refresh',
      'action.hire': 'Hire',
      'action.cancel': 'Cancel',
      'action.save': 'Save',
      'action.saving': 'Saving…',
      'action.saved': 'Saved',
      'action.done': 'Done',
      'action.rerun': 'Rerun',
      'action.stop': 'Stop',
      'action.send': 'Send',
      'action.answer': 'Answer',
      'action.openSession': 'Open session',
      'action.archive': 'Archive',
      'action.edit': 'Edit',
      'action.close': 'Close',
      'action.remove': 'Remove',
      'action.add': 'Add',
      'action.newWork': 'New work',
      'action.dispatch': 'Dispatch',
      'action.members': 'Members',
      'tab.overview': 'Overview',
      'tab.members': 'Members',
      'tab.groups': 'Groups',
      'tab.work': 'Work',
      'tab.settings': 'Settings',
      'tabs.label': 'Crew sections',
      'section.needsYou': 'Needs you',
      'section.working': 'Working',
      'section.crew': 'Crew',
      'section.feed': 'Recent work',
      'section.settings': 'Settings',
      'empty.needsYou': 'Nothing needs you.',
      'empty.working': 'Nothing is working.',
      'empty.members': 'No members yet. Hire one, or ask the Lead to hire one.',
      'empty.groups': 'No groups yet. Create one, or give a member a group.',
      'empty.work': 'No work here.',
      'empty.feed': 'Nothing in this group yet.',
      'empty.overview': 'Ask the Lead for something, or dispatch work to a member.',
      'stage.person/answer': 'Awaiting answer',
      'stage.person/review': 'Awaiting review',
      'stage.person/blocked': 'Blocked',
      'stage.person/failed': 'Failed',
      'stage.working/queued': 'Queued',
      'stage.working': 'Working',
      'stage.ended': 'Ended',
      'question.waiting': 'Waiting on you',
      'question.placeholder': 'Your answer…',
      'field.name': 'Name',
      'field.nameHint': 'One word is enough.',
      'field.role': 'Role',
      'field.group': 'Group',
      'field.groupHint': 'Optional. Groups organize the roster.',
      'field.brief': 'Brief',
      'field.briefHint': 'How this person works. It is the only context they get for a task.',
      'field.directory': 'Directory',
      'field.directoryHint': 'Empty uses the isolation setting.',
      'field.provider': 'Provider',
      'field.model': 'Model',
      'field.reasoning': 'Reasoning',
      'field.approval': 'Approval',
      'field.inherit': 'Inherit',
      'field.notes': 'Standing notes',
      'field.notesHint': 'Injected into this member’s next work.',
      'field.skills': 'Skills handbook',
      'field.skillsHint': 'Practices this member follows.',
      'field.member': 'Member',
      'field.title': 'Title',
      'field.workBrief': 'Brief',
      'field.workBriefHint': 'Complete and self-contained.',
      'field.supplement': 'Add a correction or extra requirement…',
      'field.newGroup': 'New group',
      'member.notes': 'Notes and skills',
      'member.details': 'Model, directory and permissions',
      'member.archived': 'archived',
      'members.title': 'Members',
      'groups.title': 'Groups',
      'work.title': 'Work',
      'work.filter.all': 'All',
      'work.filter.needs': 'Needs you',
      'work.filter.working': 'Working',
      'work.filter.ended': 'Ended',
      'work.supplements': 'Supplements',
      'form.hireTitle': 'Hire a member',
      'form.editTitle': 'Edit member',
      'error.plugin': 'Plugin error — {where} ({age} ago): {message}',
      'error.load': 'Could not load the panel.',
      'settings.savebar': 'Unsaved changes',
      'settings.models': 'Models',
      'settings.delegation': 'Delegation',
      'settings.maxParallel': 'Max parallel work',
      'settings.approvals': 'Approvals',
      'settings.defaultPolicy': 'Default policy',
      'settings.isolation': 'Isolation',
      'settings.mode': 'Mode',
      'settings.root': 'Root directory',
      'settings.rootHint': 'Empty means inside the state directory.',
      'settings.prepare': 'Prepare command',
      'settings.prepareHint': 'Runs once in an empty member directory, for example: git worktree add "$DSH_CREW_DIR" -b "crew/$DSH_CREW_MEMBER_ID" HEAD',
      'settings.lead': 'Lead',
      'settings.persona': 'Persona',
      'settings.brief': 'Standing brief',
      'settings.schedule': 'Schedules',
      'settings.timeZone': 'Time zone',
      'settings.timeZoneHint': 'IANA name, for example Europe/Moscow',
      'settings.memory': 'Memory',
      'settings.notesLimit': 'Notes limit',
      'settings.skillsLimit': 'Skills limit',
      'settings.activityLimit': 'Activity records',
      'settings.language': 'Language',
      'settings.localeLabel': 'Panel language',
      'settings.report': 'Reports',
      'settings.reportStyle': 'Style',
      'field.rolePlaceholder': 'researcher',
      'field.groupPlaceholder': 'optional',
      'age.now': 'now',
      'age.minutes': '{n}m',
      'age.hours': '{n}h',
      'age.days': '{n}d',
    }
    const ru = {
      'app.title': 'Crew',
      'app.summary': '{need} ждут вас · {working} в работе · {members} участников',
      'app.summaryQuiet': 'Вас ничего не ждёт',
      'action.openLead': 'Открыть Лида',
      'action.refresh': 'Обновить',
      'action.hire': 'Нанять',
      'action.cancel': 'Отмена',
      'action.save': 'Сохранить',
      'action.saving': 'Сохранение…',
      'action.saved': 'Сохранено',
      'action.done': 'Готово',
      'action.rerun': 'Перезапустить',
      'action.stop': 'Остановить',
      'action.send': 'Отправить',
      'action.answer': 'Ответить',
      'action.openSession': 'Открыть сессию',
      'action.archive': 'В архив',
      'action.edit': 'Изменить',
      'action.close': 'Закрыть',
      'action.remove': 'Удалить',
      'action.add': 'Добавить',
      'action.newWork': 'Новая работа',
      'action.dispatch': 'Поручить',
      'action.members': 'Участники',
      'tab.overview': 'Обзор',
      'tab.members': 'Участники',
      'tab.groups': 'Группы',
      'tab.work': 'Работа',
      'tab.settings': 'Настройки',
      'tabs.label': 'Разделы Crew',
      'section.needsYou': 'Ждут вас',
      'section.working': 'В работе',
      'section.crew': 'Команда',
      'section.feed': 'Последняя работа',
      'section.settings': 'Настройки',
      'empty.needsYou': 'Вас ничего не ждёт.',
      'empty.working': 'Сейчас ничего не выполняется.',
      'empty.members': 'Участников пока нет. Наймите одного или попросите Лида.',
      'empty.groups': 'Групп пока нет. Создайте группу или назначьте её участнику.',
      'empty.work': 'Здесь нет работы.',
      'empty.feed': 'В этой группе пока ничего нет.',
      'empty.overview': 'Попросите Лида о чём-нибудь или поручите работу участнику.',
      'stage.person/answer': 'Ждёт ответа',
      'stage.person/review': 'Ждёт проверки',
      'stage.person/blocked': 'Заблокировано',
      'stage.person/failed': 'Ошибка',
      'stage.working/queued': 'В очереди',
      'stage.working': 'В работе',
      'stage.ended': 'Завершено',
      'question.waiting': 'Ждёт вас',
      'question.placeholder': 'Ваш ответ…',
      'field.name': 'Имя',
      'field.nameHint': 'Достаточно одного слова.',
      'field.role': 'Роль',
      'field.group': 'Группа',
      'field.groupHint': 'Необязательно. Группы упорядочивают состав.',
      'field.brief': 'Бриф',
      'field.briefHint': 'Как работает этот человек. Это единственный контекст задачи.',
      'field.directory': 'Каталог',
      'field.directoryHint': 'Пусто — используется настройка изоляции.',
      'field.provider': 'Провайдер',
      'field.model': 'Модель',
      'field.reasoning': 'Рассуждение',
      'field.approval': 'Разрешения',
      'field.inherit': 'Наследовать',
      'field.notes': 'Постоянные заметки',
      'field.notesHint': 'Добавляются в следующую работу участника.',
      'field.skills': 'Справочник навыков',
      'field.skillsHint': 'Практики, которых придерживается участник.',
      'field.member': 'Участник',
      'field.title': 'Название',
      'field.workBrief': 'Бриф',
      'field.workBriefHint': 'Полный и самодостаточный.',
      'field.supplement': 'Поправка или дополнительное требование…',
      'field.newGroup': 'Новая группа',
      'member.notes': 'Заметки и навыки',
      'member.details': 'Модель, каталог и разрешения',
      'member.archived': 'в архиве',
      'members.title': 'Участники',
      'groups.title': 'Группы',
      'work.title': 'Работа',
      'work.filter.all': 'Всё',
      'work.filter.needs': 'Ждут вас',
      'work.filter.working': 'В работе',
      'work.filter.ended': 'Завершено',
      'work.supplements': 'Дополнения',
      'form.hireTitle': 'Нанять участника',
      'form.editTitle': 'Изменить участника',
      'error.plugin': 'Ошибка плагина — {where} ({age} назад): {message}',
      'error.load': 'Не удалось загрузить панель.',
      'settings.savebar': 'Есть несохранённые изменения',
      'settings.models': 'Модели',
      'settings.delegation': 'Делегирование',
      'settings.maxParallel': 'Параллельных задач',
      'settings.approvals': 'Разрешения',
      'settings.defaultPolicy': 'Политика по умолчанию',
      'settings.isolation': 'Изоляция',
      'settings.mode': 'Режим',
      'settings.root': 'Корневой каталог',
      'settings.rootHint': 'Пусто — внутри каталога состояния.',
      'settings.prepare': 'Команда подготовки',
      'settings.prepareHint': 'Выполняется один раз в пустом каталоге участника, например: git worktree add "$DSH_CREW_DIR" -b "crew/$DSH_CREW_MEMBER_ID" HEAD',
      'settings.lead': 'Лид',
      'settings.persona': 'Персона',
      'settings.brief': 'Постоянный бриф',
      'settings.schedule': 'Расписания',
      'settings.timeZone': 'Часовой пояс',
      'settings.timeZoneHint': 'Имя IANA, например Europe/Moscow',
      'settings.memory': 'Память',
      'settings.notesLimit': 'Лимит заметок',
      'settings.skillsLimit': 'Лимит навыков',
      'settings.activityLimit': 'Записей активности',
      'settings.language': 'Язык',
      'settings.localeLabel': 'Язык панели',
      'settings.report': 'Отчёты',
      'settings.reportStyle': 'Стиль',
      'field.rolePlaceholder': 'researcher',
      'field.groupPlaceholder': 'необязательно',
      'age.now': 'сейчас',
      'age.minutes': '{n} мин',
      'age.hours': '{n} ч',
      'age.days': '{n} д',
    }

    const fill = (template, vars) =>
      vars ? String(template).replace(/\{(\w+)\}/g, (match, key) => (vars[key] ?? match)) : String(template)
    /** Replaced in `apply` with the locale service binding; the dictionary is the fallback. */
    let t = (key, vars) => fill(en[key] ?? key, vars)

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
      if (diff < 60_000) return t('age.now')
      if (diff < 3_600_000) return t('age.minutes', { n: Math.floor(diff / 60_000) })
      if (diff < 86_400_000) return t('age.hours', { n: Math.floor(diff / 3_600_000) })
      return t('age.days', { n: Math.floor(diff / 86_400_000) })
    }

    /** One tone per stage, so every view colours the same state the same way. */
    const TONE = {
      'person/answer': 'warn',
      'person/review': 'warn',
      'person/blocked': 'error',
      'person/failed': 'error',
      'working/queued': 'quiet',
      working: 'business',
      ended: 'quiet',
    }
    const isPerson = (work) => typeof work?.stage === 'string' && work.stage.startsWith('person/')
    const stageText = (work) => t(`stage.${work?.stage ?? 'ended'}`)

    // ------------------------------------------------------------- primitives
    // Copied from the host's management pages: same measurements, same tokens, host classes renamed.

    function Button({ children, onClick, variant = 'ghost', disabled, type = 'button', title }) {
      return h('button', { className: 'cr-btn', 'data-variant': variant, onClick, disabled: disabled || undefined, title, type }, children)
    }

    function Tag({ tone, children }) {
      return h('span', { className: 'cr-tag', ...(tone ? { 'data-tone': tone } : {}) }, children)
    }

    function Section({ title, count, action, children }) {
      return h(
        'section',
        { className: 'cr-section' },
        h(
          'header',
          { className: 'cr-section-head' },
          h('h2', { className: 'cr-section-title' }, title),
          count !== undefined && count !== null ? h('span', { className: 'cr-section-count' }, count) : null,
          action ? h('div', { className: 'cr-section-action' }, action) : null,
        ),
        children,
      )
    }

    function Hint({ children }) {
      return h('p', { className: 'cr-hint' }, children)
    }

    function Empty({ children }) {
      return h('p', { className: 'cr-empty' }, children)
    }

    /** A management list row: hover surface, title and one-line description, trailing controls. */
    function Row({ title, description, end, onClick, active, children }) {
      const content = [
        h('div', { className: 'cr-row-main', key: 'main' },
          h('div', { className: 'cr-row-title' }, title),
          description ? h('div', { className: 'cr-row-desc' }, description) : null,
          children || null),
        end ? h('div', { className: 'cr-row-end', key: 'end' }, end) : null,
      ]
      if (!onClick) return h('div', { className: 'cr-row', 'data-active': active ? 'true' : undefined }, content)
      return h(
        'button',
        { className: 'cr-row', type: 'button', 'data-clickable': 'true', 'data-active': active ? 'true' : undefined, onClick },
        content,
      )
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'cr-field' },
        h('span', { className: 'cr-field-label' }, label),
        children,
        hint ? h('span', { className: 'cr-field-hint' }, hint) : null)
    }

    const Input = (props) => h('input', { className: 'cr-input', ...props })
    const Area = (props) => h('textarea', { className: 'cr-textarea', rows: 3, ...props })
    const Select = (props) => h('select', { className: 'cr-input', ...props })

    function Skeleton() {
      return h('div', { className: 'cr-skeleton', 'aria-hidden': 'true' })
    }

    /**
     * The tab strip. Roles and keyboard behaviour follow the host's own settings tabs: one tab in the
     * tab order, Left/Right move between them, Home/End jump to the ends.
     */
    function Tabs({ items, value, onChange }) {
      const index = Math.max(0, items.findIndex(([id]) => id === value))
      const onKeyDown = (event) => {
        const move = event.key === 'ArrowRight' ? (index + 1) % items.length
          : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length
            : event.key === 'Home' ? 0
              : event.key === 'End' ? items.length - 1
                : undefined
        if (move === undefined) return
        event.preventDefault()
        onChange(items[move][0])
        const next = event.currentTarget.querySelectorAll('[role="tab"]')[move]
        next?.focus()
      }
      return h('div', { className: 'cr-tabs', role: 'tablist', 'aria-label': t('tabs.label'), onKeyDown }, items.map(([id, label, dot]) =>
        h('button', {
          key: id,
          id: `cr-tab-${id}`,
          type: 'button',
          role: 'tab',
          className: 'cr-tab',
          'data-active': value === id ? 'true' : undefined,
          'aria-selected': value === id,
          'aria-controls': 'cr-panel',
          tabIndex: value === id ? 0 : -1,
          onClick: () => onChange(id),
        }, label, dot ? h('span', { className: 'cr-tab-dot', 'aria-hidden': 'true' }) : null)))
    }

    // ------------------------------------------------------------------ views

    /** The one question a piece of work waits on, with the control that answers it. */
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
      return h('div', { className: 'cr-question' },
        h('div', { className: 'cr-question-head' }, h(Tag, { tone: 'warn' }, t('question.waiting'))),
        h('p', { className: 'cr-question-text' }, question),
        h('div', { className: 'cr-inline' },
          h(Input, {
            value: answer,
            placeholder: t('question.placeholder'),
            onChange: (event) => setAnswer(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void submit()
              }
            },
          }),
          h(Button, { variant: 'primary', disabled: !answer.trim(), onClick: submit }, t('action.answer')),
        ))
    }

    /** One work item: title, who and when, its stage, and the actions a person can take on it. */
    function WorkRow({ work, memberName, act, openSession }) {
      const actions = [
        work.sessionId ? h(Button, { key: 'open', onClick: () => openSession(work.sessionId) }, t('action.openSession')) : null,
        isPerson(work) ? h(Button, { key: 'done', onClick: () => act('/work', { action: 'settle', id: work.id, status: 'done' }) }, t('action.done')) : null,
        h(Button, { key: 'rerun', onClick: () => act('/work', { action: 'rerun', id: work.id }) }, t('action.rerun')),
        h(Button, { key: 'stop', variant: 'danger', onClick: () => act('/work', { action: 'stop', id: work.id }) }, t('action.stop')),
      ].filter(Boolean)
      return h(Row, {
        title: work.title,
        description: [memberName, when(work.updatedAt)].filter(Boolean).join(' · '),
        end: h('div', { className: 'cr-inline' }, h(Tag, { tone: TONE[work.stage] || 'quiet' }, stageText(work))),
      },
        h(Question, { work, act, onError: () => undefined }),
        work.report ? h('p', { className: 'cr-row-prose' }, work.report) : null,
        h('div', { className: 'cr-row-actions' }, actions))
    }

    function Overview({ data, act, openSession }) {
      const memberName = (id) => data.members.find((m) => m.id === id)?.name || '—'
      const needs = data.work.filter(isPerson)
      const working = data.work.filter((w) => w.stage === 'working' || w.stage === 'working/queued')
      return h('div', { className: 'cr-stack' },
        h(Section, { title: t('section.needsYou'), count: needs.length },
          needs.length
            ? needs.map((work) => h(WorkRow, { key: work.id, work, memberName: memberName(work.memberId), act, openSession }))
            : h(Empty, null, t('empty.needsYou'))),
        h(Section, { title: t('section.working'), count: working.length },
          working.length
            ? working.map((work) => h(Row, {
                key: work.id,
                title: work.title,
                description: memberName(work.memberId),
                end: h(Tag, { tone: TONE[work.stage] || 'quiet' }, stageText(work)),
              }))
            : h(Empty, null, t('empty.working'))),
        h(Section, { title: t('section.crew'), count: data.counts.members },
          data.members.length
            ? h('div', { className: 'cr-chips' }, data.members.map((m) =>
                h(Tag, { key: m.id }, m.groupName ? `${m.name} · ${m.groupName}` : m.name)))
            : h(Empty, null, t('empty.members'))))
    }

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
      return h('div', { className: 'cr-form' },
        h(Field, { label: t('field.name'), hint: t('field.nameHint') },
          h(Input, { value: form.name, onChange: set('name'), autoFocus: !initial })),
        h(Field, { label: t('field.role') }, h(Input, { value: form.role, onChange: set('role'), placeholder: t('field.rolePlaceholder') })),
        h(Field, { label: t('field.group'), hint: t('field.groupHint') },
          h(Input, { value: form.group, onChange: set('group'), placeholder: groups.map((g) => g.name).join(', ') })),
        h(Field, { label: t('field.brief'), hint: t('field.briefHint') },
          h(Area, { value: form.brief, onChange: set('brief'), rows: 5 })),
        h('details', { className: 'cr-details' },
          h('summary', null, t('member.details')),
          h('div', { className: 'cr-form-grid' },
            h(Field, { label: t('field.directory'), hint: t('field.directoryHint') },
              h(Input, { value: form.cwd, onChange: set('cwd') })),
            h(Field, { label: t('field.provider') }, h(Input, { value: form.provider, onChange: set('provider'), placeholder: t('field.inherit') })),
            h(Field, { label: t('field.model') }, h(Input, { value: form.model, onChange: set('model'), placeholder: t('field.inherit') })),
            h(Field, { label: t('field.reasoning') }, h(Input, { value: form.reasoningEffort, onChange: set('reasoningEffort'), placeholder: t('field.inherit') })),
            h(Field, { label: t('field.approval') },
              h(Select, { value: form.approval, onChange: set('approval') },
                h('option', { value: '' }, t('field.inherit')),
                h('option', { value: 'read-only' }, 'read-only'),
                h('option', { value: 'workspace-write' }, 'workspace-write'),
                h('option', { value: 'danger-full-access' }, 'danger-full-access'))))),
        h('div', { className: 'cr-form-actions' },
          h(Button, { onClick: onCancel }, t('action.cancel')),
          h(Button, { variant: 'primary', disabled: busy || !form.name.trim(), onClick: () => onSave(form) },
            initial ? t('action.save') : t('action.hire'))))
    }

    function MemberNotes({ member, onError }) {
      const [notes, setNotes] = useState(member.note || '')
      const [skills, setSkills] = useState(member.skill || '')
      const [saved, setSaved] = useState(false)
      useEffect(() => {
        setNotes(member.note || '')
        setSkills(member.skill || '')
        setSaved(false)
      }, [member.id, member.note, member.skill])
      const save = async () => {
        try {
          await request('/note', { method: 'POST', body: { id: member.id, notes, skills } })
          setSaved(true)
        } catch (error) {
          onError(error)
        }
      }
      return h('details', { className: 'cr-details' },
        h('summary', null, t('member.notes')),
        h(Field, { label: t('field.notes'), hint: t('field.notesHint') }, h(Area, { value: notes, onChange: (e) => setNotes(e.target.value), rows: 4 })),
        h(Field, { label: t('field.skills'), hint: t('field.skillsHint') }, h(Area, { value: skills, onChange: (e) => setSkills(e.target.value), rows: 4 })),
        h('div', { className: 'cr-form-actions' },
          saved ? h('span', { className: 'cr-hint' }, t('action.saved')) : null,
          h(Button, { onClick: save }, t('action.save'))))
    }

    function Members({ data, act, openSession, onError }) {
      const [hiring, setHiring] = useState(false)
      const [editing, setEditing] = useState(false)
      const [selectedId, setSelectedId] = useState('')
      const members = data.members.filter((m) => !m.archived)
      const selected = members.find((m) => m.id === selectedId) || members[0]
      const save = async (id, form) => {
        if (id) await act('/member', { action: 'update', id, ...form })
        else await act('/member', { action: 'add', ...form })
        setHiring(false)
        setEditing(false)
      }
      if (hiring) {
        return h('div', { className: 'cr-stack' },
          h(Section, { title: t('form.hireTitle') },
            h(MemberForm, { groups: data.groups, busy: false, onCancel: () => setHiring(false), onSave: (form) => save('', form) })))
      }
      return h('div', { className: 'cr-stack' },
        h(Section, {
          title: t('members.title'),
          count: members.length,
          action: h(Button, { variant: 'primary', onClick: () => { setHiring(true); setEditing(false) } }, t('action.hire')),
        },
          members.length
            ? members.map((m) => h(Row, {
                key: m.id,
                title: m.name,
                description: m.role,
                active: selected?.id === m.id,
                onClick: () => { setSelectedId(m.id); setEditing(false) },
                end: m.groupName ? h(Tag, null, m.groupName) : null,
              }))
            : h(Empty, null, t('empty.members'))),
        selected
          ? h(Section, {
              title: selected.name,
              action: h('div', { className: 'cr-inline' },
                selected.sessionId ? h(Button, { onClick: () => openSession(selected.sessionId) }, t('action.openSession')) : null,
                h(Button, { onClick: () => setEditing((v) => !v) }, editing ? t('action.close') : t('action.edit'))),
            },
              editing
                ? h(MemberForm, {
                    initial: selected,
                    groups: data.groups,
                    busy: false,
                    onCancel: () => setEditing(false),
                    onSave: (form) => save(selected.id, form),
                  })
                : h('div', { className: 'cr-stack' },
                    selected.brief ? h('p', { className: 'cr-prose' }, selected.brief) : null,
                    h(MemberNotes, { member: selected, onError }),
                    h('div', { className: 'cr-form-actions' },
                      h(Button, {
                        variant: 'danger',
                        onClick: async () => {
                          try {
                            await act('/member', { action: 'archive', id: selected.id })
                          } catch (error) {
                            onError(error)
                          }
                        },
                      }, t('action.archive')))))
          : null)
    }

    function Groups({ data, act, openSession }) {
      const [selectedId, setSelectedId] = useState('')
      const [name, setName] = useState('')
      const group = data.groups.find((g) => g.id === selectedId) || data.groups[0]
      const members = group ? data.members.filter((m) => m.groupId === group.id) : []
      const feed = group ? data.work.filter((w) => w.groupId === group.id) : []
      const add = async () => {
        if (!name.trim()) return
        await act('/group', { action: 'add', name })
        setName('')
      }
      return h('div', { className: 'cr-stack' },
        h(Section, { title: t('groups.title'), count: data.groups.length },
          data.groups.length
            ? data.groups.map((g) => h(Row, {
                key: g.id,
                title: g.name,
                description: g.brief,
                active: group?.id === g.id,
                onClick: () => setSelectedId(g.id),
              }))
            : h(Empty, null, t('empty.groups')),
          h('div', { className: 'cr-inline cr-inline-end' },
            h(Input, { value: name, placeholder: t('field.newGroup'), onChange: (e) => setName(e.target.value) }),
            h(Button, { disabled: !name.trim(), onClick: add }, t('action.add')))),
        group
          ? h(Section, {
              title: group.name,
              count: members.length,
              action: h(Button, { variant: 'danger', onClick: () => act('/group', { action: 'remove', id: group.id }) }, t('action.remove')),
            },
              group.brief ? h('p', { className: 'cr-prose' }, group.brief) : null,
              members.length ? h('div', { className: 'cr-chips' }, members.map((m) => h(Tag, { key: m.id }, m.name))) : null,
              feed.length
                ? feed.map((w) => h(WorkRow, { key: w.id, work: w, memberName: data.members.find((m) => m.id === w.memberId)?.name || '—', act, openSession }))
                : h(Empty, null, t('empty.feed')))
          : null)
    }

    function NewWork({ data, act, onClose }) {
      const [memberId, setMemberId] = useState(data.members.filter((m) => !m.archived)[0]?.id || '')
      const [title, setTitle] = useState('')
      const [brief, setBrief] = useState('')
      return h('div', { className: 'cr-form' },
        h(Field, { label: t('field.member') },
          h(Select, { value: memberId, onChange: (e) => setMemberId(e.target.value) },
            data.members.filter((m) => !m.archived).map((m) => h('option', { key: m.id, value: m.id }, m.name)))),
        h(Field, { label: t('field.title') }, h(Input, { value: title, onChange: (e) => setTitle(e.target.value) })),
        h(Field, { label: t('field.workBrief'), hint: t('field.workBriefHint') },
          h(Area, { value: brief, onChange: (e) => setBrief(e.target.value), rows: 6 })),
        h('div', { className: 'cr-form-actions' },
          h(Button, { onClick: onClose }, t('action.cancel')),
          h(Button, {
            variant: 'primary',
            disabled: !memberId || !brief.trim(),
            onClick: async () => {
              await act('/work', { action: 'dispatch', memberId, title, brief })
              onClose()
            },
          }, t('action.dispatch'))))
    }

    function Supplement({ work, act }) {
      const [text, setText] = useState('')
      return h('div', { className: 'cr-inline cr-inline-end' },
        h(Input, { value: text, placeholder: t('field.supplement'), onChange: (e) => setText(e.target.value) }),
        h(Button, {
          disabled: !text.trim(),
          onClick: async () => {
            await act('/work', { action: 'supplement', id: work.id, text })
            setText('')
          },
        }, t('action.send')))
    }

    function Work({ data, act, openSession }) {
      const [creating, setCreating] = useState(false)
      const [filter, setFilter] = useState('all')
      const [selectedId, setSelectedId] = useState('')
      const memberName = (id) => data.members.find((m) => m.id === id)?.name || '—'
      const filtered = data.work.filter((w) => filter === 'all'
        || (filter === 'needs' ? isPerson(w) : filter === 'working' ? (w.stage === 'working' || w.stage === 'working/queued') : w.stage === 'ended'))
      const selected = data.work.find((w) => w.id === selectedId)
      const filters = [['all', t('work.filter.all')], ['needs', t('work.filter.needs')], ['working', t('work.filter.working')], ['ended', t('work.filter.ended')]]
      return h('div', { className: 'cr-stack' },
        h(Section, {
          title: t('work.title'),
          count: filtered.length,
          action: h(Button, { variant: 'primary', onClick: () => setCreating((v) => !v) }, creating ? t('action.close') : t('action.newWork')),
        },
          creating ? h(NewWork, { data, act, onClose: () => setCreating(false) }) : null,
          h('div', { className: 'cr-filters' }, filters.map(([id, label]) =>
            h('button', {
              key: id,
              type: 'button',
              className: 'cr-filter',
              'data-active': filter === id ? 'true' : undefined,
              onClick: () => setFilter(id),
            }, label))),
          filtered.length
            ? filtered.map((w) => h(Row, {
                key: w.id,
                title: w.title,
                description: [memberName(w.memberId), when(w.updatedAt)].join(' · '),
                active: selectedId === w.id,
                onClick: () => setSelectedId(w.id),
                end: h(Tag, { tone: TONE[w.stage] || 'quiet' }, stageText(w)),
              }))
            : h(Empty, null, t('empty.work'))),
        selected
          ? h(Section, {
              title: selected.title,
              action: h('div', { className: 'cr-inline' },
                selected.sessionId ? h(Button, { onClick: () => openSession(selected.sessionId) }, t('action.openSession')) : null,
                h(Button, { onClick: () => act('/work', { action: 'rerun', id: selected.id }) }, t('action.rerun')),
                h(Button, { variant: 'danger', onClick: () => act('/work', { action: 'stop', id: selected.id }) }, t('action.stop'))),
            },
              h(Question, { work: selected, act, onError: () => undefined }),
              h('p', { className: 'cr-prose' }, selected.brief),
              selected.report ? h('p', { className: 'cr-prose cr-prose-quiet' }, selected.report) : null,
              selected.supplements?.length
                ? h('details', { className: 'cr-details' },
                    h('summary', null, `${t('work.supplements')} (${selected.supplements.length})`),
                    selected.supplements.map((s, i) => h('p', { key: i, className: 'cr-prose cr-prose-quiet' }, s.text)))
                : null,
              h(Supplement, { work: selected, act }))
          : null)
    }

    /** Settings groups: [group, title key, fields[field, label key, control, extra]]. */
    const SETTINGS = [
      ['models', 'settings.models', [
        ['provider', 'field.provider', 'text', 'field.inherit'],
        ['model', 'field.model', 'text', 'field.inherit'],
        ['reasoningEffort', 'field.reasoning', 'text', 'field.inherit'],
      ]],
      ['delegation', 'settings.delegation', [['maxParallel', 'settings.maxParallel', 'number']]],
      ['approvals', 'settings.approvals', [['default', 'settings.defaultPolicy', 'select', ['workspace-write', 'read-only', 'danger-full-access']]]],
      ['isolation', 'settings.isolation', [
        ['mode', 'settings.mode', 'select', ['isolated', 'shared', 'custom']],
        ['root', 'settings.root', 'text', 'settings.rootHint'],
        ['prepare', 'settings.prepare', 'area', 'settings.prepareHint'],
      ]],
      ['lead', 'settings.lead', [['persona', 'settings.persona', 'area'], ['brief', 'settings.brief', 'area']]],
      ['schedule', 'settings.schedule', [['timeZone', 'settings.timeZone', 'text', 'settings.timeZoneHint']]],
      ['memory', 'settings.memory', [
        ['notesMaxChars', 'settings.notesLimit', 'number'],
        ['skillsMaxChars', 'settings.skillsLimit', 'number'],
        ['activityMax', 'settings.activityLimit', 'number'],
      ]],
      ['language', 'settings.language', [['locale', 'settings.localeLabel', 'select', ['en', 'ru']]]],
      ['report', 'settings.report', [['style', 'settings.reportStyle', 'select', ['summary', 'detailed', 'quiet']]]],
    ]

    function Settings({ data, act }) {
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
        } finally {
          setSaving(false)
        }
      }
      return h('div', { className: 'cr-stack' },
        SETTINGS.map(([group, title, fields]) => h(Section, { key: group, title: t(title) },
          h('div', { className: 'cr-form-grid' }, fields.map(([key, label, kind, extra]) =>
            h(Field, {
              key,
              label: t(label),
              // A string `extra` is either a hint key or a placeholder; hints read as sentences.
              hint: typeof extra === 'string' && extra.startsWith('settings.') ? t(extra) : undefined,
            },
              kind === 'select'
                ? h(Select, { value: form[group]?.[key] || '', onChange: setDeep(group, key) },
                    (Array.isArray(extra) ? extra : []).map((option) => h('option', { key: option, value: option }, option)))
                : kind === 'area'
                  ? h(Area, { value: form[group]?.[key] || '', onChange: setDeep(group, key), rows: 3 })
                  : h(Input, {
                      type: kind === 'number' ? 'number' : 'text',
                      value: form[group]?.[key] ?? '',
                      onChange: setDeep(group, key),
                      placeholder: typeof extra === 'string' && !extra.startsWith('settings.') ? t(extra) : '',
                    })))))),
        h('div', { className: 'cr-savebar' },
          dirty ? h('span', { className: 'cr-hint' }, t('settings.savebar')) : null,
          h(Button, { variant: 'primary', disabled: !dirty || saving, onClick: save }, saving ? t('action.saving') : t('action.save'))))
    }

    // ------------------------------------------------------------------- shell

    function Panel({ openSession }) {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [toast, setToast] = useState('')
      const [tab, setTab] = useState('overview')

      const load = useCallback(async () => {
        try {
          setData(await request('/state'))
          setError('')
        } catch (err) {
          setError(String(err?.message || err))
        }
      }, [])

      useEffect(() => {
        void load()
        const interval = setInterval(() => { void load() }, POLL_MS)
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
          if (!opened) flash(t('error.load'))
        } catch (err) {
          flash(String(err?.message || err))
        }
      }, [load, openSession])

      const debug = data?.debug || {}
      const counts = data?.counts
      const summary = counts
        ? counts.needsPerson
          ? t('app.summary', { need: counts.needsPerson, working: counts.running, members: counts.members })
          : t('app.summaryQuiet')
        : ''

      const tabs = [
        ['overview', t('tab.overview'), Boolean(counts?.needsPerson)],
        ['members', t('tab.members')],
        ['groups', t('tab.groups')],
        ['work', t('tab.work')],
        ['settings', t('tab.settings')],
      ]

      return h('div', { className: 'cr-root' },
        h('div', { className: 'cr-column' },
          h('header', { className: 'cr-head' },
            h('div', { className: 'cr-heading' },
              h('h1', { className: 'cr-title' }, t('app.title')),
              summary ? h('p', { className: 'cr-summary' }, summary) : null),
            h('div', { className: 'cr-inline' },
              h(Button, { variant: 'primary', onClick: openLead }, t('action.openLead')),
              h(Button, { onClick: () => { void load() } }, t('action.refresh')))),
          h(Tabs, { items: tabs, value: tab, onChange: setTab }),
          debug.lastError
            ? h('div', { className: 'cr-banner', role: 'status' },
                t('error.plugin', { where: debug.lastError.where, age: when(debug.lastError.at), message: debug.lastError.message }))
            : null,
          error ? h('div', { className: 'cr-banner' }, error) : null,
          h('main', { id: 'cr-panel', role: 'tabpanel', 'aria-labelledby': `cr-tab-${tab}`, className: 'cr-main' },
            !data
              ? h(Skeleton)
              : tab === 'overview'
                ? h(Overview, { data, act: safe, openSession })
                : tab === 'members'
                  ? h(Members, { data, act: safe, openSession, onError: (err) => flash(String(err?.message || err)) })
                  : tab === 'groups'
                    ? h(Groups, { data, act: safe, openSession })
                    : tab === 'work'
                      ? h(Work, { data, act: safe, openSession })
                      : h(Settings, { data, act }))),
        toast ? h('div', { className: 'cr-toast', role: 'status' }, toast) : null)
    }

    function SidebarIcon(props) {
      const size = props.size || 18
      return h('span', { className: 'cr-icon', style: { width: size, height: size } },
        h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('circle', { cx: 9, cy: 8, r: 2.6 }),
          h('path', { d: 'M4 19c0-2.8 2.2-4.6 5-4.6s5 1.8 5 4.6' }),
          h('circle', { cx: 16.5, cy: 9.5, r: 1.9 }),
          h('path', { d: 'M14.5 18.4c0-2.1 1.4-3.5 3.2-3.5 1.9 0 3.3 1.4 3.3 3.5' })))
    }

    /**
     * The panel's stylesheet. Tokens only — no literal colour, font or spacing value that the host
     * also defines — and measurements copied from the host's management pages.
     */
    const CSS = `
/* The page scrolls; its content sits in a centered, bounded column — the layout the host's own
   management pages and dsh-superagent both use, so a wide panel does not leave a flush-left stack. */
.cr-root {
  position: relative;
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  padding: 28px clamp(20px, 4vw, 48px) 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.cr-root *, .cr-root *::before, .cr-root *::after { box-sizing: border-box; }
.cr-column {
  max-width: 960px;
  margin: 0 auto;
  padding-bottom: 48px;
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

.cr-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; }
.cr-heading { min-width: 0; }
.cr-title { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.cr-summary { margin: 2px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }

/* A flat strip: 20px gaps, tabs 34px tall, the active tab a raised chip. */
.cr-tabs {
  display: flex;
  gap: 20px;
  overflow-x: auto;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3);
}
.cr-tab {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 14px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) { .cr-tab:hover { color: var(--dsw-alias-label-primary); } }
.cr-tab[data-active='true'] {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
  background: var(--dsw-alias-bg-layer-3);
  border-color: var(--dsw-alias-border-l3);
}
.cr-tab:focus-visible { outline: none; text-decoration: underline; text-underline-offset: 4px; }
.cr-tab-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }

.cr-main { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
.cr-stack { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
.cr-section { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cr-section-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.cr-section-title { margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.cr-section-count { font-size: 14px; line-height: 20px; font-weight: 400; color: var(--dsw-alias-label-caption); font-variant-numeric: tabular-nums; }
.cr-section-action { flex: none; display: flex; align-items: center; gap: 4px; }

.cr-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin: 0 -8px;
  padding: 10px 8px;
  border: 0;
  border-radius: var(--dsw-radius-lg);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
.cr-row[data-clickable='true'] { width: calc(100% + 16px); cursor: pointer; }
.cr-row + .cr-row { margin-top: 2px; }
@media (hover: hover) { .cr-row[data-clickable='true']:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.cr-row[data-active='true'] { background: var(--dsw-alias-interactive-bg-active); }
.cr-row:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.cr-row-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.cr-row-title { font-size: 14px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cr-row-desc { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cr-row-end { flex: none; display: flex; align-items: center; gap: 4px; }
.cr-row-prose { margin: 0; font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.cr-row-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }

.cr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  padding: 5px 10px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
.cr-btn[data-variant='primary'] { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.cr-btn[data-variant='danger'] { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) {
  .cr-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
  .cr-btn[data-variant='primary']:hover { background: var(--dsw-alias-button-primary-hover); color: var(--dsw-alias-label-primary-foreground); }
  .cr-btn[data-variant='danger']:hover { background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); }
}
.cr-btn:disabled { opacity: 0.45; cursor: default; }
.cr-btn:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.cr-tag {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 1px 7px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.cr-tag[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.cr-tag[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.cr-tag[data-tone='business'] { color: var(--dsw-alias-state-business-primary); }

.cr-form { display: flex; flex-direction: column; gap: 14px; }
.cr-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.cr-form-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.cr-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.cr-field-label { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.cr-field-hint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.cr-input, .cr-textarea {
  width: 100%;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  padding: 6px 9px;
  font: inherit;
  font-size: 13px;
  line-height: 18px;
}
.cr-textarea { resize: vertical; }
.cr-input:focus-visible, .cr-textarea:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.cr-inline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.cr-inline-end { justify-content: flex-end; margin-top: 4px; }
.cr-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cr-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.cr-empty { margin: 0; padding: 6px 8px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }
.cr-prose { margin: 0; font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.cr-prose-quiet { color: var(--dsw-alias-label-secondary); padding-left: 10px; border-left: 2px solid var(--dsw-alias-border-l2); }

.cr-details { display: flex; flex-direction: column; gap: 10px; }
.cr-details > summary { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.cr-details > summary:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
  border-radius: 2px;
}

.cr-filters { display: flex; align-items: center; gap: 4px; }
.cr-filter {
  border: 0;
  border-radius: var(--dsw-radius-md);
  padding: 4px 9px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.cr-filter[data-active='true'] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
@media (hover: hover) { .cr-filter:hover { color: var(--dsw-alias-label-primary); } }
.cr-filter:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.cr-question {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 4px 0 0;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-settings-card-fill);
  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-settings-card-stroke);
}
.cr-question-head { display: flex; align-items: center; gap: 8px; }
.cr-question-text { margin: 0; font-size: 14px; line-height: 20px; font-weight: 500; }

.cr-banner {
  flex: none;
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 18px;
}

.cr-savebar { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }

.cr-skeleton {
  height: 120px;
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-skeleton);
}

.cr-toast {
  position: absolute;
  right: clamp(20px, 4vw, 48px);
  bottom: 16px;
  max-width: 320px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 18px;
}

.cr-icon { display: inline-flex; align-items: center; justify-content: center; }
`

    return {
      inject: ['slots', 'sessions', 'uiWorkspace', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, ru }), 'crew: dictionaries')
        try {
          t = ctx.locale.bind(NS)
        } catch {
          /* a profile without the locale service keeps the local dictionary */
        }

        /** Open a Session only once the catalog lists it; an unlisted id falls through to DSH's workspace flow. */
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

        const style = h('style', { 'data-plugin': '@local/dsh-crew' }, CSS)
        const wrap = (Component) => function CrewMount(props) {
          return h(React.Fragment, null, style, h(Component, { ...props, openSession }))
        }
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'crew', order: 7, label: () => t('app.title') }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'crew' }, wrap(Panel)))
      },
    }
  },
})
