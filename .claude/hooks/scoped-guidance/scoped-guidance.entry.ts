#!/usr/bin/env bun

/**
 * Point the model at a rule from `.claude/hooks/guidance/` once per session,
 * and again once the session is compacted, as additionalContext, when the
 * session reaches a file its `paths` cover, runs a command its `commands`
 * name, or fires an event its `events` list.
 * scoped-guidance.sh runs it for PreToolUse, PostToolUse and UserPromptSubmit.
 *
 * Before a call, the paths and the command the call names decide; after a
 * Bash call, the files git lists as changed decide, which covers a write whose
 * command named no path. Every judgment on those paths is in
 * scoped-guidance-decision.ts, and this file reads the payload, the rules, git
 * and the markers.
 *
 * The context is advisory, so every failure here exits 0 and prints nothing: a
 * hook that cannot decide must not stand between the model and its call.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";
import { Effect, Schema } from "effect";
import {
  HOOK_EVENTS,
  completeMarker,
  markerPrefix,
  namedPaths,
  parseScopedRule,
  pointerContext,
  projectRelative,
  reachesFor,
  rulesCountedForCompletion,
  ruleMarker,
  ToolInput,
} from "./scoped-guidance-decision.ts";
import type { CallFacts, ScopedRule } from "./scoped-guidance-decision.ts";

const StringEmptyWhenAbsent = Schema.String.pipe(
  Schema.withDecodingDefault(Effect.succeed(""))
);

const HookPayloadSchema = Schema.Struct({
  agent_id: StringEmptyWhenAbsent,
  cwd: Schema.String,
  hook_event_name: Schema.Literals(HOOK_EVENTS),
  session_id: StringEmptyWhenAbsent,
  tool_input: ToolInput.pipe(Schema.withDecodingDefault(Effect.succeed({}))),
  tool_name: StringEmptyWhenAbsent,
});

type HookPayload = typeof HookPayloadSchema.Type;

const decodeHookPayload = Schema.decodeUnknownSync(
  Schema.fromJsonString(HookPayloadSchema)
);

/** The `.md` files under `.claude/hooks/guidance/`, and the scoped rules among them. */
interface RuleFiles {
  readonly count: number;
  readonly rules: readonly ScopedRule[];
}

const readRuleFiles = (projectDir: string): RuleFiles => {
  const dir = path.join(projectDir, ".claude/hooks/guidance");

  const names = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .toSorted();

  const rules = names.flatMap((name) => {
    const rule = parseScopedRule(
      name,
      fs.readFileSync(path.join(dir, name), "utf-8")
    );

    return rule === undefined ? [] : [rule];
  });

  return { count: names.length, rules };
};

const gitLines = (projectDir: string, args: readonly string[]): string[] =>
  execFileSync("git", args, { cwd: projectDir, encoding: "utf-8" })
    .split("\n")
    .filter((line) => line !== "");

/**
 * Files that differ from the index, staged files that differ from HEAD, and
 * untracked files git does not ignore. The staged list covers a file a Bash
 * call wrote and then added, and it is empty where no commit exists yet.
 */
const changedFiles = (projectDir: string): string[] => [
  ...gitLines(projectDir, [
    "ls-files",
    "--modified",
    "--others",
    "--exclude-standard",
  ]),
  ...gitLines(projectDir, ["diff", "--name-only", "--cached", "--relative"]),
];

const reachedPaths = (payload: HookPayload, projectDir: string): string[] => {
  if (payload.hook_event_name === "PostToolUse") {
    return changedFiles(projectDir);
  }

  return namedPaths(payload.tool_name, payload.tool_input).flatMap(
    (written) => {
      const relative = projectRelative(written, payload.cwd, projectDir);

      return relative === undefined ? [] : [relative];
    }
  );
};

/**
 * A prompt names no path and runs no command, so only a rule's `events` can
 * bring it in; a tool call is read for all three.
 */
const callFacts = (payload: HookPayload, projectDir: string): CallFacts => {
  if (payload.hook_event_name === "UserPromptSubmit") {
    return { command: "", event: payload.hook_event_name, paths: [] };
  }

  return {
    command:
      payload.tool_name === "Bash" ? (payload.tool_input.command ?? "") : "",
    event: payload.hook_event_name,
    paths: reachedPaths(payload, projectDir),
  };
};

/**
 * `mkdir` both tests and claims the marker in one step, so of several calls
 * Claude Code issued together exactly one points at the rule, and it refuses
 * an existing path, so a marker another user created is not followed.
 */
const claimsFirstReach = (prefix: string | undefined, rule: ScopedRule) => {
  if (prefix === undefined) {
    return true;
  }

  try {
    fs.mkdirSync(ruleMarker(prefix, rule.name));

    return true;
  } catch {
    return false;
  }
};

const markCompleteWhenAllReached = (
  prefix: string | undefined,
  ruleFiles: RuleFiles,
  agentId: string
): void => {
  if (
    prefix !== undefined &&
    rulesCountedForCompletion(ruleFiles.rules, agentId).every((rule) =>
      fs.existsSync(ruleMarker(prefix, rule.name))
    )
  ) {
    fs.mkdirSync(completeMarker(prefix, ruleFiles.count), { recursive: true });
  }
};

const run = (
  stdin: string,
  projectDir: string | undefined,
  tmpDir: string
): string => {
  const payload = decodeHookPayload(stdin);
  const root = projectDir ?? payload.cwd;
  const ruleFiles = readRuleFiles(root);
  const reaches = reachesFor(ruleFiles.rules, callFacts(payload, root));

  if (reaches.length === 0) {
    return "";
  }

  const prefix = markerPrefix(payload.session_id, payload.agent_id, tmpDir);

  const reachedFirst = reaches.filter((reach) =>
    claimsFirstReach(prefix, reach.rule)
  );

  markCompleteWhenAllReached(prefix, ruleFiles, payload.agent_id);

  if (reachedFirst.length === 0) {
    return "";
  }

  return JSON.stringify({
    hookSpecificOutput: {
      additionalContext: pointerContext(reachedFirst),
      hookEventName: payload.hook_event_name,
    },
  });
};

try {
  const printed = run(
    await text(process.stdin),
    process.env.CLAUDE_PROJECT_DIR,
    process.env.SCOPED_GUIDANCE_TMP ?? os.tmpdir()
  );

  if (printed !== "") {
    console.log(printed);
  }
} catch {
  process.exitCode = 0;
}
