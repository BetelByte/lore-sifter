/**
 * Lore Sifter — backend module.
 * AI-driven lorebook activation: a selector LLM reads the character card, the recent
 * chat, and the user's lorebook entries, then picks the entries worth injecting into
 * the assembled prompt. No keyword triggers or vector search required.
 */
declare const spindle: import('lumiverse-spindle-types').SpindleAPI

import type {
  FrontendMessage,
  LoreSifterSettings,
  ResolvedEntry,
  SelectionRecord,
} from './shared'
import { DEFAULT_SETTINGS } from './shared'

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

interface InterceptorContext {
  chatId?: string
  generationType?: string
  connectionId?: string
  activatedWorldInfo?: unknown[]
  signal?: AbortSignal
}

interface Candidate {
  id: string
  comment: string
  keys: string[]
  content: string
  bookName: string
}

interface ScanContext {
  characterText: string
  chatLines: string[]
}

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

let settings: LoreSifterSettings = { ...DEFAULT_SETTINGS }
let lastRecord: SelectionRecord | null = null
let cache: { chatId: string; messageCount: number; at: number; record: SelectionRecord | null } | null =
  null
let inflight:
  | { chatId: string; messageCount: number; promise: Promise<SelectionRecord | null> }
  | null = null

function log(...args: unknown[]) {
  spindle.log.info(['[LoreSifter]', ...args].join(' '))
}

function debug(...args: unknown[]) {
  if (settings.debug) {
    spindle.log.info(['[LoreSifter]', ...args].join(' '))
  }
}

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

async function loadSettings() {
  try {
    const stored = await spindle.storage.getJson<Partial<LoreSifterSettings>>('settings.json', {
      fallback: {},
    })
    settings = { ...DEFAULT_SETTINGS, ...stored }
  } catch (err: any) {
    spindle.log.error(`[LoreSifter] Failed to load settings, using defaults: ${err?.message ?? err}`)
  }
}

async function saveSettings(next: Partial<LoreSifterSettings>) {
  settings = { ...settings, ...next }
  try {
    await spindle.storage.setJson('settings.json', settings)
  } catch (err: any) {
    spindle.log.error(`[LoreSifter] Failed to save settings: ${err?.message ?? err}`)
  }
  cache = null
  void pushState()
}

function permissionSnapshot(): Record<string, boolean> {
  return {
    generation: spindle.permissions.has('generation'),
    interceptor: spindle.permissions.has('interceptor'),
    chats: spindle.permissions.has('chats'),
    characters: spindle.permissions.has('characters'),
    world_books: spindle.permissions.has('world_books'),
    chat_mutation: spindle.permissions.has('chat_mutation'),
  }
}

async function pushState() {
  spindle.sendToFrontend({
    type: 'state',
    settings,
    selection: lastRecord,
    permissions: permissionSnapshot(),
  })
}

/* ------------------------------------------------------------------ */
/* Data gathering                                                       */
/* ------------------------------------------------------------------ */

function truncate(text: string, max: number): string {
  if (max <= 0 || text.length <= max) {
    return text
  }
  return text.slice(0, max) + '…'
}

function messageText(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (part?.type === 'text' ? String(part.text ?? '') : ''))
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

/** Every world book entry the user has, minus disabled/constant/duplicate ones. */
async function gatherCandidates(): Promise<Candidate[]> {
  const out: Candidate[] = []
  const seen = new Set<string>()
  const { data: books } = await spindle.world_books.list({ limit: 200 })
  for (const book of books) {
    let offset = 0
    for (;;) {
      const { data: entries } = await spindle.world_books.entries.list(book.id, {
        limit: 200,
        offset,
      })
      for (const entry of entries) {
        if (entry.disabled || entry.constant) {
          // Constant entries are always injected by the host already.
          continue
        }
        if (!entry.content || !entry.content.trim()) {
          continue
        }
        if (seen.has(entry.id)) {
          continue
        }
        seen.add(entry.id)
        out.push({
          id: entry.id,
          comment: entry.comment || entry.id,
          keys: [...(entry.key ?? []), ...(entry.keysecondary ?? [])],
          content: entry.content,
          bookName: book.name,
        })
        if (out.length >= settings.maxCandidates) {
          return out
        }
      }
      if (entries.length < 200) {
        break
      }
      offset += 200
    }
  }
  return out
}

