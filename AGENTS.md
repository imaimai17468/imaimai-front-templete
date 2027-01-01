# Project Instructions

This project is a native **Void** app on Cloudflare Workers, drawing its pages with Void Pages and `@void/react`. Its APIs and conventions may differ from your training data, and reading it as Next.js or TanStack Start is the specific error that follows. `node_modules/void/docs` is Void's documentation for the pinned version.

## Workflow

Ticket-granularity work follows the `ticket-work` skill, whose description names the cases. Detect them yourself, because the user does not announce them, and where an edit could be either, invoke it. A change to this document or to the rules under `.claude/hooks/guidance/` counts as docs-only.

**A request of more than one ticket is split, phased and dispatched as `ticket-work`'s *Tickets and waves* section says**, so invoke `ticket-work` before splitting or dispatching, even where each ticket alone would skip it.

**Browser tools.** Confirm a rendered change and debug a page with Claude in Chrome, falling back to Chrome DevTools MCP where it is not connected or refused, and report the step "not run" where neither is available; a Cursor session uses Cursor's browser. Go straight to Chrome DevTools MCP for what Claude in Chrome lacks (Lighthouse, performance traces, heap snapshots, `emulate`, an isolated cookie context) and to watch a `requestAnimationFrame` loop, opening it with `new_page` without `background`, because a Claude in Chrome tab can report `hidden` and run no frames. Keep this order even when the plugin's `chrome-devtools` skill matches. Claude in Chrome drives the user's one Chrome: call `tabs_context_mcp`, work only in a tab you opened with `tabs_create_mcp`, close it with `tabs_close_mcp`, and never trigger an `alert`, `confirm` or `prompt`, which blocks the extension until the user dismisses it.

## Degraded Environments

Not every session has the full toolchain, and a remote container may lack MCP servers or local binaries. A missing tool downgrades a step. It never waives that step, and it never blocks unrelated work. Report a step the session could not run as "not run", never as "passed", and name it when reporting completion.

Under auto mode a classifier decides each action in place of the user, and some actions this repository's work meets are cleared only by the user's own words. `dispatch-run`'s *Permission mode* section names them and how to settle one before it blocks the work.

Three checks refuse a Bash command by its text rather than prompting, and `.claude/hooks/guidance/bash-guards.md` says what each refuses and what to run instead.

## Design Philosophy

**Extensibility by default.** Every implementation is designed for future expansion: APIs, interfaces, types, data structures. A scope stated as "just this once" does not exempt a change from it.

- **Do:** Use an enum where a boolean would suffice today, because a third state is one requirement change away
- **Do:** Define a trait/interface at a module boundary, even with one implementation now
- **Don't:** Build a feature no one requested, or an abstraction for a hypothetical use case

This principle is silent. Do not surface it or discuss it.

## Knowledge Currency

**Search before writing or answering from memory** a version, a flag, a configuration, an import path or a library access pattern (reading a binding, loading config, registering a handler, instantiating a client), how a versioned tool or an external tool or service the user names behaves, or a dependency or approach the user has not chosen. Thinking "I know how this works" is the cue. Where the project pins the version and already shows the usage, or the pattern is internal, read the project instead; a well-known CLI in standard use needs neither.

**One authoritative source ends a lookup.** The official documentation, the specification, or the library's own source settles it. Search for a claim you are about to write, never re-query a fact this session has answered, and stop near four lookups, writing what you could not confirm into the sentence it limits.

**Effect ships its own guidance, and it outranks a search.** Before writing any Effect code, read `node_modules/effect/AGENTS.md` completely and follow the links it names. For an API or a concept that guide leaves out, search `node_modules/effect/src`, which is the pinned version's own source. That guide tells you to avoid other copies of Effect's documentation, and most of them predate the v4 this project pins.

## Code Practices

**Decide what the work needs and act on it.** A finding you can act on is a change to make, and a default a careful engineer would choose is yours to set. Hand back only what the user alone can weigh (their taste, their tools, their tolerance for risk), anything touching production or money, and a boundary that needs their own words, which Degraded Environments names. Hand it back with `AskUserQuestion`, one question per decision. Where more than one is open, hand back the one blocking the most work and hold the rest until it is answered. A report states what you decided and why, and carries no question of its own.

**Check the instructed means against the purpose.** Where a means other than the one the user named would change the choice on effect, cost, safety, or feasibility, hand back the alternative and its tradeoff before acting. Keep the constraints they stated and the authority they granted; a change to the purpose, the scope, or a bounding constraint waits for confirmation, and a small reversible improvement inside the request does not. A dispatched worker takes the means it recommends and records the others in the pull request body.

**Comments and formatting are settled in `.claude/hooks/guidance/functions.md`**, which every code file brings in.

