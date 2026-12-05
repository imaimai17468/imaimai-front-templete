---
description: Reads and writes end to end. Which layer a file belongs to, the bindings Void provides, what runs in the browser, how a page's loader and action, an API route and middleware hand a request to a gateway, gateway module shape, shared data, the signed-in guard, and what decodes a row
paths: src/**/*.ts, src/**/*.tsx
---

# Data Fetching

AGENTS.md settles that imports flow toward the entities and that a `gateway/` directory is the authorization boundary. This file defines the layers, and settles the shape inside a gateway and how a request reaches it. Void's own account of loaders, actions and shared data is in `node_modules/void/docs/guide/pages-routing/`.

## Layers

A path is read on two axes. The first is where a module is used. `src/pages/`, `src/routes/` and `src/middleware/` are the directories Void reads by file name, and they sit above the rest of `src/`. What one page alone uses sits under that page, in a directory whose name starts with `_` so that Void reads no page from it, and the root layout's own modules sit in `src/pages/_components/`, which only the files directly in `src/pages/` read. What sits outside a page splits by what it knows. `src/domain/<name>/` holds the shape of the data and the rules about it that run no input or output, which pages, components, routes, middleware and gateways may read. An entity reads Effect's value modules (`Schema`, `Option`, `Result`, `Array`, `Predicate` and the like) and none that builds an effect, a service or a layer, and lint also refuses the members of `DateTime` and `Schema` that read the clock or build an Effect or a Promise. A function a component calls hands back `Option.getOrNull(...)` with its return type inferred, as `currentUserOrNull` in `src/data/user/read.ts` does, because a component imports no Effect and `effect/noNullish` reports a `null` written in an entity. `src/data/` holds the gateway code no single page owns: what a middleware or an API route calls, because `src/routes/` and `src/middleware/` hold route files alone, the queries and storage access two operations share, and the runtime every gateway runs on. `src/shared/` holds what knows no domain, and imports nothing from `src/domain/` or `src/data/`, which `arch-rules/shared-imports-no-domain` reports. When a second page starts using a page's module, the module moves out into the directory that matches what it knows. A module outside `src/pages/`, `src/routes/` and `src/middleware/` imports nothing from those three directories, which `arch-rules/no-route-root-imports` reports.

The second axis is the role. A file's layer is the innermost role directory on its path: `components/`, `gateway/` or `entities/`, spelled with a leading `_` inside `src/pages/`. `src/shared/ui/` is the component layer too, being the one path `components.json` writes shadcn output to. Outside those, a file under `src/pages/` is a page, which runs in the browser as well, unless its name holds `.server.`; that file, and one under `src/routes/` (API routes) or `src/middleware/`, is a route file, which runs on the server alone. `src/shared/lib/` holds the platform adapters and the domain-free logic two or more places use, such as `document-headers.ts` and `utils.ts`. A page's `_lib/` holds Effect logic that page alone runs in the browser, such as the sign-in flow in `src/pages/login/_lib/`, because a component imports no Effect. `_lib/` is the page layer, so the page's `_gateway/` reads none of it, and what both need goes in `_entities/` where it runs no input or output, as `src/pages/profile/_entities/avatar-size.ts` does. Imports flow route, page and component → gateway → entities, except that a page or a component imports only types from a gateway, a `gateway/` directory is the authorization boundary wherever it sits, and `src/shared/lib/` is read by the layers above it and imports no entity. Test helpers sit in a `testing/` directory beside the modules they serve, and the ones that serve no one directory in `src/shared/testing/`.

`src/pages/` and `src/routes/` carry the URL space alone.

## Bindings

**A binding comes from Void, and nothing under `src/` restates its type.** Void binds `DB` because a module imports `void/db` and `STORAGE` because one imports `void/storage`. A binding no such import covers is declared under `cloudflare` in `void.config.ts`, and a secret the Worker reads is declared in `src/env.ts` and read through `env` from `void/env`. `bun run generate-void` writes their types into `.void/`, which `tsconfig.json` extends.

## What runs in the browser

A page file and a component run in the browser as well as on the server, and a gateway runs on the server alone. `arch-rules/layer-boundaries` refuses a value import from a gateway in a page or a component, and passes a type import, which leaves nothing in the bundle. A page reaches the server through the `index.server.ts` beside it, whose `loader` answers the page's GET and whose `action` takes what its form posts. That file, an API route under `src/routes/`, and a middleware under `src/middleware/` are the route files the Layers section above names, and each reaches D1, R2, the session and the Worker's secrets only through a gateway, because `arch-rules/layer-boundaries` applies a page's import bans (`BROWSER_EXTERNAL_BANS` and `BROWSER_PATH_BANS`) to them.

## Route files

A route file reads the request, hands it to a gateway function where it needs one, and turns the answer into a response. `coverageExclude` in `vitest.config.mts` leaves the route files out of the coverage gate, and `scripts/mutate/mutation-targets.ts` out of mutation, because the `CloudContext` Void passes a handler cannot be built in a test without a cast. `bun run smoke` requests the rows of `scripts/smoke/smoke.expected.ts` against a dev server in their place, so no test and no mutant reaches a branch written in a route file. Put the branch in the gateway function instead, and pass that function the parts of `c` it needs as values or callbacks, never `c` itself: `profilePageProps(c.get("shared").currentUser, () => c.redirect("/login"))`, `submitProfile(body, { failed: (message) => c.text(message, 422), saved: (currentUser) => { c.set("shared", { currentUser }); } })`, `serveAvatar(c.req.raw)`. Those exclusions cover everything under `src/routes/` and `src/middleware/`, so a module an API route or a middleware needs besides itself is a gateway module under `src/data/`, where the gate reaches it. A route the change adds, or whose answer it changes, gets its row in `scripts/smoke/smoke.expected.ts`.

