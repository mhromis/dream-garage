# Dev Process

How work moves on this project. Builds on the process used for an earlier project (Dex), with three upgrades: specs live in the repo instead of being copy-pasted, an independent reviewer checks work before Max does, and API keys have a defined home from day one.

---

## Quick facts

- **Builder:** Claude Code (CLI or VS Code extension)
- **Branch model:** `main` only until there are users or collaborators
- **Git identity:** `mhromis`

---

## Roles

| Role | Who | Owns |
|---|---|---|
| **Decider and verifier** | Max | Product calls, approving plans, running and checking results, API keys and accounts |
| **Product partner, researcher, architect** | Claude in chat (DreamGarage project) | Game design, research, specs and handoffs. Writes them directly into `docs/` in this folder |
| **Builder** | Claude Code | Plans and writes code from a spec, one commit at a time |
| **Reviewer** | A fresh Claude Code session or subagent that did not write the code | Checks the diff against the spec and the hard rules in `CLAUDE.md` before Max verifies |

The reviewer exists because the builder grading its own work is how "done" turns out not to be done.

---

## The loop

1. **Idea or question** comes up in chat.
2. **Chat Claude writes the spec** to `docs/specs/<phase>.md`: What, Why, Files, Verification, Not in scope, plus the handoff (the how).
3. **Max reviews the spec.** Edits are fine; decisions get added to `docs/decisions.md`.
4. **Max starts Claude Code** in the repo root (`claude`), and points it at the spec.
5. **Claude Code proposes a plan.** Max approves or adjusts.
6. **Build, one commit at a time.** After each commit:
   - **Reviewer pass:** in a separate session, run: *"Review the last commit against docs/specs/<phase>.md and the hard rules in CLAUDE.md. Report problems only."*
   - **Max verifies:** pulls, runs, checks.
7. **Results** go to `docs/research/` (spikes) or the spec is marked shipped (features).
8. **Decisions log updated** with anything settled along the way.

---

## API keys and secrets

**Where keys live:** only in `.env` at the repo root. It's gitignored. `.env.example` (committed) lists the names with no values.

**How to add or change a key:**
1. Open `.env` yourself in VS Code or Notepad (not through Claude).
2. Paste the value after the matching name, e.g. `VISOR_API_KEY=...`.
3. Save. Never paste keys into a chat with any Claude.

**Guardrails:**
- `.claude/settings.json` blocks Claude Code from reading `.env`.
- The gitleaks pre-commit hook blocks commits that contain anything key-shaped.
- Code never logs full request URLs (some APIs put the key in the URL).

**If a key leaks** (committed, pasted, or logged): rotate it in the provider's dashboard first, then clean up. Assume it was seen.

**Later (production):** keys move to the hosting platform's secret store under the same names. Code doesn't change.

**Accounts held by Max:** Visor, Auto.dev, Marketcheck. Keep provider permission emails (public display, storage) saved in `docs/research/provider-permissions/` as PDFs or text; they're the record if terms are ever questioned.

---

## Common git commands (same as Dex)

```
git status                # what changed
git log --oneline -5      # recent commits
git diff                  # unstaged changes
git reset --soft HEAD~1   # undo last commit, keep changes (not pushed yet)
git revert <hash>         # safely undo a pushed commit
git stash / git stash pop # set changes aside / bring them back
```

Never auto-approve `git push --force`, `git reset --hard`, or `rm` in Claude Code.

---

## What's intentionally NOT set up yet

- CI/CD, hosting, database, web app: decided after the spikes.
- Tests: spikes don't need them. **Scoring and price verification will**, and tests arrive with those specs.
- Linting/formatting: add when it becomes annoying.