/** Condensed character card + recent chat for the selector prompt. */
async function buildScanContext(chatId: string): Promise<ScanContext | null> {
  const chat = await spindle.chats.get(chatId)
  const character = chat?.character_id ? await spindle.characters.get(chat.character_id) : null
  const messages = await spindle.chat.getMessages(chatId, {
    tail: settings.scanDepth,
    light: true,
    includeExtra: false,
  })

  const chatLines = messages.map((m: any) => {
    const role = m.role === 'user' ? 'user' : m.role === 'assistant' ? 'character' : 'system'
    return `${role}: ${truncate(messageText(m.content), 600)}`
  })

  let characterText = ''
  if (character) {
    const fields: Array<[string, string]> = [
      ['name', character.name],
      ['description', character.description],
      ['personality', character.personality],
      ['scenario', character.scenario],
      ['first message', character.first_mes],
      ['example dialogue', character.mes_example],
    ]
    characterText = fields
      .filter(([, value]) => Boolean(value && value.trim()))
      .map(([label, value]) => `${label}: ${truncate(value, 2500)}`)
      .join('\n\n')
  }

  return { characterText, chatLines }
}

async function countMessages(chatId: string): Promise<number> {
  const messages = await spindle.chat.getMessages(chatId, { light: true })
  return messages.length
}

/* ------------------------------------------------------------------ */
/* Selector LLM                                                         */
/* ------------------------------------------------------------------ */

const SELECTOR_SYSTEM = [
  'You are the lore selector for an AI roleplay.',
  'You receive the character card, the recent chat, and a list of candidate lorebook entries.',
  'Pick the entries that the replying character should know about right now.',
  'Relevance rules:',
  '- Pick entries the current scene directly calls for (places, people, items, events, rules).',
  settings.proactive
    ? '- You may also pick a few entries that would enrich the scene even if nothing references them yet.'
    : '- Only pick entries directly relevant to the current scene.',
  '- Never pick an entry twice. Skip entries that only repeat what the chat already established.',
  '- If nothing is worth injecting, return an empty selections array.',
  'Answer with strict JSON only, no prose, no markdown fences:',
  '{"selections":[{"id":"<entry id from the candidate list>","reason":"<one short sentence>"}]}',
].join('\n')

function buildSelectorMessages(ctx: ScanContext, candidates: Candidate[]) {
  const payload = {
    character: ctx.characterText || '(no character card)',
    recent_chat: ctx.chatLines,
    candidate_entries: candidates.map((c) => ({
      id: c.id,
      title: c.comment,
      keys: c.keys,
      book: c.bookName,
      excerpt: truncate(c.content, 400),
    })),
    max_entries: settings.maxInjections,
  }
  return [
    { role: 'system' as const, content: SELECTOR_SYSTEM },
    { role: 'user' as const, content: JSON.stringify(payload) },
  ]
}

/** Model outputs in practice: a JSON object, possibly wrapped in markdown fences. */
function parseSelection(raw: string, candidates: Candidate[]): ResolvedEntry[] {
  if (!raw) {
    return []
  }
  let text = raw.trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) {
    text = fence[1].trim()
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1) {
    return []
  }
  const parsed = JSON.parse(text.slice(start, end + 1))
  const list = Array.isArray(parsed?.selections)
    ? parsed.selections
    : Array.isArray(parsed)
      ? parsed
      : []
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const out: ResolvedEntry[] = []
  for (const item of list) {
    const id = typeof item?.id === 'string' ? item.id : typeof item === 'string' ? item : null
    if (!id) {
      continue
    }
    const candidate = byId.get(id)
    if (!candidate || out.some((e) => e.id === id)) {
      continue
    }
    let content = candidate.content
    if (settings.maxEntryChars > 0 && content.length > settings.maxEntryChars) {
      content = content.slice(0, settings.maxEntryChars) + '…'
    }
    out.push({
      id: candidate.id,
      comment: candidate.comment,
      content,
      reason: typeof item?.reason === 'string' ? item.reason : '',
    })
    if (out.length >= settings.maxInjections) {
      break
    }
  }
  return out
}

