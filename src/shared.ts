/**
 * Shared types and defaults for Lore Sifter.
 * Imported by both the backend and frontend modules; each is bundled separately.
 */

/** Which chat/character/persona feed the scan. */
export type SourceMode = 'active' | 'linked'

/** Which world books the selector gets to choose from. */
export type BookScope = 'all' | 'attached' | 'custom'

export interface LoreSifterSettings {
  /** Master switch. When false the interceptor passes the prompt through untouched. */
  enabled: boolean
  /** LLM connection profile the selector uses. null = the user's active connection. */
  selectorConnectionId: string | null
  /** Model id override. Empty = the connection's own model. */
  selectorModel: string

  /** How many recent chat messages the selector sees. */
  scanDepth: number
  /** How many lorebook entries are offered to the selector. */
  maxCandidates: number
  /** How many entries the selector may inject per generation. */
  maxInjections: number
  /** Token budget for each chat message in the scan context. */
  maxMessageTokens: number
  /** Token budget for each injected entry's content. */
  maxEntryTokens: number
  /** Allow "would enrich this scene" picks with no direct relevance. */
  proactive: boolean
  /** How long a cached selection stays valid. */
  cacheTtlMs: number
  /** Verbose server-console logging. */
  debug: boolean

  /** 'active' follows the chat you are in; 'linked' uses the picks below. */
  sourceMode: SourceMode
  /** Chat to read when sourceMode is 'linked'. null = the active chat. */
  linkedChatId: string | null
  /** Character cards to read when linked. Empty = the linked chat's own character(s). */
  linkedCharacterIds: string[]
  /** Persona to read when linked. null = none. */
  linkedPersonaId: string | null
  /** Which world books offer candidates. */
  bookScope: BookScope
  /** Book ids used when bookScope is 'custom'. */
  customBookIds: string[]
  /** In 'attached' mode, also include the user's globally active books. */
  includeGlobalBooks: boolean
}

export const DEFAULT_SETTINGS: LoreSifterSettings = {
  enabled: true,
  selectorConnectionId: null,
  selectorModel: '',
  scanDepth: 30,
  maxCandidates: 150,
  maxInjections: 8,
  maxMessageTokens: 250,
  maxEntryTokens: 400,
  proactive: true,
  cacheTtlMs: 5 * 60 * 1000,
  debug: false,
  sourceMode: 'active',
  linkedChatId: null,
  linkedCharacterIds: [],
  linkedPersonaId: null,
  bookScope: 'all',
  customBookIds: [],
  includeGlobalBooks: true,
}

/** One lorebook entry in an injection report. */
export interface EntryReport {
  id: string
  comment: string
  reason: string
  source: string
}

/** A lorebook entry resolved to full content, ready for injection. */
export interface ResolvedEntry {
  id: string
  comment: string
  content: string
  reason: string
}

/** Result of one selector run, split by who put each entry into the prompt. */
export interface SelectionRecord {
  chatId: string
  messageCount: number
  at: number
  durationMs: number
  /** Entries Lore Sifter picked and injected. */
  llmSelected: EntryReport[]
  /** Entries Lumiverse itself injected this generation (keyword/vector/constant). */
  hostActivated: EntryReport[]
  /** Always-on constant entries in scope. */
  hostConstant: EntryReport[]
  /** Entries the AI picked that the host had already injected, so we dropped them. */
  skippedDuplicate: EntryReport[]
  candidateCount: number
  error: string | null
}

/** Pick-lists for the sources section of the drawer tab. */
export interface SourceOptions {
  chats: Array<{ id: string; label: string }>
  characters: Array<{ id: string; label: string }>
  personas: Array<{ id: string; label: string }>
  personasAvailable: boolean
  books: Array<{ id: string; label: string; entryCount: number }>
  /** What the backend resolved for the last scan. */
  resolved: { chatId: string | null; characterNames: string[]; personaName: string | null; bookIds: string[] } | null
}

/** Messages the frontend sends to the backend. */
export type FrontendMessage =
  | { type: 'get_state' }
  | { type: 'list_options' }
  | { type: 'save_settings'; settings: Partial<LoreSifterSettings> }
  | { type: 'rescan' }

/** Messages the backend sends to the frontend. */
export type BackendMessage =
  | {
      type: 'state'
      settings: LoreSifterSettings
      selection: SelectionRecord | null
      permissions: Record<string, boolean>
      hasUser: boolean
      resolved: SourceOptions['resolved']
    }
  | { type: 'options'; options: SourceOptions }
  | { type: 'error'; message: string }