---
description: "How work is split into commits, how a commit message and a pull request are written, how history is kept, and how a review is answered"
commands: git add, git commit, git rebase, git push, gh pr create, gh pr edit, gh pr comment, gh pr review
---

# Commits and Pull Requests

- **One commit = one purpose.** Where two changes could be reverted independently, split them, and a drive-by fix is always its own commit. One review finding is one commit, so a round that raised four findings lands four commits. Never `git add -A`, `git add .`, or `git commit -a`. Stage explicit paths, and use `git add -p` to split hunks within a file.
- First line states **what improves**, not what you did. Prefixes: `feat` / `fix` / `refactor` / `test` / `docs` / `chore` (intent-based). Body in Japanese, and `fix`/`refactor` include a *why* line. End with a `Co-Authored-By:` trailer crediting the current model.
- **Force-push only to the PR's own branch and no other**, when resolving a conflict as `ticket-work`'s *Resolve a conflict by rebasing onto main* says.
- **History:** while a PR is Draft, keep its commits clean (rebase freely). Once review has started, never rewrite reviewed commits. Add fixes on top, so the PR keeps each review finding next to the commit that answered it, and merge it with the squash `ticket-work` step 7 runs.
- **Answer every review comment in its thread.** Name the change you made, or the reason none was needed. Where you judge the finding wrong, the user decides: give them the problem the reviewer found, the change the reviewer asked for, and your reason for refusing, so they can decide without reading the thread.
- **Name a PR or an issue by the work it carries**, such as `ページを Void Pages で描く` rather than `#475` alone, and link the PR rather than a commit SHA, because the PR holds the reason for the change.
