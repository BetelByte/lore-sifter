# Lore Sifter

A Lumiverse (Spindle) extension that picks lorebook entries with an AI instead of keyword
triggers or vector search. Before every reply, a selector LLM reads the character card, the
recent chat, and your lorebook entries, then injects the entries it judges relevant — plus,
if you allow it, a few entries that would simply make the scene better.

## How it works

1. A pre-generation **interceptor** fires after prompt assembly, before the reply LLM sees the prompt.
2. The gatherer collects:
   - the recent chat (last N messages, configurable),
   - the active character card,
   - every enabled, non-constant entry from all of your world books (constant entries are
     always injected by Lumiverse itself).
3. The **selector LLM** (your chosen connection, or the active one) receives the context and a
   list of candidate entries (`id`, title, keywords, short excerpt) and answers with strict
   JSON: `{"selections":[{"id":"…","reason":"…"}]}`.
4. The full content of the selected entries is prepended as one `system` message, and it is
   registered in the **Prompt Breakdown** as "Lore Sifter" so you can inspect it in dry runs
   and saved breakdowns.
5. Entries the host already activated through keywords/vectors are skipped, so nothing is
   injected twice.

The selection is cached per chat and per message count, so swipes, regenerates, and continues
reuse it without a second LLM call. A background scan runs after each generation to warm the
cache. A failed or slow scan never breaks your reply: the interceptor passes the prompt
through unchanged.

## Install

1. Put this folder in a GitHub repository (public).
2. Edit `spindle.json`: replace `author`, `github`, and `homepage` with your values.
3. In Lumiverse: Extensions panel → install from GitHub URL — or:
   ```bash
   curl -X POST http://localhost:7860/api/v1/spindle/install \
     -H 'Content-Type: application/json' \
     -d '{ "github_url": "https://github.com/your-username/lore-sifter" }'
   ```
4. Grant the permissions when prompted (see below).
5. Open the **Lore Sifter** tab in the sidebar drawer to configure and to watch what it does.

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

All are granted by you in the Extensions panel and can be revoked at any time; the extension
degrades gracefully and the drawer tab shows what is missing.

## Configuration (Lore Sifter drawer tab)

| Setting | Default | Meaning |
| --- | --- | --- |
| Enable | on | Master switch |
| Connection profile | active connection | Which LLM profile the selector uses |
| Recent messages | 30 | How much chat history the selector sees |
| Max candidates | 150 | How many lore entries are offered to the selector |
| Max injected | 8 | Cap on entries injected per reply |
| Entry char cap | 1500 | Per-entry content limit in the prompt (0 = no cap) |
| Allow proactive picks | on | Let the AI add scene-enriching entries with no direct relevance |
| Debug logging | off | Verbose server-console output |

The tab also shows the last scan (duration, how many of the candidates were injected) and
each injected entry with the AI's reason. **Rescan now** re-runs the selector immediately.

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit against lumiverse-spindle-types
npx bun ...         # not required; Lumiverse builds from src/ on install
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
src/backend.ts    gatherer, selector prompt, cache, interceptor, frontend bridge
src/frontend.ts   drawer tab UI
```

## Notes and limits

- The selector prompt trims candidate entries to a 400-character excerpt and each chat
  message to 600 characters to control cost. Large libraries mean larger selector prompts.
- The manifest sets `interceptorTimeoutMs: 60000` (the default is 10 s, too short for an LLM
  call). Timeout and errors pass the prompt through unchanged.
- `spindle.generate.quiet()` is used for the selector, so it never re-enters the interceptor
  chain and inherits the chosen profile's model.
- Constant lorebook entries are skipped by design — Lumiverse always injects them.