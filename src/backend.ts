/**
 * Lore Sifter — backend module.
 * AI-driven lorebook activation: a selector LLM reads the character card, the recent
 * chat, and the user's lorebook entries, then picks the entries worth injecting into
 * the assembled prompt. No keyword triggers or vector search required.
 */
declare const spindle: import('lumiverse-spindle-types').SpindleAPI

import type {
  EntryReport,
  FrontendMessage,
  LoreSifterSettings,
  ResolvedEntry,
  SelectionRecord,
  SourceOptions,
} from './shared'
import { DEFAULT_SETTINGS } from './shared'

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

interface InterceptorContext {
  userId?: string
  chatId?: string
  generationType?: string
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
  personaText: string
  chatLines: string[]
}

interface ResolvedSources {
  chatId: string | null
  characterIds: string[]
  personaId: string | null
  bookIds: string[]
}

/** One selector run: the AI picks plus the constant entries that were in scope. */
interface RunRecord {
  chatId: string
  messageCount: number
  at: number
  durationMs: number
  entries: ResolvedEntry[]
  constants: EntryReport[]
  candidateCount: number
  error: string | null
}

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

let settings: LoreSifterSettings = { ...DEFAULT_SETTINGS }
let latestReport: SelectionRecord | null = null
let lastResolved: {
  chatId: string | null
  characterNames: string[]
  personaName: string | null
  bookIds: string[]
} | null = null
let cache: { chatId: string; messageCount: number; at: number; record: RunRecord } | null = null
let inflight:
  | { chatId: string; messageCount: number; promise: Promise<RunRecord | null> }
  | null = null
/**
 * The user this worker acts for. Operator-scoped installs must pass a userId on
 * every API call; we learn it from frontend messages, events, and interceptor
 * contexts, then reuse it until a fresher one arrives.
 */
let currentUserId: string | null = null

/** Characters per token, calibrated from the tokenizer once per scan. */
let tokenRatio = 4

function uid(): string | undefined {
  return currentUserId ?? undefined
}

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

function sanitizeSettings(patch: Partial<LoreSifterSettings>): Partial<LoreSifterSettings> {
  const next: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (!(key in DEFAULT_SETTINGS)) {
      continue
    }
    next[key] = value
  }
  if (typeof next.scanDepth === 'number') {
    next.scanDepth = Math.min(100, Math.max(5, next.scanDepth))
  }
  if (typeof next.maxCandidates === 'number') {
    next.maxCandidates = Math.min(500, Math.max(10, next.maxCandidates))
  }
  if (typeof next.maxInjections === 'number') {
    next.maxInjections = Math.min(20, Math.max(1, next.maxInjections))
  }
  if (typeof next.maxMessageTokens === 'number') {
    next.maxMessageTokens = Math.min(4000, Math.max(25, next.maxMessageTokens))
  }
  if (typeof next.maxEntryTokens === 'number') {
    next.maxEntryTokens = Math.min(4000, Math.max(25, next.maxEntryTokens))
  }
  if (typeof next.cacheTtlMs === 'number') {
    next.cacheTtlMs = Math.min(3600_000, Math.max(10_000, next.cacheTtlMs))
  }
  if (typeof next.selectorModel === 'string') {
    next.selectorModel = next.selectorModel.trim()
  }
  return next as Partial<LoreSifterSettings>
}

async function saveSettings(next: Partial<LoreSifterSettings>) {
  settings = { ...settings, ...sanitizeSettings(next) }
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
    personas: spindle.permissions.has('personas'),
  }
}

async function pushState() {
  spindle.sendToFrontend({
    type: 'state',
    settings,
    selection: latestReport,
    permissions: permissionSnapshot(),
    hasUser: Boolean(currentUserId),
    resolved: lastResolved,
  }, uid())
}

function pushError(message: string) {
  spindle.sendToFrontend({ type: 'error', message }, uid())
}

/* ------------------------------------------------------------------ */
/* Sources                                                              */
/* ------------------------------------------------------------------ */

