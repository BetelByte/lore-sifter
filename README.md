# Lore Sifter

A Lumiverse (Spindle) extension that picks lorebook entries with an AI instead of keyword
triggers or vector search. Before every reply, a selector LLM reads the character card, the
recent chat, and your lorebook entries, then injects the entries it judges relevant — plus,
if you allow it, a few entries that would simply make the scene better.

## How it works

1. A pre-generation **interceptor** fires after prompt assembly, before the reply LLM sees the prompt.
2. The **Sources** settings decide what to read: the active chat or a linked one, the chat's
   own characters or linked character cards, an optional persona, and which world books offer
   candidates (all, the ones attached to those sources, or a custom list you pick).
3. The gatherer collects the recent chat, the character card(s), and the persona, then trims
   every piece to a **token budget** (counted with Lumiverse's own tokenizer).
4. The **selector LLM** (your chosen connection, or the active one) receives that context plus
   a candidate list (id, title, keywords, short excerpt) and answers strict JSON:
   `{"selections":[{"id":"…","reason":"…"}]}`.
5. The full content of the picked entries is prepended as one `system` message, registered in
   **Prompt Breakdown** as "Lore Sifter" — so no keyword triggers or vectors are needed.
6. The **Last injection** card shows exactly what happened, in four groups:
   - **AI-selected — injected**: entries Lore Sifter added.
   - **Host — keyword/vector**: entries Lumiverse itself activated.
   - **Host — constant**: always-on entries in scope.
   - **AI picked but already injected**: avoided duplicates.
   Any failure shows in a red box with the reason.

The selection is cached per chat and per message count, so swipes, regenerates, and continues
reuse it without a second LLM call. A background scan runs after each generation to warm the
cache. A failed or slow scan never breaks your reply: the interceptor passes the prompt
through unchanged.

## Install

1. Put this folder in a GitHub repository (public).
2. In Lumiverse: Extensions panel → install from GitHub URL — or:
   ```bash
   curl -X POST http://localhost:7860/api/v1/spindle/install \
     -H 'Content-Type: application/json' \
     -d '{ "github_url": "https://github.com/BetelByte/lore-sifter" }'
   ```
3. Grant the permissions when prompted (see below).
4. Open the **Lore Sifter** tab in the sidebar drawer to configure and to watch what it does.

No local build step is needed: Lumiverse runs `bun build` on `src/` when `dist/` is missing.

## Permissions

| Permission | Why |
| --- | --- |
| `generation` | Run the selector LLM call |
| `interceptor` | Inject the selected lore into the assembled prompt |
| `chats` | Find the active chat and its character |
| `characters` | Read the character card |
| `world_books` | List books and entries |
| `chat_mutation` | Read the recent messages of the chat |
| `personas` | Read the active/linked persona and its attached book |

All are granted by you in the Extensions panel and can be revoked at any time; the extension
degrades gracefully and the drawer tab shows what is missing.

## Configuration (Lore Sifter drawer tab)

**Selector**

| Setting | Default | Meaning |
| --- | --- | --- |
| Connection profile | active connection | Which LLM profile the selector uses |

**Scan**

| Setting | Default | Meaning |
| --- | --- | --- |
| Recent messages | 30 | How much chat history the selector sees |
| Max candidates | 150 | How many lore entries are offered to the selector |
| Max injected | 8 | Cap on entries injected per reply |
| Message token cap | 250 | Token budget per chat message in the scan |
| Entry token cap | 400 | Token budget per entry, both in the scan and the injected prompt |
| Allow proactive picks | on | Let the AI add scene-enriching entries with no direct relevance |
| Debug logging | off | Verbose server-console output |

Token caps are calibrated with Lumiverse's real tokenizer for the main model (it falls back to
the chars/4 heuristic when the tokenizer cannot be resolved).

**Sources**

| Setting | Default | Meaning |
| --- | --- | --- |
| What to read | Active chat | Active chat follows the chat you are in; Linked uses the picks below |
| Chat | — | Linked mode: which chat to read |
| Characters | — | Linked mode: which cards to read (empty = the chat's own) |
| Persona | — | Linked mode: optional persona to include |
| Lorebooks | All books | All, Attached (global/character/persona/chat attachments), or Custom |
| Also include globally active books | on | In Attached mode |

## Install scopes

The extension works whether it is installed for your account or globally (operator
scope). Operator-scoped installs must pass a user id on every backend call, so the
worker learns it from frontend messages, events, and the interceptor context, then
reuses it. If the tab says "Waiting for your session", open a chat once and press
Rescan.

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit against lumiverse-spindle-types
```

Build manually if you want to ship `dist/`:

```bash
bun build src/backend.ts  --outfile dist/backend.js  --target bun
bun build src/frontend.ts --outfile dist/frontend.js --target browser
```

## Files

```
spindle.json      manifest (permissions, entries, interceptor timeout)
package.json      dev dependencies and build scripts
tsconfig.json     strict TS config
src/shared.ts     settings, selection record, frontend<->backend messages
src/backend.ts    source resolution, gatherer, selector prompt, cache, interceptor
src/frontend.ts   drawer tab UI
```