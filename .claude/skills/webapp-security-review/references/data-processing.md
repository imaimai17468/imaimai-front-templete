# Data processing

Draws on chapter 16 (XML・シリアライズ・データ処理).

A parser or deserializer turns request bytes into a value before any validator sees it, and some formats let the bytes steer that step: an XML entity makes the parser read a file or a URL, an object-rebuilding format resolves classes and runs their code while it decodes, and a small nested or compressed input expands into something large. The question for each entrance is what the parser may do with bytes a caller chose, because a check that runs after the parse cannot undo what the parse already did.

## Where the decision lives here

Void parses an action's body, and the schema `defineHandler.withValidator` receives only ever sees its result (`readBody` and `formRecordToObject` in `node_modules/void/dist/validator-*.mjs`, Void 1.11.0):

- A `multipart/form-data` or `application/x-www-form-urlencoded` body is parsed by Hono's `c.req.parseBody()`, which keeps the last entry of a repeated name, and the record it returns is rebuilt into an object. A key written as `a[b]`, `a[0]` or `a[]` becomes a nested object or an array, with at most 32 key segments, 10,000 nested objects and array slots, and an index no larger than 10,000; each key is written with `Object.defineProperty`, so a `__proto__` segment becomes an own property rather than a prototype. A `File` stays a `File`.
- Any other body is parsed by `c.req.json()`, which builds JSON's plain data and nothing else.
- A body either parser throws on answers 400 with `{"error":"Invalid form body"}` or `{"error":"Invalid JSON body"}` before the schema runs.

The schema then decodes the parsed value with Effect `Schema`, as `ProfileFormSchema` in `src/entities/user/gateway/save-profile.ts` does, and `input-validation.md` covers that step. A loader and a route handler parse no body unless they call `c.req.json()`, `c.req.parseBody()` or `c.req.text()` themselves; none does today.

Two topics of the chapter have no counterpart here, each checked on 2026-12-03:

- **XML external entities.** Nothing parses XML: `git grep -n -i -e xml -e DOMParser -- src package.json` finds only `image/svg+xml` as a MIME type the avatar tests expect to be refused.
- **YAML loaders.** `yaml` is a devDependency, imported only by `scripts/claude-frontmatter/claude-frontmatter.ts`, which reads this repository's own files rather than a request.

Object-rebuilding deserialization has no counterpart either. Nothing in `src/` rebuilds a class by name, `git grep -n -e 'eval(' -e 'new Function' -- src` finds nothing, and both of Void's body parsers build plain data, so the check below binds the first parser that does more.

## Checks

**Each entrance names the formats it accepts, and each format's parser is known.** For every hit of `git grep -n -E '^export (async )?(const|let|function) (loader|action|actions|GET|HEAD|POST|PUT|PATCH|DELETE)([^A-Za-z0-9_$]|$)' -- src/pages src/routes`, write down the content types that reach it and the function that parses each. An action built with `withValidator` takes a form body and a JSON body alike, whatever its form sends: on 2026-12-03 a JSON body `{"name":"Json"}` to `/profile` saved the name as the multipart form does. The schema is what refuses the shapes it does not expect, as `ProfileFormSchema` refuses a non-`File` `avatar`, and `avatar` cannot arrive as a `File` in JSON. `serveAvatar`, which `src/routes/api/avatars.ts` answers `/api/avatars` with, reads only a query parameter. The code is right where each parsed value is decoded from `unknown` before use. It is wrong where a handler casts or destructures a parsed body directly.

**A parser added in front of the schema is reviewed as a deserializer.** A route that calls a library to parse its body, or an action that turns a field into objects before the schema sees it, lets any caller's bytes drive that library's decode code. Read its decode side as code a stranger drives: it is wrong where it calls a constructor, resolves a name, or allocates in proportion to a count the payload states.

