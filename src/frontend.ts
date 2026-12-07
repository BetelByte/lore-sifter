/**
 * Lore Sifter — frontend module.
 * Settings drawer tab: enable/disable, pick the selector connection, tune the scan,
 * watch what the AI injected. Settings live in the backend's storage.
 */
import type { SpindleFrontendContext } from 'lumiverse-spindle-types'
import type { BackendMessage, LoreSifterSettings, SelectionRecord } from './shared'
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
    .ls-panel { padding: 4px 4px 24px; font-size: 13px; color: var(--lumiverse-text); }
    .ls-section { margin: 12px 0 4px; font-size: 11px; font-weight: 600;
      text-transform: uppercase; letter-spacing: .04em; color: var(--lumiverse-text-muted); }
    .ls-row { display: flex; align-items: center; gap: 8px; margin: 8px 0; flex-wrap: wrap; }
    .ls-row label { display: flex; align-items: center; gap: 6px; }
    .ls-field { display: block; margin: 8px 0; }
    .ls-field > span { display: block; font-size: 11px; color: var(--lumiverse-text-muted);
      margin-bottom: 2px; }
    .ls-panel select, .ls-panel input[type="number"] {
      width: 100%; padding: 6px 8px; box-sizing: border-box;
      background: var(--lumiverse-fill); color: var(--lumiverse-text);
      border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius);
      font-size: 13px;
    }
    .ls-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .ls-note { font-size: 11px; color: var(--lumiverse-text-muted); margin-top: 4px; }
    .ls-warn { display: none; padding: 8px; margin: 8px 0; font-size: 12px;
      background: var(--lumiverse-fill-subtle); border: 1px solid var(--lumiverse-border);
      border-radius: var(--lumiverse-radius); color: var(--lumiverse-text); }
    .ls-warn.ls-on { display: block; }
    .ls-status { font-size: 12px; color: var(--lumiverse-text-muted); }
    .ls-entry { padding: 8px; margin: 6px 0; background: var(--lumiverse-fill-subtle);
      border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius); }
    .ls-entry-title { font-weight: 600; }
    .ls-entry-reason { font-size: 11px; color: var(--lumiverse-text-muted); margin-top: 2px; }
    .ls-entry-error { border-color: var(--lumiverse-danger, #c0392b); }
    .ls-panel button {
      padding: 6px 12px; background: var(--lumiverse-fill); color: var(--lumiverse-text);
      border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius);
      font-size: 12px; cursor: pointer;
    }
  `)

  ctx.dom.inject(
    tab.root,
    `
    <div class="ls-panel">
      <div class="ls-row">
        <label><input type="checkbox" class="ls-enabled"> Enable Lore Sifter</label>
      </div>

      <div class="ls-section">Selector</div>
      <label class="ls-field">
        <span>Connection profile</span>
        <select class="ls-conn"></select>
      </label>
      <div class="ls-note ls-conn-models"></div>

      <div class="ls-section">Scan</div>
      <div class="ls-grid">
        <label class="ls-field"><span>Recent messages</span>
          <input type="number" class="ls-scan" min="5" max="100" step="1"></label>
        <label class="ls-field"><span>Max candidates</span>
          <input type="number" class="ls-cand" min="10" max="500" step="10"></label>
        <label class="ls-field"><span>Max injected</span>
          <input type="number" class="ls-inject" min="1" max="20" step="1"></label>
        <label class="ls-field"><span>Entry char cap</span>
          <input type="number" class="ls-entrychars" min="0" max="20000" step="100"></label>
      </div>
      <div class="ls-row">
        <label><input type="checkbox" class="ls-proactive"> Allow proactive picks</label>
      </div>
      <div class="ls-row">
        <label><input type="checkbox" class="ls-debug"> Debug logging</label>
      </div>

      <div class="ls-section">Status</div>
      <div class="ls-row">
        <button type="button" class="ls-rescan">Rescan now</button>
        <span class="ls-status"></span>
      </div>
      <div class="ls-warn"></div>
      <div class="ls-last"></div>
    </div>
    `,
  )

  const panel = tab.root.querySelector('.ls-panel') as HTMLElement
  const enabledBox = panel.querySelector('.ls-enabled') as HTMLInputElement
  const connSelect = panel.querySelector('.ls-conn') as HTMLSelectElement
  const connModels = panel.querySelector('.ls-conn-models') as HTMLElement
  const scanInput = panel.querySelector('.ls-scan') as HTMLInputElement
  const candInput = panel.querySelector('.ls-cand') as HTMLInputElement
  const injectInput = panel.querySelector('.ls-inject') as HTMLInputElement
  const entryCharsInput = panel.querySelector('.ls-entrychars') as HTMLInputElement
  const proactiveBox = panel.querySelector('.ls-proactive') as HTMLInputElement
  const debugBox = panel.querySelector('.ls-debug') as HTMLInputElement
  const rescanButton = panel.querySelector('.ls-rescan') as HTMLButtonElement
  const statusLine = panel.querySelector('.ls-status') as HTMLElement
  const warnBox = panel.querySelector('.ls-warn') as HTMLElement
  const lastBox = panel.querySelector('.ls-last') as HTMLElement

  let local: LoreSifterSettings = { ...DEFAULT_SETTINGS }
  let connectionOptions: Array<{ id: string; label: string }> = [{ id: '', label: '(active connection)' }]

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

  function renderConnections() {
    connSelect.replaceChildren(
      ...connectionOptions.map((c) => option(c.label, c.id)),
    )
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

  function renderState(message: BackendMessage) {
    if (message.type === 'state') {
      local = { ...DEFAULT_SETTINGS, ...message.settings }
      enabledBox.checked = local.enabled
      scanInput.value = String(local.scanDepth)
      candInput.value = String(local.maxCandidates)
      injectInput.value = String(local.maxInjections)
      entryCharsInput.value = String(local.maxEntryChars)
      proactiveBox.checked = local.proactive
      debugBox.checked = local.debug
      renderConnections()
      void loadModels(local.selectorConnectionId ?? '')
      const missing = Object.entries(message.permissions)
        .filter(([, ok]) => !ok)
        .map(([name]) => name)
      if (missing.length) {
        warnBox.textContent = `Grant these permissions in the Extensions panel: ${missing.join(', ')}`
        warnBox.classList.add('ls-on')
      } else {
        warnBox.classList.remove('ls-on')
      }
      renderSelection(message.selection)
    }
  }

  function renderSelection(selection: SelectionRecord | null) {
    rescanButton.disabled = false
    if (!selection) {
      statusLine.textContent = 'No scan yet.'
      lastBox.replaceChildren()
      return
    }
    const when = new Date(selection.at).toLocaleTimeString()
    if (selection.error) {
      statusLine.textContent = `Last scan ${when} failed.`
      const box = document.createElement('div')
      box.className = 'ls-entry ls-entry-error'
      const title = document.createElement('div')
      title.className = 'ls-entry-title'
      title.textContent = 'Selector error'
      const reason = document.createElement('div')
      reason.className = 'ls-entry-reason'
      reason.textContent = selection.error
      box.append(title, reason)
      lastBox.replaceChildren(box)
      return
    }
    statusLine.textContent =
      `Last scan ${when} · ${selection.durationMs} ms · ` +
      `${selection.entries.length}/${selection.candidateCount} entries injected`
    const nodes = selection.entries.map((entry) => {
      const box = document.createElement('div')
      box.className = 'ls-entry'
      const title = document.createElement('div')
      title.className = 'ls-entry-title'
      title.textContent = entry.comment
      const reason = document.createElement('div')
      reason.className = 'ls-entry-reason'
      reason.textContent = entry.reason || 'no reason given'
      box.append(title, reason)
      return box
    })
    if (nodes.length === 0) {
      const box = document.createElement('div')
      box.className = 'ls-entry'
      const title = document.createElement('div')
      title.className = 'ls-entry-title'
      title.textContent = 'No lore selected for the last scene.'
      box.append(title)
      lastBox.replaceChildren(box)
      return
    }
    lastBox.replaceChildren(...nodes)
  }

  /* ---------------- connection list ---------------- */

  void (async () => {
    const connections = ctx.connections
    if (!connections) {
      connModels.textContent = 'Could not list connection profiles on this host.'
      return
    }
    try {
      const kinds = (ctx.host?.capabilities?.['connection-kinds-v1'] ?? 0) >= 1
      const profiles = kinds
        ? await connections.list({ kind: 'llm' })
        : await connections.list()
      connectionOptions = [
        { id: '', label: '(active connection)' },
        ...(profiles ?? []).map((p: any) => ({
          id: String(p.id),
          label: `${p.name ?? p.id}${p.provider ? ` — ${p.provider}` : ''}`,
        })),
      ]
      renderConnections()
    } catch {
      connModels.textContent = 'Could not list connection profiles.'
    }
  })()

  /* ---------------- events ---------------- */

  enabledBox.addEventListener('change', () => save({ enabled: enabledBox.checked }))
  proactiveBox.addEventListener('change', () => save({ proactive: proactiveBox.checked }))
  debugBox.addEventListener('change', () => save({ debug: debugBox.checked }))
  scanInput.addEventListener('change', () =>
    save({ scanDepth: num(scanInput.value, local.scanDepth, 5, 100) }),
  )
  candInput.addEventListener('change', () =>
    save({ maxCandidates: num(candInput.value, local.maxCandidates, 10, 500) }),
  )
  injectInput.addEventListener('change', () =>
    save({ maxInjections: num(injectInput.value, local.maxInjections, 1, 20) }),
  )
  entryCharsInput.addEventListener('change', () =>
    save({ maxEntryChars: num(entryCharsInput.value, local.maxEntryChars, 0, 20000) }),
  )
  connSelect.addEventListener('change', () => {
    const id = connSelect.value || null
    save({ selectorConnectionId: id })
    void loadModels(id ?? '')
  })
  rescanButton.addEventListener('click', () => {
    rescanButton.disabled = true
    statusLine.textContent = 'Scanning…'
    ctx.sendToBackend({ type: 'rescan' })
  })

  const unsubBackend = ctx.onBackendMessage((payload: any) => {
    if (payload && (payload.type === 'state' || payload.type === 'selection')) {
      renderState(payload as BackendMessage)
    }
  })

  ctx.sendToBackend({ type: 'get_state' })

  return () => {
    unsubBackend()
    tab.destroy()
    removeStyle()
  }
}