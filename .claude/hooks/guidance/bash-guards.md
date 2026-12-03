---
description: "The three checks that refuse a Bash command by its text, what each refuses, and what to run in its place"
commands: find, git add
---

# Refused Bash commands

Three checks refuse a Bash command by its text rather than prompting. The `permissions.deny` rules in `.claude/settings.json` refuse the forms listed there, among them a `find` that starts at `.`, a parent, or an absolute or home path, or that runs, deletes or writes through what it finds, and the whole-tree staging Commits & Pull Requests forbids. Their refusal says nothing of what to run instead, so start `find` at a subdirectory or use `git ls-files`, and stage paths by name. `.claude/hooks/pre-bash-guard/pre-bash-guard.entry.ts` refuses a command that names `.env`, `.env.local`, `.env.development` or `.env.production` anywhere but in the quoted prose of a `git` or `gh` subcommand that takes a message, such as `git commit` or `gh pr create`, and its refusal lists those subcommands and names where the placeholder values are; it runs through `jq` and `bun`, and lets every command through on a machine missing either. In a worktree-isolated session a guard refuses a command it cannot show stays inside the worktree (`ticket-work`'s opening paragraph names the forms it passes and refuses). Write the words out as literals, and send a refused command's parts one per Bash call.