**Size is bounded before the bytes are parsed.** Void checks no body's size before `parseBody()` or `json()` reads it, so the bound is whatever limit Cloudflare places on a request body; that limit depends on the account's plan, and `deployment.md` holds what Cloudflare's limits page said. `MAX_AVATAR_BYTES` (`src/shared/lib/storage/avatar-validation.ts`) is checked by `AvatarFileSchema` in `save-profile.ts` on a `File` that has already been parsed into memory, so it bounds what reaches R2 and not what the Worker parsed. Where an entrance needs a lower ceiling, compare `Content-Length` with it before calling the parser, and still count the bytes actually read, because the header is the caller's claim.

**A file whose format is itself a document is refused or neutralized.** SVG is XML, and a browser runs script inside it. `avatarExtensionForMime` and `avatarContentMatchesMime` in `src/shared/lib/storage/avatar-validation.ts` accept PNG, JPEG, WebP and GIF only and compare the leading bytes with that type's signature, and `AvatarObject.response()` in `src/entities/user/gateway/avatar/bucket.ts`, the only way a route or component reaches an object's bytes because `arch-rules/layer-boundaries` bans `void/storage` from both, serves each with the image type its key names, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`. A new upload path is right where it holds the same two guards.

**A stored value is decoded again when it is read.** The origin of a value decides its trust, and D1 holds what users wrote. A read is right where the row goes through a `Schema` decode, as `ProfileRowSchema` in `src/entities/user/gateway/read.ts` decodes the row `findProfile` reads. `UserAvatarKeys.find` in `src/entities/user/gateway/avatar/update.ts` takes `avatarKey` without one, and a later step treats that value as a bucket key, so review that use as input handling. Either way, a value a user supplied stays a value at every later query (`sql-injection.md`) and at every render.

**A parse failure answers with a fixed message.** Void answers a body it cannot parse with the fixed 400 above, and on 2026-12-03 `not json` under `Content-Type: application/json` answered `{"error":"Invalid JSON body"}`, naming no parser and quoting nothing. A route that parses with its own code is right where it does the same, and logs the detail rather than returning it.

**A new format starts from JSON.** Where an import or a webhook needs a format, choose one that decodes to plain data, decode it with a `Schema` at the wire, and bound its size, depth and item counts before or during the parse. Where XML cannot be avoided, the parser's own documentation has to say that DTDs and external entities are refused, and a test sends a document with an external entity and expects a rejection with no file or network read.

## Reproduce locally

Replay the profile save with its format changed, and with fields the schema does not declare. On `bun run dev`, with `U` set to the URL it prints, create a session as `csrf.md`'s reproduction does. Send the save with `-H 'Content-Type: application/json' -d '{"name":"Json"}'` in place of the form, then with `--data-binary 'not json'` under the same content type, then as a form with `--form-string name=Extra --form-string role=admin --form-string email=evil@example.com --form-string avatarKey=x --form-string '__proto__[x]=1'`, each with the cookie and `-H "Origin: $U" -H 'X-VoidPages: true' -H 'X-VoidPages-Version: 2' -H 'Accept: application/json'` to `$U/profile`. Read the row with `mise exec -- bunx void db execute "select * from user"` (`SKILL.md`) after each.

On 2026-12-03 the JSON body answered 200 and saved `Json`, which shows the action takes JSON as well as a form. The malformed body answered 400 `Invalid JSON body` with the row unchanged, which shows the parser refused it before the schema ran. The form with the extra fields answered 200, and the row changed only its `name` while `email` kept the address the account signed up with and `avatarKey` stayed empty, which is the result expected of undeclared fields. A row whose other columns changed would mean a field outside the schema reached the write.

## Fix and pin

Put the refusal at the step where the bytes are still bytes: a size ceiling before the parser, a parser configured to do nothing but build data, and a `Schema` decode from `unknown` right after it. Keep what a caller may send down to one format per entrance where the feature allows it.

Pin the schema's refusal of every other shape, as `src/entities/user/gateway/save-profile.test.ts` already does for refused names and avatars. For a new format or adapter, add a test that sends the hostile input (an external entity, a payload that states a count far beyond its bytes, a body one byte over the ceiling) and asserts in one `toStrictEqual` both the rejection and that the store or the fake reader it would have reached was not called.