async function callSelector(messages: unknown[], signal?: AbortSignal): Promise<string> {
  const response = (await spindle.generate.quiet({
    type: 'quiet',
    messages: messages as any,
    ...(settings.selectorConnectionId ? { connection_id: settings.selectorConnectionId } : {}),
    ...(signal ? { signal } : {}),
  })) as { content?: string }
  return String(response?.content ?? '')
}

/* ------------------------------------------------------------------ */
/* Selection run + cache                                                */
/* ------------------------------------------------------------------ */

async function runSelection(
  chatId: string,
  reason: string,
  signal?: AbortSignal,
): Promise<SelectionRecord | null> {
  const started = Date.now()
  try {
    const [candidates, ctx] = await Promise.all([gatherCandidates(), buildScanContext(chatId)])
    if (candidates.length === 0 || !ctx) {
      return {
        chatId,
        messageCount: -1,
        at: started,
        durationMs: Date.now() - started,
        entries: [],
        candidateCount: 0,
        error: ctx ? 'No candidate lorebook entries found.' : 'Could not read the active chat.',
      }
    }
    const raw = await callSelector(buildSelectorMessages(ctx, candidates), signal)
    const entries = parseSelection(raw, candidates)
    debug(`scan (${reason}) picked ${entries.length}/${candidates.length} entries`)
    return {
      chatId,
      messageCount: -1,
      at: started,
      durationMs: Date.now() - started,
      entries,
      candidateCount: candidates.length,
      error: null,
    }
  } catch (err: any) {
    const message = String(err?.message ?? err)
    spindle.log.error(`[LoreSifter] Selection failed: ${message}`)
    return {
      chatId,
      messageCount: -1,
      at: started,
      durationMs: Date.now() - started,
      entries: [],
      candidateCount: 0,
      error: message,
    }
  }
}

/** Cache-aware selection: fresh cache, in-flight scan, or a new scan. */
async function getSelection(
  chatId: string,
  messageCount: number,
  reason: string,
  signal?: AbortSignal,
): Promise<SelectionRecord | null> {
  const fresh =
    cache &&
    cache.chatId === chatId &&
    cache.messageCount === messageCount &&
    Date.now() - cache.at < settings.cacheTtlMs
  if (fresh) {
    debug(`cache hit for chat ${chatId} (${messageCount} messages)`)
    return cache!.record
  }
  if (inflight && inflight.chatId === chatId && inflight.messageCount === messageCount) {
    debug(`joining in-flight scan for chat ${chatId}`)
    return inflight.promise
  }
  const promise = runSelection(chatId, reason, signal)
  inflight = { chatId, messageCount, promise }
  try {
    const record = await promise
    cache = { chatId, messageCount, at: Date.now(), record }
    lastRecord = record
    void pushState()
    return record
  } finally {
    if (inflight && inflight.promise === promise) {
      inflight = null
    }
  }
}

/** Prefetch for the next turn without blocking anyone. */
function backgroundScan(reason: string) {
  void (async () => {
    if (!settings.enabled) {
      return
    }
    if (!spindle.permissions.has('generation') || !spindle.permissions.has('interceptor')) {
      return
    }
    try {
      const chat = await spindle.chats.getActive()
      if (!chat) {
        return
      }
      const total = await countMessages(chat.id)
      await getSelection(chat.id, total, reason)
    } catch (err: any) {
      debug(`background scan skipped: ${err?.message ?? err}`)
    }
  })()
}

/* ------------------------------------------------------------------ */
/* Interceptor                                                          */
/* ------------------------------------------------------------------ */

function activatedEntryIds(context: InterceptorContext): Set<string> {
  const out = new Set<string>()
  for (const item of context.activatedWorldInfo ?? []) {
    const id = (item as any)?.id ?? (item as any)?.entry_id ?? (typeof item === 'string' ? item : null)
    if (typeof id === 'string') {
      out.add(id)
    }
  }
  return out
}

