---
name: webstack-conventions
description: Use when writing or reviewing code in the Next.js, React, Tailwind, or Supabase projects on this machine — ai-ide, diamond-calendar, diamond-chat, diamond-contacts, diamond-link-original. Triggers on "next.js", "react component", "app router", "route handler", "supabase client", "tailwind", "api/db", "ai-ide".
---

# Web stack conventions

Shared conventions for the Next.js apps in `~/`. Each project is its own git
worktree, so project-local `.opencode/` config does not cross between them —
this skill is the global baseline.

## Baseline versions

Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript 5, Supabase
(`@supabase/supabase-js` 2.x, `@supabase/ssr` 0.12), `lucide-react`, `clsx` +
`tailwind-merge` via a `cn()` helper in `src/lib/utils.ts`.

## Layout

```
src/app/<route>/page.tsx        UI route
src/app/api/<domain>/<action>/route.ts   route handlers
src/lib/supabase.ts            supabaseAdmin (service role, server only)
src/lib/supabase-server.ts     cookies()-aware server client
src/lib/supabase-browser.ts    browser-side client
src/lib/utils.ts               cn() helper
```

## Supabase access patterns

Three clients exist for a reason. Match the file to the constraint:

| File | Use in |
|---|---|
| `supabase.ts` | Server components, route handlers, anything privileged |
| `supabase-server.ts` | Server code needing the request cookie session |
| `supabase-browser.ts` | Client components, interactive/auth flows |

Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser. It bypasses row-level
security. Anything imported by a `"use client"` file must use the browser
client.

Existing `/api/db/*` handlers (`chats`, `settings`, `skills`) all use
`supabaseAdmin` after reading the session from `cookies()`. Follow that shape
for new `/api/db` routes: `NextRequest` + `cookies()` + `supabaseAdmin`.

## Route handlers

- Return `NextResponse.json(...)`; set an explicit status for failures
  (`400`/`401`/`403`/`404`/`500`) rather than throwing bare errors.
- Validate and coerce request input before it reaches Supabase.
- Keep secrets server-side; route handlers run on the server by default.

## Components

- Server Components by default. Add `"use client"` only when the file needs
  state, effects, or browser APIs.
- Style with Tailwind utility classes; no separate CSS modules unless a
  pattern genuinely needs one. Tailwind 4 is configured in
  `components.json` — check it before assuming config paths.
- Icons from `lucide-react`.

## Environment

Secrets live in `~/ai-ide/.env` (gitignored). Do not read `.env` into a prompt
or log it; reference variables by name. If a change requires a new variable,
document the name and purpose rather than inlining the value.

## Tooling

`ai-ide` scripts: `npm run dev` (4 GB heap), `npm run dev:terminal` (the
`server.js` WebSocket file-tree/PTY server), `npm run lint` (ESLint),
`npm run build`. There is no `typecheck` script — use `npx tsc --noEmit`.

## Verify before reporting done

Run `npm run lint` and `npx tsc --noEmit` in the project you changed. Never
claim a change works without having run them.
