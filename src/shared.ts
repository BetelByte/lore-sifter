/**
 * Shared types and defaults for Lore Sifter.
 * Imported by both the backend and frontend modules; each is bundled separately.
 */

export interface LoreSifterSettings {
  /** Master switch. When false the interceptor passes the prompt through untouched. */
  enabled: boolean
  /** LLM connection profile the selector uses. null = the user's active connection. */
  selectorConnectionId: string | null
  /** How many recent chat messages the selector sees. */
  scanDepth: number
  /** How many lorebook entries are offered to the selector. */
  maxCandidates: number
  /** How many entries the selector may inject per generation. */
  maxInjections: number
  /** Allow "would enrich this scene" picks with no direct relevance. */
  proactive: boolean
  /** Per-entry content cap in the injected prompt (0 = no cap). */
  maxEntryChars: number
  /** How long a cached selection stays valid. */
  cacheTtlMs: number
  /** Verbose server-console logging. */
  debug: boolean
}

export const DEFAULT_SETTINGS: LoreSifterSettings = {
  enabled: true,
  selectorConnectionId: null,
  scanDepth: 30,
  maxCandidates: 150,
  maxInjections: 8,
  proactive: true,
  maxEntryChars: 1500,
  cacheTtlMs: 5 * 60 * 1000,
  debug: false,
}

/** A lorebook entry resolved to full content, ready for injection. */
export interface ResolvedEntry {
  id: string
  comment: string
  content: string
  reason: string
}

/** Result of one selector run. */
export interface SelectionRecord {
  chatId: string
  messageCount: number
  at: number
  durationMs: number
  entries: ResolvedEntry[]
  candidateCount: number
  error: string | null
}

/** Messages the frontend sends to the backend. */
export type FrontendMessage =
  | { type: 'get_state' }
  | { type: 'save_settings'; settings: Partial<LoreSifterSettings> }
  | { type: 'rescan' }

/** Messages the backend sends to the frontend. */
export type BackendMessage =
  | {
      type: 'state'
      settings: LoreSifterSettings
      selection: SelectionRecord | null
      permissions: Record<string, boolean>
    }
  | { type: 'selection'; selection: SelectionRecord | null }