/** Decide which chat, characters, persona, and books feed the scan. */
async function resolveSources(contextChatId?: string): Promise<ResolvedSources> {
  let chatId: string | null = null
  if (settings.sourceMode === 'linked' && settings.linkedChatId) {
    chatId = settings.linkedChatId
  } else if (contextChatId) {
    chatId = contextChatId
  } else {
    chatId = (await spindle.chats.getActive(uid()).catch(() => null))?.id ?? null
  }

  let characterIds: string[] = []
  if (settings.sourceMode === 'linked' && settings.linkedCharacterIds.length > 0) {
    characterIds = [...settings.linkedCharacterIds]
  } else if (chatId) {
    const chat = await spindle.chats.get(chatId, uid()).catch(() => null)
    characterIds = chat?.character_id ? [chat.character_id] : []
  }

  let personaId: string | null = null
  if (settings.sourceMode === 'linked') {
    personaId = settings.linkedPersonaId
  } else {
    personaId = (await spindle.personas.getActive(uid()).catch(() => null))?.id ?? null
  }

  const bookIds: string[] = []
  const push = (id: string | null | undefined) => {
    if (id && !bookIds.includes(id)) {
      bookIds.push(id)
    }
  }
  if (settings.bookScope === 'all') {
    const { data: books } = await spindle.world_books
      .list({ limit: 200, userId: uid() })
      .catch(() => ({ data: [] as Array<{ id: string }> }))
    for (const book of books ?? []) {
      push(book.id)
    }
  } else if (settings.bookScope === 'attached') {
    if (settings.includeGlobalBooks) {
      try {
        for (const id of await spindle.world_books.getGlobal(uid())) {
          push(id)
        }
      } catch (err: any) {
        debug(`global books unavailable: ${err?.message ?? err}`)
      }
    }
    for (const charId of characterIds) {
      const character = await spindle.characters.get(charId, uid()).catch(() => null)
      for (const id of character?.world_book_ids ?? []) {
        push(id)
      }
    }
    if (personaId) {
      const book = await spindle.personas.getWorldBook(personaId, uid()).catch(() => null)
      push(book?.id)
    }
    if (chatId) {
      const chat = await spindle.chats.get(chatId, uid()).catch(() => null)
      const attached = chat?.metadata?.chat_world_book_ids
      if (Array.isArray(attached)) {
        for (const id of attached) {
          push(typeof id === 'string' ? id : null)
        }
      }
    }
  } else {
    for (const id of settings.customBookIds) {
      push(id)
    }
  }

  return { chatId, characterIds, personaId, bookIds }
}

/* ------------------------------------------------------------------ */
/* Token helpers                                                        */
/* ------------------------------------------------------------------ */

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

/** Calibrate chars-per-token from the real tokenizer; falls back to chars/4. */
async function calibrateTokens(messages: unknown[]): Promise<number> {
  try {
    const count = await spindle.tokens.countMessages(messages as any, {
      modelSource: 'main',
      userId: uid(),
    })
    let chars = 0
    for (const m of messages) {
      chars += messageText((m as any)?.content).length
    }
    if (count?.total_tokens > 0 && chars > 0) {
      return Math.max(3, chars / count.total_tokens)
    }
  } catch (err: any) {
    debug(`token calibration unavailable: ${err?.message ?? err}`)
  }
  return 4
}

function trimToTokens(text: string, tokenBudget: number): string {
  if (tokenBudget <= 0 || !text) {
    return text
  }
  const charBudget = Math.floor(tokenBudget * tokenRatio)
  if (text.length <= charBudget) {
    return text
  }
  return text.slice(0, charBudget) + '…'
}

/* ------------------------------------------------------------------ */
/* Data gathering                                                       */
/* ------------------------------------------------------------------ */

/**
 * Read a chat's messages. Newer hosts accept tail/light options; older ones
 * take the chat id only, so fall back to a local tail slice.
 */
async function readMessages(chatId: string): Promise<any[]> {
  try {
    const trimmed = await spindle.chat.getMessages(chatId, {
      tail: settings.scanDepth,
      light: true,
      includeExtra: false,
    } as any)
    if (Array.isArray(trimmed)) {
      return trimmed
    }
  } catch {
    // Older host: options are not supported.
  }
  const all = await spindle.chat.getMessages(chatId)
  return Array.isArray(all) ? all.slice(-settings.scanDepth) : []
}

/** Every selectable entry from the resolved books, plus the always-on constants. */
async function gatherCandidates(bookIds: string[]): Promise<{
  candidates: Candidate[]
  constants: EntryReport[]
}> {
  const out: Candidate[] = []
  const constants: EntryReport[] = []
  const seen = new Set<string>()
  for (const bookId of bookIds) {
    const book = await spindle.world_books.get(bookId, uid()).catch(() => null)
    if (!book) {
      continue
    }
    let offset = 0
    for (;;) {
      const { data: entries } = await spindle.world_books.entries
        .list(bookId, { limit: 200, offset, userId: uid() })
        .catch(() => ({ data: [] as any[] }))
      if (!entries || entries.length === 0) {
        break
      }
      for (const entry of entries) {
        if (entry.constant) {
          // Constant entries are always injected by the host; report them only.
          if (constants.length < 25) {
            constants.push({
              id: entry.id,
              comment: entry.comment || entry.id,
              reason: 'constant',
              source: 'constant',
            })
          }
          continue
        }
        if (entry.disabled || !entry.content || !entry.content.trim()) {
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
          return { candidates: out, constants }
        }
      }
      if (entries.length < 200) {
        break
      }
      offset += 200
    }
  }
  return { candidates: out, constants }
}