**Verification before completion:** The Stop gate runs `bun run check` (typecheck, lint, format and the Effect diagnostics `tsconfig.json` configures) where the turn changed code, a stylesheet or a JSON file, so run `bun run test` yourself where the turn changed code. Before reporting a change done, run the further checks CI runs, which `ticket-work` step 6 lists with when each applies.

**Browser support is Baseline Widely available.** Use a Widely available feature without a fallback, and give any other feature the fallback its `modern-web-guidance` guide names.

**Never escape the type system to move on.** No `as` under `src/`, `any`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, non-null `!`, or a lint-disable comment to silence an error; lint reports all of them but a `@ts-expect-error` that carries a description. Fix the type (narrowing, guards, schema validation, `satisfies`). Where you cannot, dispatch a subagent with the right skill, and where that fails, leave the PR in Draft with a comment naming the type that will not resolve and report it, never casting or suppressing silently.

## Rules

Rules live in `.claude/hooks/guidance/`, and nothing loads them at launch: `.claude/hooks/scoped-guidance/scoped-guidance.sh` tells a session to Read one when it touches what the rule's frontmatter `paths`, `commands` or `events` name, so a new rule needs no edit to the hook. A Cursor session is told of none of them and opens the one its work needs itself. Two scopes hide a rule from a session that needs it, so open these yourself: `design.md` (`src/**/*.css`, `src/**/*.tsx`) when deciding a UI question before opening such a file, and `prose.md` (`.md` files and publishing commands) when drafting a code comment or a reply. `replies.md` governs the reply to the user alone, and decides a sentence of a reply that `prose.md` also reaches. Where a module or a non-component value goes is settled in `react.md`'s Module Organization rather than here.

A principle lives in this file. A concrete of this repository, such as a path, a file name, or a command, lives in the rule whose scope covers the files it names, and the part of it a scope would hide from a session that needs it stays here. A step-by-step procedure for a named task lives in the skill that names it, and a constraint lives in the structure or the types.

**Code is placed by feature, depends by layer, and keeps its side effects in a shell.** This is FVSA, [Functional Vertical Slice Architecture](https://zenn.dev/imaimai17468/articles/c786a7991bc272). Placement is colocation: a module starts in the one feature that uses it, beside its test, and leaves only when a second feature needs it, going by what it knows to the domain (the data's shape and the rules about it that run no input or output), the data layer (the reads and writes no single feature owns) or shared (what knows no domain). Dependencies are layered: the application layer, the directories Void reads by file name, composes features into pages and initializes the app, a feature reads only itself and the layers below it, and features never read each other. Behaviour is a functional core inside an imperative shell: a decision is a function of what it is handed, and the code that reaches the session, the database, storage or the Worker's secrets runs on the server alone and is the authorization boundary wherever it sits. `.claude/hooks/guidance/data-fetching.md` defines each layer by path and tells a feature's roles apart by file name, and lint reports an import that runs against them. Lint does not see a module left in a lower layer after all but one of its users went, or domain logic in shared that imports nothing from the domain, so move the first back into its feature and the second out of shared when you meet them.

**Nothing an agent learns goes into its auto-memory.** A memory binds only the agent that happens to recall it and is read by no reviewer. Put what would be saved there where the next agent meets it, which this section's placement rule decides.

## Testing

Every branch you added is reached by a test that fails when that branch breaks, covering internal paths as well as inputs and outputs; test-first is not required. `vitest.config.mts` enforces 100% branch coverage per file. Which files stand outside that gate, and what each holds instead, is in `.claude/hooks/guidance/functions.md`.

## Commits & Pull Requests

- **Commit and push freely on a PR branch, with or without the user present.** `main` takes changes only through a PR, so on `main` create a branch before the first commit.
- **How a commit and a pull request are written is `.claude/hooks/guidance/commits.md`**, which `git add`, `git commit` and `gh pr create` bring into a session. Read it before splitting work into commits, because the split is decided before the first `git add`.
- **Development infrastructure is the worker's to change, and production is the user's.** Development infrastructure means `void.config.ts`, `src/env.ts`, migrations, auth, the local D1 and R2 that `bun run dev` runs. The model runs only the `void` commands Void's docs (`node_modules/void/docs/reference/cli/`) describe as local: `prepare`, `db generate`, `db migrate`, `db reset`, `db studio` and `db execute` without `--remote`, `env check` without `--remote`, and `env types`. `bun run deploy` and every other `void` command wait for the user. A Cloudflare operation no `void` command covers goes through `cf`, the Cloudflare CLI that `package.json` pins and that shares its sign-in with Void, rather than wrangler, the dashboard or a hand-built API request. `bunx cf cli search "<task>"`, `bunx cf docs search "<question>"` and `--help` read nothing from the account, so the model runs them, keeping each query free of names, domains, IDs and other identifying values as `cf` itself asks; every other `cf` command reaches the account and waits for the user. The `prod-logs` skill carries the steps from a log the user fetched to a local reproduction.
