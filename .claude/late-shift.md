# Late-Shift profile

## Task sources
- Backlog: .late-shift/backlog.md
- Also read: docs/TODO.md, docs/HANDOFF.md, docs/MOBILE_PARITY_CHECKLIST.md, docs/sprint-*-checklist.md
- If the agenda runs out before the deadline: re-read those docs for anything left that needs no user help, and do it.
  Stop only when nothing remains that can be done without the user.

## Definition of done
- Verify command: per package, depending on what changed.
  - web/: `npm run lint` and `npm test`
  - mobile/: `npm run typecheck`, `npm run lint` and `npm test`
- Also required: docs updated when behaviour or status changes (tick TODO/checklist items).

## Tracking files to update when a task finishes
- Tick the matching item in docs/TODO.md / the relevant checklist.

## Git
- Mode: git
- Protected branches: main (never touched). development is also PR-only: never commit to, push to or merge into it.
- Integration branch: development (branch from it; PRs target it)
- Branch names: <type>/<description>, type feat|fix|hotfix|chore|docs|refactor|test; lowercase, hyphens, description 3-50 chars. Invalid names are auto-deleted by CI. Follow CONTRIBUTING.md.
- Commit messages: Conventional Commits (feat:, fix(mobile):, docs:, chore:)
- Commit attribution: the committing agent's own session line
- When a task is done: push the topic branch (`git push -u origin <branch>`) and open a PR with `gh pr create --base development`. Never merge the PR. Never push main/development, never force-push.
- Follow CONTRIBUTING.md and CLAUDE.md exactly. Required CI checks: web-quality, web-integration, mobile-quality, branch-name.

## Allowed and forbidden
- Forbidden: global/system config, repo settings/rulesets/branch protection, deleting user data, uploading project content anywhere except pushing branches/PRs to origin, touching .env secrets.
- Package installs: only project-local, and only if a task truly needs it (prefer none).

## Tooling notes and pitfalls
- Node 26 (.nvmrc). Windows + Git Bash/PowerShell.
- Web is Next.js + Prisma (web/); mobile is Expo (mobile/). Don't start long-running dev servers in the foreground.
- Phone testing requires the user; skip anything needing a physical device.

## Defaults
- Default deadline: 11:00
