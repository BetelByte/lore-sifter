/**
 * Lore Sifter — frontend module.
 * Settings drawer tab: enable/disable, pick the selector connection, tune the scan,
 * link chats/characters/personas/books, and inspect what went into the prompt.
 */
import type { SpindleFrontendContext } from 'lumiverse-spindle-types'
import type {
  BackendMessage,
  EntryReport,
  LoreSifterSettings,
  SelectionRecord,
  SourceOptions,
} from './shared'
import { DEFAULT_SETTINGS } from './shared'

export function setup(ctx: SpindleFrontendContext) {
  const tab = ctx.ui.registerDrawerTab({
    id: 'lore-sifter',
    title: 'Lore Sifter',
    shortName: 'Lore',
    description: 'AI picks relevant lorebook entries for every reply',
    keywords: ['lore', 'lorebook', 'world info', 'wi', 'retrieval', 'sifter'],
    iconSvg:
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<path d="M3 4.5A1.5 1.5 0 0 1 4.5 3H9v14H4.5A1.5 1.5 0 0 1 3 15.5v-11Z"/>' +
      '<path d="M17 4.5A1.5 1.5 0 0 0 15.5 3H11v14h4.5A1.5 1.5 0 0 0 17 15.5v-11Z"/>' +
      '</svg>',
  })

  const removeStyle = ctx.dom.addStyle(`
    .ls-panel { padding: 2px 2px 28px; font-size: 13px; color: var(--lumiverse-text); }
    .ls-head { display: flex; align-items: center; gap: 8px; padding: 6px 2px 12px; }
    .ls-head .ls-name { font-weight: 700; font-size: 16px; }
    .ls-pill { margin-left: auto; font-size: 11px; padding: 3px 10px; border-radius: 999px;
      border: 1px solid var(--lumiverse-border); background: var(--lumiverse-fill);
      color: var(--lumiverse-text-muted); white-space: nowrap; }
    .ls-pill.ls-ok { color: #34d399; border-color: rgba(52,211,153,.45); }
    .ls-pill.ls-err { color: #f87171; border-color: rgba(248,113,113,.45); }
    .ls-pill.ls-busy { color: #fbbf24; border-color: rgba(251,191,36,.45); }

    .ls-error { display: none; padding: 10px 12px; margin: 0 2px 12px; font-size: 12px;
      border-radius: var(--lumiverse-radius); border: 1px solid rgba(248,113,113,.5);
      background: rgba(248,113,113,.12); color: var(--lumiverse-text); }
    .ls-error.ls-on { display: block; }
    .ls-error b { display: block; color: #f87171; margin-bottom: 2px; }

    .ls-warn { display: none; padding: 8px 12px; margin: 0 2px 12px; font-size: 12px;
      border-radius: var(--lumiverse-radius); border: 1px solid var(--lumiverse-border);
      background: var(--lumiverse-fill-subtle); color: var(--lumiverse-text); }
    .ls-warn.ls-on { display: block; }

    .ls-card { background: var(--lumiverse-fill-subtle); border: 1px solid var(--lumiverse-border);
      border-radius: var(--lumiverse-radius); padding: 10px 12px; margin: 0 2px 12px; }
    .ls-card > .ls-title { font-size: 10px; font-weight: 700; letter-spacing: .08em;
      text-transform: uppercase; color: var(--lumiverse-text-muted); margin-bottom: 8px; }

    .ls-switch { position: relative; display: inline-block; width: 34px; height: 20px;
      flex: none; vertical-align: middle; }
    .ls-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
    .ls-switch .ls-track { position: absolute; inset: 0; border-radius: 999px;
      background: var(--lumiverse-fill); border: 1px solid var(--lumiverse-border);
      transition: background .15s; }
    .ls-switch .ls-track::before { content: ''; position: absolute; left: 2px; top: 2px;
      width: 14px; height: 14px; border-radius: 50%; background: var(--lumiverse-text-muted);
      transition: transform .15s, background .15s; }
    .ls-switch input:checked + .ls-track { background: #7c5cff; border-color: #7c5cff; }
    .ls-switch input:checked + .ls-track::before { transform: translateX(14px); background: #fff; }
    .ls-switch input:focus-visible + .ls-track { outline: 2px solid #7c5cff; outline-offset: 1px; }

    .ls-toggle { display: flex; align-items: center; gap: 10px; }
    .ls-toggle .ls-label { font-weight: 600; }
    .ls-toggle .ls-hint { font-size: 11px; color: var(--lumiverse-text-muted); margin-top: 1px; }

    .ls-seg { display: flex; gap: 2px; padding: 2px; background: var(--lumiverse-fill);
      border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius); }
    .ls-seg label { flex: 1; min-width: 0; }
    .ls-seg input { display: none; }
    .ls-seg span { display: block; text-align: center; padding: 6px 4px; font-size: 12px;
      border-radius: calc(var(--lumiverse-radius) - 3px); color: var(--lumiverse-text-muted);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ls-seg input:checked + span { background: var(--lumiverse-fill-subtle);
      color: var(--lumiverse-text); font-weight: 600; }

    .ls-field { display: block; margin: 10px 0 0; }
    .ls-field > .ls-cap { display: block; font-size: 11px; color: var(--lumiverse-text-muted);
      margin-bottom: 4px; }
    .ls-select, .ls-input { width: 100%; box-sizing: border-box; padding: 7px 9px;
      background: var(--lumiverse-fill); color: var(--lumiverse-text); font-size: 13px;
      border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius); }
    .ls-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
    .ls-note { font-size: 11px; color: var(--lumiverse-text-muted); margin-top: 6px; }

    .ls-list { max-height: 132px; overflow-y: auto; border: 1px solid var(--lumiverse-border);
      border-radius: var(--lumiverse-radius); background: var(--lumiverse-fill); }
    .ls-list label { display: flex; align-items: center; gap: 8px; padding: 7px 9px;
      font-size: 12px; border-bottom: 1px solid var(--lumiverse-border); }
    .ls-list label:last-child { border-bottom: 0; }
    .ls-list .ls-count { margin-left: auto; font-size: 10px; color: var(--lumiverse-text-muted); }
    .ls-empty { padding: 8px 9px; font-size: 11px; color: var(--lumiverse-text-muted); }

    .ls-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
    .ls-status { font-size: 11px; color: var(--lumiverse-text-muted); }
    .ls-btn { padding: 7px 14px; font-size: 12px; font-weight: 600; color: var(--lumiverse-text);
      background: var(--lumiverse-fill); border: 1px solid var(--lumiverse-border);
      border-radius: var(--lumiverse-radius); cursor: pointer; }
    .ls-btn:disabled { opacity: .55; cursor: default; }

    .ls-meta { font-size: 11px; color: var(--lumiverse-text-muted); margin: 2px 0 10px; }
    .ls-group { font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
      color: var(--lumiverse-text-muted); margin: 12px 0 6px; display: flex; align-items: center; gap: 6px; }
    .ls-badge { font-size: 9px; padding: 1px 6px; border-radius: 999px; letter-spacing: .04em;
      text-transform: uppercase; }
    .ls-badge.ai { color: #a78bfa; background: rgba(167,139,250,.16); }
    .ls-badge.host { color: #38bdf8; background: rgba(56,189,248,.16); }
    .ls-badge.const { color: #34d399; background: rgba(52,211,153,.16); }
    .ls-badge.skip { color: #fbbf24; background: rgba(251,191,36,.16); }
    .ls-entry { padding: 8px 10px; margin: 0 0 6px; border: 1px solid var(--lumiverse-border);
      border-radius: var(--lumiverse-radius); background: var(--lumiverse-fill); }
    .ls-entry .ls-t { font-weight: 600; font-size: 12px; }
    .ls-entry .ls-r { font-size: 11px; color: var(--lumiverse-text-muted); margin-top: 2px; }
  `)

  ctx.dom.inject(
    tab.root,
    `
    <div class="ls-panel">
      <div class="ls-head">
        <span class="ls-name">Lore Sifter</span>
        <span class="ls-pill" data-role="pill">…</span>
      </div>

      <div class="ls-error" data-role="error"></div>
      <div class="ls-warn" data-role="perms"></div>

      <div class="ls-card">
        <div class="ls-toggle">
          <label class="ls-switch"><input type="checkbox" class="ls-enabled"><span class="ls-track"></span></label>
          <span><div class="ls-label">Enable Lore Sifter</div>
          <div class="ls-hint">Inject AI-selected lore into every reply</div></span>
        </div>
      </div>

      <div class="ls-card">
        <div class="ls-title">Selector</div>
        <label class="ls-field">
          <span class="ls-cap">Connection profile</span>
          <select class="ls-select ls-conn"></select>
        </label>
        <div class="ls-note ls-conn-models"></div>
      </div>

      <div class="ls-card">
        <div class="ls-title">Scan</div>
        <div class="ls-grid">
          <label class="ls-field"><span class="ls-cap">Recent messages</span>
            <input type="number" class="ls-input ls-scan" min="5" max="100"></label>
          <label class="ls-field"><span class="ls-cap">Max candidates</span>
            <input type="number" class="ls-input ls-cand" min="10" max="500"></label>
          <label class="ls-field"><span class="ls-cap">Max injected</span>
            <input type="number" class="ls-input ls-inject" min="1" max="20"></label>
          <label class="ls-field"><span class="ls-cap">Message token cap</span>
            <input type="number" class="ls-input ls-msgtok" min="25" max="4000" step="25"></label>
          <label class="ls-field"><span class="ls-cap">Entry token cap</span>
            <input type="number" class="ls-input ls-entrytok" min="25" max="4000" step="25"></label>
        </div>
        <div class="ls-row">
          <label class="ls-switch"><input type="checkbox" class="ls-proactive"><span class="ls-track"></span></label>
          <span class="ls-hint">Allow proactive picks (scene-enriching entries)</span>
        </div>
        <div class="ls-row">
          <label class="ls-switch"><input type="checkbox" class="ls-debug"><span class="ls-track"></span></label>
          <span class="ls-hint">Debug logging in the server console</span>
        </div>
      </div>

      <div class="ls-card">
        <div class="ls-title">Sources</div>
        <label class="ls-field">
          <span class="ls-cap">What to read</span>
          <div class="ls-seg">
            <label><input type="radio" name="ls-mode" value="active" class="ls-mode-active"><span>Active chat</span></label>
            <label><input type="radio" name="ls-mode" value="linked" class="ls-mode-linked"><span>Linked</span></label>
          </div>
        </label>
        <div class="ls-linked">
          <label class="ls-field">
            <span class="ls-cap">Chat</span>
            <select class="ls-select ls-chat"></select>
          </label>
          <label class="ls-field">
            <span class="ls-cap">Characters (empty = the chat's own)</span>
            <div class="ls-list ls-chars"></div>
          </label>
          <label class="ls-field">
            <span class="ls-cap">Persona</span>
            <select class="ls-select ls-persona"></select>
          </label>
        </div>
        <label class="ls-field">
          <span class="ls-cap">Lorebooks</span>
          <div class="ls-seg">
            <label><input type="radio" name="ls-books" value="all" class="ls-books-all"><span>All books</span></label>
            <label><input type="radio" name="ls-books" value="attached" class="ls-books-attached"><span>Attached</span></label>
            <label><input type="radio" name="ls-books" value="custom" class="ls-books-custom"><span>Custom</span></label>
          </div>
        </label>
        <div class="ls-books">
          <div class="ls-list ls-books-list" style="margin-top:10px"></div>
          <div class="ls-row ls-global-wrap" hidden>
            <label class="ls-switch"><input type="checkbox" class="ls-global"><span class="ls-track"></span></label>
            <span class="ls-hint">Also include globally active books</span>
          </div>
        </div>
        <div class="ls-note ls-resolved"></div>
      </div>

      <div class="ls-card">
        <div class="ls-title">Last injection</div>
        <div class="ls-meta ls-meta-line"></div>
        <div class="ls-report"></div>
        <div class="ls-row">
          <button type="button" class="ls-btn ls-rescan">Rescan now</button>
          <span class="ls-status"></span>
        </div>
      </div>
    </div>
    `,
  )

  const panel = tab.root.querySelector('.ls-panel') as HTMLElement
  const q = <T extends Element>(selector: string) => panel.querySelector(selector) as T
  const pill = q<HTMLElement>('[data-role="pill"]')
  const errorBox = q<HTMLElement>('[data-role="error"]')
  const permsBox = q<HTMLElement>('[data-role="perms"]')
  const enabledBox = q<HTMLInputElement>('.ls-enabled')
  const connSelect = q<HTMLSelectElement>('.ls-conn')
  const connModels = q<HTMLElement>('.ls-conn-models')
  const scanInput = q<HTMLInputElement>('.ls-scan')
  const candInput = q<HTMLInputElement>('.ls-cand')
  const injectInput = q<HTMLInputElement>('.ls-inject')
  const msgTokInput = q<HTMLInputElement>('.ls-msgtok')
  const entryTokInput = q<HTMLInputElement>('.ls-entrytok')
  const proactiveBox = q<HTMLInputElement>('.ls-proactive')
  const debugBox = q<HTMLInputElement>('.ls-debug')
  const linkedWrap = q<HTMLElement>('.ls-linked')
  const chatSelect = q<HTMLSelectElement>('.ls-chat')
  const charList = q<HTMLElement>('.ls-chars')
  const personaSelect = q<HTMLSelectElement>('.ls-persona')
  const booksList = q<HTMLElement>('.ls-books-list')
  const globalWrap = q<HTMLElement>('.ls-global-wrap')
  const globalBox = q<HTMLInputElement>('.ls-global')
  const resolvedNote = q<HTMLElement>('.ls-resolved')
  const metaLine = q<HTMLElement>('.ls-meta-line')
  const reportBox = q<HTMLElement>('.ls-report')
  const rescanButton = q<HTMLButtonElement>('.ls-rescan')
  const statusLine = q<HTMLElement>('.ls-status')

  let local: LoreSifterSettings = { ...DEFAULT_SETTINGS }
  let options: SourceOptions | null = null
  let connectionOptions: Array<{ id: string; label: string }> = [{ id: '', label: '(active connection)' }]
  let stickyError: string | null = null
  let scanning = false

  /* ---------------- helpers ---------------- */

  function num(value: string, fallback: number, min: number, max: number): number {
    const parsed = parseInt(value, 10)
    if (Number.isNaN(parsed)) {
      return fallback
    }
    return Math.min(max, Math.max(min, parsed))
  }

  function save(patch: Partial<LoreSifterSettings>) {
    local = { ...local, ...patch }
    ctx.sendToBackend({ type: 'save_settings', settings: local })
  }

  function option(label: string, value: string): HTMLOptionElement {
    const opt = document.createElement('option')
    opt.value = value
    opt.textContent = label
    return opt
  }

  function checkRow(id: string, label: string, checked: boolean, extra?: string): HTMLLabelElement {
    const row = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = checked
    box.dataset.id = id
    const name = document.createElement('span')
    name.textContent = label
    row.append(box, name)
    if (extra) {
      const count = document.createElement('span')
      count.className = 'ls-count'
      count.textContent = extra
      row.append(count)
    }
    return row
  }

  function setPill(state: 'ok' | 'err' | 'busy' | 'idle', text: string) {
    pill.textContent = text
    pill.className = `ls-pill ls-${state}`
  }

  function renderPill() {
    if (scanning) {
      setPill('busy', 'Scanning…')
    } else if (stickyError || latestError()) {
      setPill('err', 'Error')
    } else if (!local.enabled) {
      setPill('idle', 'Paused')
    } else {
      setPill('ok', 'Active')
    }
  }

  let lastSelection: SelectionRecord | null = null
  function latestError(): string | null {
    return lastSelection?.error ?? null
  }

  /* ---------------- connections ---------------- */

  function renderConnections() {
    connSelect.replaceChildren(...connectionOptions.map((c) => option(c.label, c.id)))
    connSelect.value = local.selectorConnectionId ?? ''
  }

  async function loadModels(connectionId: string) {
    if (!connectionId) {
      connModels.textContent = 'Uses the connection that is active in this chat.'
      return
    }
    const listModels = (ctx.connections as any)?.models
    if (typeof listModels !== 'function') {
      connModels.textContent = 'Model list unavailable on this host.'
      return
    }
    connModels.textContent = 'Loading models…'
    try {
      const models = await listModels.call(ctx.connections, connectionId)
      const names = (models ?? []).map((m: any) => m?.id ?? m?.name ?? String(m))
      connModels.textContent = names.length
        ? `Connection model list: ${names.slice(0, 20).join(', ')}${names.length > 20 ? ', …' : ''}`
        : 'No models reported for this connection.'
    } catch {
      connModels.textContent = 'Could not list models for this connection.'
    }
  }

  /* ---------------- sources ---------------- */

  function renderSourceOptions() {
    if (!options) {
      return
    }
    chatSelect.replaceChildren(
      option('(active chat)', ''),
      ...options.chats.map((c) => option(c.label, c.id)),
    )
    chatSelect.value = local.linkedChatId ?? ''
    charList.replaceChildren(
      ...(options.characters.length
        ? options.characters.map((c) =>
            checkRow(c.id, c.label, local.linkedCharacterIds.includes(c.id)),
          )
        : [emptyNote('No character cards found.')]),
    )
    personaSelect.replaceChildren(
      option('(none)', ''),
      ...options.personas.map((p) => option(p.label, p.id)),
    )
    personaSelect.value = local.linkedPersonaId ?? ''
    booksList.replaceChildren(
      ...(options.books.length
        ? options.books.map((b) =>
            checkRow(b.id, b.label, local.customBookIds.includes(b.id), `${b.entryCount}`),
          )
        : [emptyNote('No world books found.')]),
    )
  }

  function emptyNote(text: string): HTMLElement {
    const div = document.createElement('div')
    div.className = 'ls-empty'
    div.textContent = text
    return div
  }

  function renderSourcesVisibility() {
    const linked = local.sourceMode === 'linked'
    linkedWrap.hidden = !linked
    booksList.hidden = local.bookScope !== 'custom'
    if (globalWrap) {
      globalWrap.hidden = local.bookScope !== 'attached'
    }
    const mode = linked ? 'linked' : 'active'
    panel.querySelector<HTMLInputElement>(`.ls-mode-${mode}`)!.checked = true
    const scope = local.bookScope
    panel.querySelector<HTMLInputElement>(`.ls-books-${scope}`)!.checked = true
  }

  function renderResolved() {
    const resolved = options?.resolved
    if (!resolved) {
      resolvedNote.textContent = ''
      return
    }
    const chatName = resolved.chatId
      ? options?.chats.find((c) => c.id === resolved.chatId)?.label ?? 'unknown chat'
      : 'no chat'
    const chars = resolved.characterNames.length ? resolved.characterNames.join(', ') : 'chat default'
    const persona = resolved.personaName
      ? options?.personas.find((p) => p.id === resolved.personaName)?.label ?? 'unknown persona'
      : 'none'
    const books = resolved.bookIds.length
      ? options && resolved.bookIds.length <= options.books.length
        ? resolved.bookIds
            .map((id) => options!.books.find((b) => b.id === id)?.label ?? id)
            .join(', ')
        : `${resolved.bookIds.length} books`
      : 'none'
    resolvedNote.textContent = `Last scan read — chat: ${chatName} · characters: ${chars} · persona: ${persona} · books: ${books}`
  }

  /* ---------------- state ---------------- */

  function renderState(message: BackendMessage) {
    if (message.type === 'state') {
      local = { ...DEFAULT_SETTINGS, ...message.settings }
      lastSelection = message.selection
      enabledBox.checked = local.enabled
      scanInput.value = String(local.scanDepth)
      candInput.value = String(local.maxCandidates)
      injectInput.value = String(local.maxInjections)
      msgTokInput.value = String(local.maxMessageTokens)
      entryTokInput.value = String(local.maxEntryTokens)
      proactiveBox.checked = local.proactive
      debugBox.checked = local.debug
      globalBox.checked = local.includeGlobalBooks
      renderConnections()
      renderSourcesVisibility()
      renderSourceOptions()
      renderResolved()
      void loadModels(local.selectorConnectionId ?? '')
      const missing = Object.entries(message.permissions)
        .filter(([, ok]) => !ok)
        .map(([name]) => name)
      if (missing.length) {
        permsBox.textContent = `Grant these permissions in the Extensions panel: ${missing.join(', ')}`
        permsBox.classList.add('ls-on')
      } else {
        permsBox.classList.remove('ls-on')
      }
      renderError()
      renderPill()
      renderReport()
    } else if (message.type === 'options') {
      options = message.options
      renderSourceOptions()
      renderSourcesVisibility()
      renderResolved()
    }
  }

  function renderError() {
    const error = stickyError ?? latestError()
    if (error) {
      errorBox.innerHTML = ''
      const title = document.createElement('b')
      title.textContent = 'Last run failed'
      const body = document.createElement('span')
      body.textContent = error
      errorBox.append(title, body)
      errorBox.classList.add('ls-on')
    } else {
      errorBox.classList.remove('ls-on')
      errorBox.replaceChildren()
    }
  }

  function entryNode(report: EntryReport): HTMLElement {
    const box = document.createElement('div')
    box.className = 'ls-entry'
    const title = document.createElement('div')
    title.className = 'ls-t'
    title.textContent = report.comment
    const reason = document.createElement('div')
    reason.className = 'ls-r'
    reason.textContent = report.reason || 'no reason given'
    box.append(title, reason)
    return box
  }

  function groupNode(label: string, badge: string, badgeClass: string, entries: EntryReport[]): HTMLElement | null {
    if (entries.length === 0) {
      return null
    }
    const group = document.createElement('div')
    group.className = 'ls-group'
    const name = document.createElement('span')
    name.textContent = label
    const count = document.createElement('span')
    count.className = `ls-badge ${badgeClass}`
    count.textContent = badge
    group.append(name, count)
    const wrap = document.createElement('div')
    for (const entry of entries) {
      wrap.append(entryNode(entry))
    }
    const outer = document.createElement('div')
    outer.append(group, wrap)
    return outer
  }

  function renderReport() {
    rescanButton.disabled = scanning
    const selection = lastSelection
    if (!selection) {
      metaLine.textContent = 'No scan yet. Generate a reply or press Rescan.'
      reportBox.replaceChildren()
      return
    }
    if (selection.error) {
      metaLine.textContent = `Last scan ${new Date(selection.at).toLocaleTimeString()} failed after ${selection.durationMs} ms.`
      reportBox.replaceChildren()
      return
    }
    const injected = selection.llmSelected.length - selection.skippedDuplicate.length
    metaLine.textContent =
      `${new Date(selection.at).toLocaleTimeString()} · ${selection.durationMs} ms · ` +
      `AI injected ${injected} of ${selection.candidateCount} candidates`
    const groups = [
      groupNode('AI-selected — injected', 'ai', 'ai', selection.llmSelected.filter(
        (e) => !selection.skippedDuplicate.some((s) => s.id === e.id),
      )),
      groupNode('Host — keyword / vector', 'host', 'host', selection.hostActivated),
      groupNode('Host — constant', 'const', 'const', selection.hostConstant),
      groupNode('AI picked but already injected', 'skipped', 'skip', selection.skippedDuplicate),
    ].filter((n): n is HTMLElement => n !== null)
    if (groups.length === 0) {
      reportBox.replaceChildren(Object.assign(document.createElement('div'), {
        className: 'ls-empty',
        textContent: 'Nothing was injected for the last scene.',
      }))
      return
    }
    reportBox.replaceChildren(...groups)
  }

  /* ---------------- events ---------------- */

  enabledBox.addEventListener('change', () => {
    save({ enabled: enabledBox.checked })
    renderPill()
  })
  proactiveBox.addEventListener('change', () => save({ proactive: proactiveBox.checked }))
  debugBox.addEventListener('change', () => save({ debug: debugBox.checked }))
  globalBox.addEventListener('change', () => save({ includeGlobalBooks: globalBox.checked }))
  scanInput.addEventListener('change', () =>
    save({ scanDepth: num(scanInput.value, local.scanDepth, 5, 100) }),
  )
  candInput.addEventListener('change', () =>
    save({ maxCandidates: num(candInput.value, local.maxCandidates, 10, 500) }),
  )
  injectInput.addEventListener('change', () =>
    save({ maxInjections: num(injectInput.value, local.maxInjections, 1, 20) }),
  )
  msgTokInput.addEventListener('change', () =>
    save({ maxMessageTokens: num(msgTokInput.value, local.maxMessageTokens, 25, 4000) }),
  )
  entryTokInput.addEventListener('change', () =>
    save({ maxEntryTokens: num(entryTokInput.value, local.maxEntryTokens, 25, 4000) }),
  )
  connSelect.addEventListener('change', () => {
    save({ selectorConnectionId: connSelect.value || null })
    void loadModels(connSelect.value)
  })
  panel.querySelectorAll<HTMLInputElement>('input[name="ls-mode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        save({ sourceMode: radio.value === 'linked' ? 'linked' : 'active' })
        renderSourcesVisibility()
      }
    })
  })
  panel.querySelectorAll<HTMLInputElement>('input[name="ls-books"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) {
        return
      }
      const scope = radio.value === 'attached' ? 'attached' : radio.value === 'custom' ? 'custom' : 'all'
      save({ bookScope: scope })
      renderSourcesVisibility()
    })
  })
  chatSelect.addEventListener('change', () => save({ linkedChatId: chatSelect.value || null }))
  personaSelect.addEventListener('change', () => save({ linkedPersonaId: personaSelect.value || null }))
  charList.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    if (!target.dataset.id) {
      return
    }
    const ids = new Set(local.linkedCharacterIds)
    if (target.checked) {
      ids.add(target.dataset.id)
    } else {
      ids.delete(target.dataset.id)
    }
    save({ linkedCharacterIds: [...ids] })
  })
  booksList.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    if (!target.dataset.id) {
      return
    }
    const ids = new Set(local.customBookIds)
    if (target.checked) {
      ids.add(target.dataset.id)
    } else {
      ids.delete(target.dataset.id)
    }
    save({ customBookIds: [...ids] })
  })
  rescanButton.addEventListener('click', () => {
    scanning = true
    stickyError = null
    rescanButton.disabled = true
    statusLine.textContent = 'Scanning…'
    renderPill()
    ctx.sendToBackend({ type: 'rescan' })
  })

  const unsubBackend = ctx.onBackendMessage((payload: any) => {
    if (!payload || typeof payload.type !== 'string') {
      return
    }
    if (payload.type === 'state') {
      scanning = false
      statusLine.textContent = ''
      renderState(payload as BackendMessage)
    } else if (payload.type === 'options') {
      renderState(payload as BackendMessage)
    } else if (payload.type === 'error') {
      stickyError = String(payload.message ?? 'Unknown error')
      scanning = false
      rescanButton.disabled = false
      statusLine.textContent = ''
      renderError()
      renderPill()
      renderReport()
    }
  })

  ctx.sendToBackend({ type: 'get_state' })
  ctx.sendToBackend({ type: 'list_options' })
  setPill('busy', 'Loading…')

  return () => {
    unsubBackend()
    tab.destroy()
    removeStyle()
  }
}