spindle.registerInterceptor(
  async (messages, rawContext) => {
    if (!settings.enabled) {
      return messages
    }
    const context = (rawContext ?? {}) as InterceptorContext
    const chatId = context.chatId
    if (!chatId) {
      return messages
    }
    if (context.signal?.aborted) {
      return messages
    }
    try {
      const total = await countMessages(chatId)
      const record = await getSelection(chatId, total, 'interceptor', context.signal)
      if (!record || record.entries.length === 0) {
        return messages
      }
      // Skip entries the host already injected through keyword/vector activation.
      const already = activatedEntryIds(context)
      const entries = record.entries.filter((e) => !already.has(e.id))
      if (entries.length === 0) {
        return messages
      }
      const body = entries.map((e) => `### ${e.comment}\n${e.content}`).join('\n\n')
      const injected = [
        '[Lore Sifter] AI-selected lore for this scene.',
        'The entries below are established facts about the world. Weave them into your reply where natural. Never mention this list or that lore was selected.',
        '',
        body,
      ].join('\n')
      debug(`injecting ${entries.length} entries into chat ${chatId}`)
      return {
        messages: [{ role: 'system', content: injected }, ...messages],
        breakdown: [{ messageIndex: 0, name: 'Lore Sifter' }],
      }
    } catch (err: any) {
      spindle.log.error(`[LoreSifter] Interceptor failed, prompt unchanged: ${err?.message ?? err}`)
      return messages
    }
  },
  100,
)

/* ------------------------------------------------------------------ */
/* Events                                                               */
/* ------------------------------------------------------------------ */

// Prefetch for swipes / regenerates / continues, where the message count is unchanged.
spindle.on('GENERATION_ENDED', () => backgroundScan('GENERATION_ENDED'))
spindle.on('CHAT_SWITCHED', () => {
  cache = null
  backgroundScan('CHAT_SWITCHED')
})

/* ------------------------------------------------------------------ */
/* Frontend bridge                                                      */
/* ------------------------------------------------------------------ */

spindle.onFrontendMessage(async (payload: any, userId?: string) => {
  const message = payload as FrontendMessage
  if (!message || typeof message.type !== 'string') {
    return
  }
  switch (message.type) {
    case 'get_state':
      await pushState()
      break
    case 'save_settings': {
      const next: Partial<LoreSifterSettings> = {}
      for (const [key, value] of Object.entries(message.settings ?? {})) {
        if (key in DEFAULT_SETTINGS) {
          ;(next as any)[key] = value
        }
      }
      await saveSettings(next)
      break
    }
    case 'rescan': {
      const chat = await spindle.chats.getActive()
      if (!chat) {
        spindle.sendToFrontend({
          type: 'state',
          settings,
          selection: lastRecord,
          permissions: permissionSnapshot(),
        }, userId)
        break
      }
      const total = await countMessages(chat.id)
      const record = await getSelection(chat.id, total, 'manual-rescan')
      lastRecord = record ?? lastRecord
      spindle.sendToFrontend({
        type: 'state',
        settings,
        selection: lastRecord,
        permissions: permissionSnapshot(),
      }, userId)
      break
    }
  }
})

/* ------------------------------------------------------------------ */
/* Permission reactions                                                 */
/* ------------------------------------------------------------------ */

spindle.permissions.onDenied((detail: any) => {
  spindle.log.warn(`[LoreSifter] Permission denied: ${detail?.permission} (${detail?.operation})`)
})

spindle.permissions.onChanged((detail: any) => {
  if (detail?.granted === false) {
    cache = null
  }
  void pushState()
})

/* ------------------------------------------------------------------ */
/* Startup                                                              */
/* ------------------------------------------------------------------ */

void (async () => {
  await loadSettings()
  const perms = permissionSnapshot()
  const missing = Object.entries(perms)
    .filter(([, ok]) => !ok)
    .map(([name]) => name)
  if (missing.length > 0) {
    spindle.log.warn(`[LoreSifter] Missing permissions: ${missing.join(', ')}`)
  }
  log('Lore Sifter loaded.')
  await pushState()
})()