## Gateway functions

- **An operation exports its Effect and the function that runs it.** The Effect has `never` in its error channel and turns each failure into the result its caller shows (`submitProfileResult`, `getAvatarResponse`), so a test drives it with test layers. The function beside it runs that Effect through a runner `makeRunHandler` in `src/shared/infrastructure/runtime.ts` builds, and returns the `Promise` the route file awaits (`submitProfile`, `serveAvatar`). `makeRunHandler`'s doc comment says what becomes of a defect.
- **A layer captures nothing from one request.** A gateway module that runs an operation calls `makeRunHandler` at module scope, so its runtime is created once per module and builds its layer on the first request, and the Worker keeps that module between requests, so a layer built for one request serves the next. A service reads the request's session or input when its Effect runs, as `CurrentSession.read` calls `getSession()` inside `Effect.sync`.

## Gateway shape

- **A directory is split by operation, not by layer.** `read.ts` and `update.ts` each hold their own authorization boundary, the services they read or write through, and the queries only that operation runs. A chain through a module both sides share reads as depth without adding a decision, so neither operation takes one.
- **The directory's shared module, named for what it holds (`persistence.ts` in `user/`), holds only what both operations use**, such as its persistence error, the helpers that log a cause and branch on it, and a query more than one operation issues. A shared query names the columns it may write rather than taking the row's type, because it takes the row's id as an argument and so reaches the store without the boundary its callers hold. A table added later brings its own directory and its own error.
- **A sub-directory carries an operation whose steps outgrow its file**, as `src/pages/profile/_gateway/avatar/` does for an upload that writes a bucket, writes a row, and rolls the object back when the row write misses.

## The test seam

- **A service declaration and the real implementation live in the same file.** The service is the substitution point, so a test provides a different `Layer` and needs no binding.
- **Name a service for the column or the object it reaches**: `UserNames`, `UserAvatarKeys`, `AvatarBucket`.
- **A test of the session itself runs inside `authContext.run({ state, user }, ...)` from `void/auth`**, as `src/shared/infrastructure/auth/session/current-session.test.ts` does. Every other gateway test provides a `CurrentSession` layer instead.

## Rows

A `Schema` decodes a row, rather than a hand-written mapping. Decoding is what turns a driver's `Date` into `DateTime.Utc` and its nullable columns into `Option`. An `entities/` directory (such as `src/domain/user/`) owns the schema a value crosses the wire as; the row schema stays beside the query that produced it. The auth tables come from Void's generated schema, imported from `@auth-schema`.

## Reading

- **A page's data is its loader's return value**, which Void hands the page component as props.
- **Props and shared data reach the browser serialized**, and an object with a prototype of its own, such as an Effect `Option`, cannot be sent (Void's `loaders.md` says so of a custom class instance), so a gateway hands a route file absence as `null` (`currentUserOrNull`) and every other value in the form its `entities/` schema encodes.
- **What every page reads comes from middleware as shared data.** `src/middleware/02.current-user.ts` reads the current user once per page request and sets it with `c.set("shared", ...)`, typed by the `CloudContextVariables` augmentation in that file. A layout or a page reads it with `useShared()` from `@void/react`, and a loader that needs the same value reads `c.get("shared")` rather than reading the row again.

## Writing

- **A write is the page's `action`**, declared with `defineHandler.withValidator({ body })`, where `body` is the gateway's schema passed through `Schema.toStandardSchemaV1` (`ProfileFormSchema`). Void validates a JSON body and a multipart one alike before the handler runs, and the same schema types the `data` the call site sends.
- **The form posts through `useForm("/profile", defaults)` from `@void/react`**, with `<form action={form.post}>`. `useForm` is built on React's `useActionState`, so the submission runs as a React action, and its `form.data` holds the values, so a failed submission keeps them. A file goes in with `form.setData`, and `action()` from `@void/react` is the awaitable alternative for a mutation that has no form.
- **An action that succeeds returns nothing, and Void runs the loader again**, so the page renders the row as the write left it, and no cached read waits to be invalidated.
- **A failure the form shows is answered as plain text with 422**, as `c.text(message, 422)` is, which the form reads as `form.error.message` (and `action()` returns as `result.error.message`). Void hands the call site only a few statuses (`categorizeActionError` in `node_modules/void/dist/pages/client.mjs` lists them) and throws the rest, 401, 403 and 5xx among them, to the error boundary. A body `withValidator` refuses is answered before the handler, and Void's page protocol turns its issues into `form.errors` keyed by field and carrying the schema's message (`flattenValidationErrors` in `node_modules/void/dist/protocol-*.mjs`). The component still checks the avatar's size before it sends, which saves the upload.

## The signed-in guard and shared data after a write

- **A page only a signed-in caller sees redirects from its loader**, through a gateway function that takes the redirect as a callback, as `profilePageProps` does with `() => c.redirect("/login")` when the shared `currentUser` is `null`. That redirect decides which page to show, and the gateway still authorizes every read and write, because a page action or an API route can be called without loading the page first.
- **An action that changes a value shared data carries sets shared data again** with the value read after the write, as the profile action's `saved` arm does, because middleware does not run again before the page is sent and the header would otherwise show the value from before the write.