/** Condensed character/persona card + recent chat for the selector prompt. */
async function buildScanContext(
  chatId: string | null,
  characterIds: string[],
  personaId: string | null,
): Promise<ScanContext> {
  const messages = chatId ? await readMessages(chatId) : []
  tokenRatio = await calibrateTokens(messages)

  const chatLines = messages.map((m: any) => {
    const role = m.role === 'user' ? 'user' : m.role === 'assistant' ? 'character' : 'system'
    return `${role}: ${trimToTokens(messageText(m.content), settings.maxMessageTokens)}`
  })

  const characterParts: string[] = []
  const characterNames: string[] = []
  for (const charId of characterIds) {
    const character = await spindle.characters.get(charId, uid()).catch(() => null)
    if (!character) {
      continue
    }
    characterNames.push(character.name)
    const fields: Array<[string, string]> = [
      ['description', character.description],
      ['personality', character.personality],
      ['scenario', character.scenario],
      ['first message', character.first_mes],
      ['example dialogue', character.mes_example],
    ]
    const body = fields
      .filter(([, value]) => Boolean(value && value.trim()))
      .map(([label, value]) => `${label}: ${trimToTokens(value, settings.maxEntryTokens)}`)
      .join('\n')
    if (body) {
      characterParts.push(`## Character: ${character.name}\n${body}`)
    }
  }

  let personaText = ''
  if (personaId) {
    const persona = await spindle.personas.get(personaId, uid()).catch(() => null)
    if (persona) {
      personaText = `The user plays the persona "${persona.name}" (${persona.title || 'no title'}).`
    }
  }

  lastResolved = {
    chatId,
    characterNames,
    personaName: personaId,
    bookIds: lastResolved?.bookIds ?? [],
  }
  return { characterText: characterParts.join('\n\n'), personaText, chatLines }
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
    persona: ctx.personaText || '',
    recent_chat: ctx.chatLines,
    candidate_entries: candidates.map((c) => ({
      id: c.id,
      title: c.comment,
      keys: c.keys,
      book: c.bookName,
      excerpt: trimToTokens(c.content, 120),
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
  let parsed: any
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    debug('selector response was not valid JSON')
    return []
  }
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
    out.push({
      id: candidate.id,
      comment: candidate.comment,
      content: trimToTokens(candidate.content, settings.maxEntryTokens),
      reason: typeof item?.reason === 'string' ? item.reason : '',
    })
    if (out.length >= settings.maxInjections) {
      break
    }
  }
  return out
}

/**
 * The connection to use: the picked one, or — when the app has no active
 * profile — the user's default/first profile, so quiet() never fails on a
 * fresh install.
 */
async function resolveConnectionId(): Promise<string | undefined> {
  if (settings.selectorConnectionId) {
    return settings.selectorConnectionId
  }
  try {
    const profiles = await spindle.connections.list(uid())
    const picked = profiles.find((p) => p.is_default) ?? profiles[0]
    return picked?.id
  } catch (err: any) {
    debug(`connection fallback unavailable: ${err?.message ?? err}`)
    return undefined
  }
}

/**
 * Run the selector. A custom model goes through generate.raw with the
 * connection's provider; otherwise quiet uses the connection as configured.
 */
async function callSelector(messages: unknown[], signal?: AbortSignal): Promise<string> {
  const userId = uid()
  const base = { messages: messages as any, ...(signal ? { signal } : {}) }
  if (settings.selectorModel) {
    const connectionId = await resolveConnectionId()
    const connection = connectionId
      ? await spindle.connections.get(connectionId, userId).catch(() => null)
      : null
    if (connection) {
      const response = (await spindle.generate.raw({
        type: 'raw',
        // The host accepts provider/model on raw calls even though the public
        // type omits them; it resolves them from the connection when blank.
        provider: connection.provider || '',
        model: settings.selectorModel,
        connection_id: connection.id,
        userId,
        ...base,
      } as any)) as { content?: string }
      return String(response?.content ?? '')
    }
  }
  const connectionId = await resolveConnectionId()
  const response = (await spindle.generate.quiet({
    type: 'quiet',
    ...(connectionId ? { connection_id: connectionId } : {}),
    userId,
    ...base,
  })) as { content?: string }
  return String(response?.content ?? '')
}

/* ------------------------------------------------------------------ */
/* Reports                                                              */
/* ------------------------------------------------------------------ */

/** Entries the host itself injected this generation (keyword / vector / constant). */
function hostActivatedReport(context: InterceptorContext): EntryReport[] {
  const out: EntryReport[] = []
  for (const item of context.activatedWorldInfo ?? []) {
    const id =
      (item as any)?.id ?? (item as any)?.entry_id ?? (typeof item === 'string' ? item : null)
    if (typeof id !== 'string') {
      continue
    }
    const source = (item as any)?.source ?? 'host'
    out.push({
      id,
      comment: (item as any)?.comment ?? id,
      reason: source === 'vector' ? 'vector match' : 'keyword match',
      source,
    })
  }
  return out
}

/** Merge a selector run with the host's activation into the UI report. */
function toReport(run: RunRecord, activated: EntryReport[]): SelectionRecord {
  const activatedIds = new Set(activated.map((e) => e.id))
  return {
    chatId: run.chatId,
    messageCount: run.messageCount,
    at: run.at,
    durationMs: run.durationMs,
    llmSelected: run.entries.map((e) => ({
      id: e.id,
      comment: e.comment,
      reason: e.reason,
      source: 'ai',
    })),
    hostActivated: activated,
    hostConstant: run.constants,
    skippedDuplicate: run.entries
      .filter((e) => activatedIds.has(e.id))
      .map((e) => ({
        id: e.id,
        comment: e.comment,
        reason: 'already injected by the host',
        source: 'duplicate',
      })),
    candidateCount: run.candidateCount,
    error: run.error,
  }
}

/* ------------------------------------------------------------------ */
/* Selection run + cache                                                */
/* ------------------------------------------------------------------ */

async function runSelection(
  chatId: string,
  messageCount: number,
  reason: string,
  signal?: AbortSignal,
): Promise<RunRecord | null> {
  const started = Date.now()
  try {
    if (!currentUserId) {
      return {
        chatId,
        messageCount,
        at: started,
        durationMs: 0,
        entries: [],
        constants: [],
        candidateCount: 0,
        error: 'Waiting for your user session. Open the chat once, then press Rescan.',
      }
    }
    const sources = await resolveSources(chatId)
    if (!sources.chatId && sources.bookIds.length === 0) {
      const error = 'No chat or lorebook in scope. Check the Sources settings.'
      debug(error)
      return {
        chatId,
        messageCount,
        at: started,
        durationMs: 0,
        entries: [],
        constants: [],
        candidateCount: 0,
        error,
      }
    }
    const [gathered, ctx] = await Promise.all([
      gatherCandidates(sources.bookIds),
      buildScanContext(sources.chatId, sources.characterIds, sources.personaId),
    ])
    lastResolved = {
      chatId: sources.chatId,
      characterNames: lastResolved?.characterNames ?? [],
      personaName: sources.personaId,
      bookIds: sources.bookIds,
    }
    if (gathered.candidates.length === 0) {
      return {
        chatId,
        messageCount,
        at: started,
        durationMs: Date.now() - started,
        entries: [],
        constants: gathered.constants,
        candidateCount: 0,
        error: ctx
          ? 'No selectable lorebook entries in the chosen books. Switch Sources → Lorebooks to "All books", or attach a lorebook to the character or chat.'
          : 'Could not read the chat.',
      }
    }
    const raw = await callSelector(buildSelectorMessages(ctx, gathered.candidates), signal)
    const entries = parseSelection(raw, gathered.candidates)
    debug(`scan (${reason}) picked ${entries.length}/${gathered.candidates.length} entries`)
    return {
      chatId,
      messageCount,
      at: started,
      durationMs: Date.now() - started,
      entries,
      constants: gathered.constants,
      candidateCount: gathered.candidates.length,
      error: null,
    }
  } catch (err: any) {
    const message = String(err?.message ?? err)
    spindle.log.error(`[LoreSifter] Selection failed: ${message}`)
    pushError(message)
    return {
      chatId,
      messageCount,
      at: started,
      durationMs: Date.now() - started,
      entries: [],
      constants: [],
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
): Promise<RunRecord | null> {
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
  const promise = runSelection(chatId, messageCount, reason, signal)
  inflight = { chatId, messageCount, promise }
  try {
    const record = await promise
    if (!record) {
      return null
    }
    cache = { chatId, messageCount, at: Date.now(), record }
    latestReport = toReport(record, [])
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
      const chat = await spindle.chats.getActive(uid()).catch(() => null)
      if (!chat) {
        return
      }
      const messages = await readMessages(chat.id)
      await getSelection(chat.id, messages.length, reason)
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
    const id =
      (item as any)?.id ?? (item as any)?.entry_id ?? (typeof item === 'string' ? item : null)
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
    if (context.userId && context.userId !== currentUserId) {
      currentUserId = context.userId
    }
    const chatId = context.chatId
    if (!chatId) {
      return messages
    }
    if (context.signal?.aborted) {
      return messages
    }
    try {
      const all = await readMessages(chatId)
      const total = all.length
      const record = await getSelection(chatId, total, 'interceptor', context.signal)
      if (!record || record.entries.length === 0) {
        if (record) {
          latestReport = toReport(record, hostActivatedReport(context))
          void pushState()
        }
        return messages
      }
      const activated = hostActivatedReport(context)
      const already = activatedEntryIds(context)
      const entries = record.entries.filter((e) => !already.has(e.id))
      latestReport = toReport(record, activated)
      void pushState()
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
      const message = `Interceptor failed, prompt unchanged: ${err?.message ?? err}`
      spindle.log.error(`[LoreSifter] ${message}`)
      pushError(message)
      return messages
    }
  },
  100,
)

/* ------------------------------------------------------------------ */
/* Events                                                               */
/* ------------------------------------------------------------------ */

// Prefetch for swipes / regenerates / continues, where the message count is unchanged.
// Every handler also learns the acting user id, which operator-scoped installs need.
spindle.on('GENERATION_ENDED', (_payload: unknown, userId?: string) => {
  if (userId) {
    currentUserId = userId
  }
  backgroundScan('GENERATION_ENDED')
})
spindle.on('MESSAGE_SENT', (_payload: unknown, userId?: string) => {
  if (userId) {
    currentUserId = userId
  }
})
spindle.on('CHAT_SWITCHED', (_payload: unknown, userId?: string) => {
  if (userId) {
    currentUserId = userId
  }
  cache = null
  backgroundScan('CHAT_SWITCHED')
})

/* ------------------------------------------------------------------ */
/* Frontend bridge                                                      */
/* ------------------------------------------------------------------ */

spindle.onFrontendMessage(async (payload: any, userId?: string) => {
  if (userId) {
    currentUserId = userId
  }
  const message = payload as FrontendMessage
  if (!message || typeof message.type !== 'string') {
    return
  }
  switch (message.type) {
    case 'get_state':
      await pushState()
      break
    case 'list_options': {
      const options = await buildSourceOptions()
      spindle.sendToFrontend({ type: 'options', options }, uid())
      break
    }
    case 'save_settings': {
      await saveSettings(message.settings ?? {})
      break
    }
    case 'rescan': {
      const chat = await spindle.chats.getActive(uid()).catch(() => null)
      if (!chat) {
        pushError('No active chat to scan.')
        break
      }
      const messages = await readMessages(chat.id)
      const record = await getSelection(chat.id, messages.length, 'manual-rescan')
      if (record) {
        latestReport = toReport(record, [])
      }
      await pushState()
      break
    }
  }
})

async function buildSourceOptions(): Promise<SourceOptions> {
  const [chats, characters, books] = await Promise.all([
    spindle.chats.list({ limit: 100, userId: uid() }).catch(() => null),
    spindle.characters.list({ limit: 200, userId: uid() }).catch(() => null),
    spindle.world_books.list({ limit: 200, userId: uid() }).catch(() => null),
  ])
  let personas: Array<{ id: string; label: string }> = []
  let personasAvailable = true
  try {
    const { data } = await spindle.personas.list({ limit: 100, userId: uid() })
    personas = (data ?? []).map((p) => ({ id: p.id, label: `${p.name}${p.title ? ` — ${p.title}` : ''}` }))
  } catch {
    personasAvailable = false
  }
  const bookList: SourceOptions['books'] = []
  for (const book of books?.data ?? []) {
    const { total } = await spindle.world_books.entries
      .list(book.id, { limit: 1, userId: uid() })
      .catch(() => ({ total: 0 }))
    bookList.push({ id: book.id, label: book.name, entryCount: total ?? 0 })
  }
  return {
    chats: (chats?.data ?? []).map((c) => ({ id: c.id, label: c.name || c.id })),
    characters: (characters?.data ?? []).map((c) => ({ id: c.id, label: c.name || c.id })),
    personas,
    personasAvailable,
    books: bookList,
    resolved: lastResolved,
  }
}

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