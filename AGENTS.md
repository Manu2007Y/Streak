# AGENTS.md

**Streak** is a private website where a group of friends logs tasks, keeps streaks and competes on per-task leaderboards.

## Read first
1. `docs/PRD.md`: rules of the product. This is the source of truth.
2. `docs/DESIGN.md`: screens and interface.
3. `docs/ARCHITECTURE.md`: stack, data and calculation logic.
4. `docs/TASKS.md`: build order.

## How to work
- Do one phase of `docs/TASKS.md` at a time. Stop after it and wait for approval.
- Before coding a phase, show a short plan.
- A phase is finished only when every "done when" check passes. Show the evidence.
- If a rule is missing or unclear, ask. Do not invent it.
- Do not add features that are not in `docs/PRD.md`.

## Quality bar
The frontend must look and feel high-end. Follow `docs/DESIGN.md` for every screen. A screen that works but looks like a default template is not done.

## Must not break
- A day starts at 5:30 a.m. Asia/Kolkata. A week starts Monday, at the same time.
- Late entries and edits never repair a streak.
- Locked weekly and monthly results do not change, except by the admin.
- Passwords are hashed. Secrets stay out of Git.
- Every permission is checked on the server.
- Streak and leaderboard logic has tests that use a fake clock.
