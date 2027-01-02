# AGENTS.md

Project rules for every agent session working in this repository — pi, cezar
tasks, Claude Code, Cursor, or anything else that reads this file.

## Branch workflow — required

- **Never do work on `main`.** No commits, edits, or generated files in the
  main checkout.
- Create a branch off the latest `origin/main` for every change
  (`feat/…`, `fix/…`, `docs/…`, `wip/…`).
- Commit on the branch, push to `origin`, and open a pull request against
  `main`. Land work only through a reviewed PR.
- If you find uncommitted changes sitting on `main`: do not build on them and
  do not discard them. Move them to a branch
  (`git checkout -b <name> && git add -A && git commit -m "WIP: …"`), restore
  `main` (`git checkout main && git pull`), then continue on the branch.

Cez tasks already run this way automatically — each gets an isolated worktree
on a `cez/<id>` branch. This file is the rule for every other session.

## Study app — starting it

When asked to start, launch, run, restart, or check the Deutsch B1 study app,
you MUST read `.agents/skills/start-app/SKILL.md` and follow it exactly — do
not improvise your own launch (e.g. plain `nohup npm start` in the worktree):
the app has to survive past the task, and only the skill's launch command does.
Run it from the main checkout `/repos/deutsch-B1-test-study-app` (it has
`node_modules` and the seeded DB), never from a task worktree.
