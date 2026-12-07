/**
 * Lore Sifter — frontend module.
 * Settings drawer tab: enable/disable, pick the selector connection and model, tune
 * the scan, link chats/characters/personas/books, and inspect what went into the prompt.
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
    .ls-panel { padding: 4px 12px 40px; font-size: 14px; color: var(--lumiverse-text); }
    .ls-head { display: flex; align-items: center; gap: 10px; padding: 8px 0 16px; }
    .ls-head .ls-name { font-weight: 700; font-size: 18px; }
    .ls-pill { margin-left: auto; font-size: 12px; padding: 5px 12px; border-radius: 999px;
      border: 1px solid var(--lumiverse-border); background: var(--lumiverse-fill);
      color: var(--lumiverse-text-muted); white-space: nowrap; }
    .ls-pill.ls-ok { color: #34d399; border-color: rgba(52,211,153,.45); }
    .ls-pill.ls-err { color: #f87171; border-color: rgba(248,113,113,.45); }
    .ls-pill.ls-busy { color: #fbbf24; border-color: rgba(251,191,36,.45); }

    .ls-error { display: none; padding: 12px 14px; margin: 0 0 14px; font-size: 13px;
      border-radius: var(--lumiverse-radius); border: 1px solid rgba(248,113,113,.5);
      background: rgba(248,113,113,.12); color: var(--lumiverse-text); }
    .ls-error.ls-on { display: block; }
    .ls-error b { display: block; color: #f87171; margin-bottom: 3px; font-size: 12px;
      text-transform: uppercase; letter-spacing: .05em; }

    .ls-warn { display: none; padding: 10px 14px; margin: 0 0 14px; font-size: 12px;
      border-radius: var(--lumiverse-radius); border: 1px solid var(--lumiverse-border);
      background: var(--lumiverse-fill-subtle); color: var(--lumiverse-text); }
    .ls-warn.ls-on { display: block; }

    .ls-card { background: var(--lumiverse-fill-subtle); border: 1px solid var(--lumiverse-border);
      border-radius: 14px; padding: 4px 14px 14px; margin: 0 0 14px; }
    .ls-card > .ls-title, .ls-card > summary.ls-title { font-size: 11px; font-weight: 700;
      letter-spacing: .09em; text-transform: uppercase; color: var(--lumiverse-text-muted);
      padding: 12px 0 6px; list-style: none; cursor: pointer; display: flex; align-items: center; }
    .ls-card > summary.ls-title::after { content: '▾'; margin-left: auto; font-size: 10px; }
    .ls-card > summary.ls-title::-webkit-details-marker { display: none; }
    .ls-card[open] > summary.ls-title::after { content: '▴'; }

    .ls-switch { position: relative; display: inline-block; width: 44px; height: 26px;
      flex: none; vertical-align: middle; }
    .ls-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
    .ls-switch .ls-track { position: absolute; inset: 0; border-radius: 999px;
      background: var(--lumiverse-fill); border: 1px solid var(--lumiverse-border);
      transition: background .15s; }
    .ls-switch .ls-track::before { content: ''; position: absolute; left: 3px; top: 3px;
      width: 18px; height: 18px; border-radius: 50%; background: var(--lumiverse-text-muted);
      transition: transform .15s, background .15s; }
    .ls-switch input:checked + .ls-track { background: #7c5cff; border-color: #7c5cff; }
    .ls-switch input:checked + .ls-track::before { transform: translateX(18px); background: #fff; }

    .ls-toggle { display: flex; align-items: center; gap: 12px; padding: 6px 0; }
    .ls-toggle .ls-label { font-weight: 600; font-size: 15px; }
    .ls-toggle .ls-hint { font-size: 12px; color: var(--lumiverse-text-muted); margin-top: 2px; }

    .ls-seg { display: flex; gap: 3px; padding: 3px; background: var(--lumiverse-fill);
      border: 1px solid var(--lumiverse-border); border-radius: 12px; }
    .ls-seg label { flex: 1; min-width: 0; }
    .ls-seg input { display: none; }
    .ls-seg span { display: block; text-align: center; padding: 9px 4px; font-size: 13px;
      border-radius: 9px; color: var(--lumiverse-text-muted); white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; }
    .ls-seg input:checked + span { background: var(--lumiverse-fill-subtle);
      color: var(--lumiverse-text); font-weight: 600; }

    .ls-field { display: block; margin: 14px 0 0; }
    .ls-field > .ls-cap { display: block; font-size: 12px; color: var(--lumiverse-text-muted);
      margin-bottom: 6px; }
    .ls-select, .ls-input { width: 100%; box-sizing: border-box; padding: 10px 12px;
      min-height: 42px; background: var(--lumiverse-fill); color: var(--lumiverse-text);
      font-size: 14px; border: 1px solid var(--lumiverse-border); border-radius: 10px; }
    .ls-note { font-size: 12px; color: var(--lumiverse-text-muted); margin-top: 6px; }

    .ls-list { max-height: 180px; overflow-y: auto; border: 1px solid var(--lumiverse-border);
      border-radius: 10px; background: var(--lumiverse-fill); }
    .ls-list label { display: flex; align-items: center; gap: 10px; padding: 11px 12px;
      font-size: 13px; border-bottom: 1px solid var(--lumiverse-border); }
    .ls-list label:last-child { border-bottom: 0; }
    .ls-list .ls-count { margin-left: auto; font-size: 11px; color: var(--lumiverse-text-muted); }
    .ls-empty { padding: 10px 12px; font-size: 12px; color: var(--lumiverse-text-muted); }

    .ls-row { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
    .ls-status { font-size: 12px; color: var(--lumiverse-text-muted); }
    .ls-btn { width: 100%; padding: 13px 14px; font-size: 14px; font-weight: 600;
      color: var(--lumiverse-text); background: var(--lumiverse-fill);
      border: 1px solid var(--lumiverse-border); border-radius: 10px; cursor: pointer; }
    .ls-btn:disabled { opacity: .55; cursor: default; }

    .ls-meta { font-size: 12px; color: var(--lumiverse-text-muted); margin: 2px 0 12px; }
    .ls-group { font-size: 11px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase;
      color: var(--lumiverse-text-muted); margin: 16px 0 8px; display: flex; align-items: center; gap: 8px; }
    .ls-badge { font-size: 10px; padding: 2px 8px; border-radius: 999px; letter-spacing: .05em;
      text-transform: uppercase; }
    .ls-badge.ai { color: #a78bfa; background: rgba(167,139,250,.18); }
    .ls-badge.host { color: #38bdf8; background: rgba(56,189,248,.18); }
    .ls-badge.const { color: #34d399; background: rgba(52,211,153,.18); }
    .ls-badge.skip { color: #fbbf24; background: rgba(251,191,36,.18); }
    .ls-entry { padding: 10px 12px; margin: 0 0 8px; border: 1px solid var(--lumiverse-border);
      border-radius: 10px; background: var(--lumiverse-fill); }
    .ls-entry .ls-t { font-weight: 600; font-size: 13px; }
    .ls-entry .ls-r { font-size: 12px; color: var(--lumiverse-text-muted); margin-top: 3px; }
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
        <div class="ls-note ls-conn-note"></div>
        <label class="ls-field">
          <span class="ls-cap">Model override (blank = the connection's model)</span>
          <input class="ls-input ls-model" type="text" placeholder="e.g. xiaomi/mimo-v2.6-pro" autocomplete="off" spellcheck="false">
        </label>
        <div class="ls-note ls-conn-models"></div>
      </div>

      <details class="ls-card">
        <summary class="ls-title">Scan</summary>
        <label class="ls-field">
          <span class="ls-cap">Recent messages fed to the selector</span>
          <input type="number" class="ls-input ls-scan" min="5" max="100">
        </label>
        <label class="ls-field">
          <span class="ls-cap">Max candidates offered</span>
          <input type="number" class="ls-input ls-cand" min="10" max="500">
        </label>
        <label class="ls-field">
          <span class="ls-cap">Max entries injected</span>
          <input type="number" class="ls-input ls-inject" min="1" max="20">
        </label>
        <label class="ls-field">
          <span class="ls-cap">Token cap per chat message</span>
          <input type="number" class="ls-input ls-msgtok" min="25" max="4000" step="25">
        </label>
        <label class="ls-field">
          <span class="ls-cap">Token cap per lore entry</span>
          <input type="number" class="ls-input ls-entrytok" min="25" max="4000" step="25">
        </label>
        <div class="ls-row">
          <label class="ls-switch"><input type="checkbox" class="ls-proactive"><span class="ls-track"></span></label>
          <span class="ls-hint">Allow proactive picks (scene-enriching entries)</span>
        </div>
        <div class="ls-row">
          <label class="ls-switch"><input type="checkbox" class="ls-debug"><span class="ls-track"></span></label>
          <span class="ls-hint">Debug logging in the server console</span>
        </div>
      </details>

      <details class="ls-card">
        <summary class="ls-title">Sources</summary>
        <label class="ls-field">
          <span class="ls-cap">What to read</span>
          <div class="ls-seg">
            <label><input type="radio" name="ls-mode" value="active" class="ls-mode-active"><span>Active chat</span></label>
            <label><input type="radio" name="ls-mode" value="linked" class="ls-mode-linked"><span>Linked</span></label>
          </div>
        </label>
        <div class="ls-linked" hidden>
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
        <div class="ls-books-list-wrap" hidden>
          <div class="ls-list ls-books-list" style="margin-top:12px"></div>
        </div>
        <div class="ls-global-wrap" hidden>
          <div class="ls-row">
            <label class="ls-switch"><input type="checkbox" class="ls-global"><span class="ls-track"></span></label>
            <span class="ls-hint">Also include globally active books</span>
          </div>
        </div>
        <div class="ls-note ls-resolved"></div>
      </details>

      <div class="ls-card">
        <div class="ls-title">Last injection</div>
        <div class="ls-meta ls-meta-line"></div>
        <div class="ls-report"></div>
        <div class="ls-row">
          <button type="button" class="ls-btn ls-rescan">Rescan now</button>
        </div>
        <div class="ls-status"></div>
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
  const connNote = q<HTMLElement>('.ls-conn-note')
  const connModels = q<HTMLElement>('.ls-conn-models')
  const modelInput = q<HTMLInputElement>('.ls-model')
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
  const booksListWrap = q<HTMLElement>('.ls-books-list-wrap')
  const globalWrap = q<HTMLElement>('.ls-global-wrap')
  const booksList = q<HTMLElement>('.ls-books-list')
  const globalBox = q<HTMLInputElement>('.ls-global')
  const resolvedNote = q<HTMLElement>('.ls-resolved')
  const metaLine = q<HTMLElement>('.ls-meta-line')
  const reportBox = q<HTMLElement>('.ls-report')
  const rescanButton = q<HTMLButtonElement>('.ls-rescan')
  const statusLine = q<HTMLElement>('.ls-status')

  let local: LoreSifterSettings = { ...DEFAULT_SETTINGS }
  let options: SourceOptions | null = null
  let stateResolved: SourceOptions['resolved'] | null = null
  let connectionOptions: Array<{ id: string; label: string; model?: string }> = [
    { id: '', label: '(active connection)' },
  ]
  let stickyError: string | null = null
  let lastSelection: SelectionRecord | null = null
  let hasUser = true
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

  function emptyNote(text: string): HTMLElement {
    const div = document.createElement('div')
    div.className = 'ls-empty'
    div.textContent = text
    return div
  }

  function setPill(state: 'ok' | 'err' | 'busy' | 'idle', text: string) {
    pill.textContent = text
    pill.className = `ls-pill ls-${state}`
  }

  function currentError(): string | null {
    return stickyError ?? lastSelection?.error ?? null
  }

  function renderPill() {
    if (scanning) {
      setPill('busy', 'Scanning…')
    } else if (currentError()) {
      setPill('err', 'Error')
    } else if (!local.enabled) {
      setPill('idle', 'Paused')
    } else {
      setPill('ok', 'Active')
    }
  }

  /* ---------------- connections ---------------- */

  function renderConnections() {
    connSelect.replaceChildren(...connectionOptions.map((c) => option(c.label, c.id)))
    const wanted = local.selectorConnectionId ?? ''
    connSelect.value = connectionOptions.some((c) => c.id === wanted) ? wanted : ''
    const picked = connectionOptions.find((c) => c.id === connSelect.value)
    if (picked?.id) {
      connNote.textContent = picked.model
        ? `Connection model: ${picked.model}`
        : 'This connection has no model configured.'
      return
    }
    try {
      const active = ctx.connections?.getActive?.()
      if (active && !active.activeProfileId) {
        connNote.textContent =
          'No active profile in the app — Lore Sifter uses your default profile.'
        return
      }
    } catch {
 // fall through to the generic note
    }
    connNote.textContent = 'Uses the connection that is active in this chat.'
  }

  /**
   * The host store loads connection profiles lazily, so ctx.connections.list()
   * can be empty at setup time. Read the REST endpoint the app itself uses.
   */
  async function loadConnections() {
    try {
      const response = await fetch('/api/v1/connections?limit=200', { credentials: 'include' })
      const body = await response.json()
      const profiles: any[] = Array.isArray(body?.data) ? body.data : []
      connectionOptions = [
        { id: '', label: '(active connection)' },
        ...profiles.map((p) => ({
          id: String(p.id),
          label: `${p.name ?? p.id}${p.provider ? ` — ${p.provider}` : ''}`,
          model: p.model ? String(p.model) : '',
        })),
      ]
      renderConnections()
      void loadModels(local.selectorConnectionId ?? '')
      return
    } catch {
      // fall through to the host API
    }
    try {
      // Typed as a promise but synchronous on this host; await covers both.
      const profiles: any[] = (await Promise.resolve(ctx.connections?.list?.() ?? [])) ?? []
      connectionOptions = [
        { id: '', label: '(active connection)' },
        ...profiles.map((p: any) => ({
          id: String(p.id),
          label: `${p.name ?? p.id}${p.provider ? ` — ${p.provider}` : ''}`,
          model: p.model ? String(p.model) : '',
        })),
      ]
      renderConnections()
    } catch {
      connNote.textContent = 'Could not list connection profiles.'
    }
  }

  async function loadModels(connectionId: string) {
    if (!connectionId) {
      connModels.textContent = ''
      return
    }
    const listModels = (ctx.connections as any)?.models
    if (typeof listModels !== 'function') {
      connModels.textContent = ''
      return
    }
    connModels.textContent = 'Loading models…'
    try {
      const models = await listModels.call(ctx.connections, connectionId)
      const names = (models ?? []).map((m: any) => m?.id ?? m?.name ?? String(m))
      connModels.textContent = names.length
        ? `Available: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', …' : ''}`
        : ''
    } catch {
      connModels.textContent = ''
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

  function renderSourcesVisibility() {
    const linked = local.sourceMode === 'linked'
    linkedWrap.hidden = !linked
    booksListWrap.hidden = local.bookScope !== 'custom'
    globalWrap.hidden = local.bookScope !== 'attached'
    panel.querySelector<HTMLInputElement>(
      linked ? '.ls-mode-linked' : '.ls-mode-active',
    )!.checked = true
    panel.querySelector<HTMLInputElement>(
      `.ls-books-${local.bookScope}`,
    )!.checked = true
  }

  function renderResolved() {
    const resolved = stateResolved ?? options?.resolved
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
      ? resolved.bookIds
          .map((id) => options!.books.find((b) => b.id === id)?.label ?? id)
          .join(', ')
      : 'none'
    resolvedNote.textContent = `Last scan read — chat: ${chatName} · characters: ${chars} · persona: ${persona} · books: ${books}`
  }

  /* ---------------- state ---------------- */

  function renderState(message: BackendMessage) {
    if (message.type === 'state') {
      local = { ...DEFAULT_SETTINGS, ...message.settings }
      lastSelection = message.selection
      hasUser = message.hasUser !== false
      if (message.resolved) {
        stateResolved = message.resolved
      }
      enabledBox.checked = local.enabled
      scanInput.value = String(local.scanDepth)
      candInput.value = String(local.maxCandidates)
      injectInput.value = String(local.maxInjections)
      msgTokInput.value = String(local.maxMessageTokens)
      entryTokInput.value = String(local.maxEntryTokens)
      proactiveBox.checked = local.proactive
      debugBox.checked = local.debug
      globalBox.checked = local.includeGlobalBooks
      modelInput.value = local.selectorModel ?? ''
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
      if (!hasUser) {
        permsBox.textContent = 'Waiting for your session — open a chat once, then press Rescan.'
        permsBox.classList.add('ls-on')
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
    const error = currentError()
    if (error) {
      errorBox.replaceChildren()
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

  function groupNode(
    label: string,
    badge: string,
    badgeClass: string,
    entries: EntryReport[],
  ): HTMLElement | null {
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
    const skippedIds = new Set(selection.skippedDuplicate.map((e) => e.id))
    const groups = [
      groupNode(
        'AI-selected — injected',
        'ai',
        'ai',
        selection.llmSelected.filter((e) => !skippedIds.has(e.id)),
      ),
      groupNode('Host — keyword / vector', 'host', 'host', selection.hostActivated),
      groupNode('Host — constant', 'const', 'const', selection.hostConstant),
      groupNode('AI picked but already injected', 'skipped', 'skip', selection.skippedDuplicate),
    ].filter((n): n is HTMLElement => n !== null)
    if (groups.length === 0) {
      reportBox.replaceChildren(
        Object.assign(document.createElement('div'), {
          className: 'ls-empty',
          textContent: 'Nothing was injected for the last scene.',
        }),
      )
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
    renderConnections()
    void loadModels(connSelect.value)
  })
  modelInput.addEventListener('change', () => {
    const value = modelInput.value.trim()
    modelInput.value = value
    save({ selectorModel: value })
    if (value) {
      connModels.textContent = `Overriding the model with: ${value}`
    }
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
      const scope =
        radio.value === 'attached' ? 'attached' : radio.value === 'custom' ? 'custom' : 'all'
      save({ bookScope: scope })
      renderSourcesVisibility()
    })
  })
  chatSelect.addEventListener('change', () => save({ linkedChatId: chatSelect.value || null }))
  personaSelect.addEventListener('change', () =>
    save({ linkedPersonaId: personaSelect.value || null }),
  )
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
  void loadConnections()
  setPill('busy', 'Loading…')

  // Refresh when the user opens the tab: the store may have loaded profiles since.
  const unsubActivate = tab.onActivate(() => {
    ctx.sendToBackend({ type: 'get_state' })
    ctx.sendToBackend({ type: 'list_options' })
    void loadConnections()
  })

  return () => {
    unsubBackend()
    unsubActivate()
    tab.destroy()
    removeStyle()
  }
}