# Architecture

## Stack
| Layer | Choice |
|---|---|
| Frontend | React with TypeScript (Vite), Tailwind CSS, Framer Motion |
| Backend | Node.js with Express, TypeScript |
| Database | PostgreSQL with Prisma migrations |
| Auth | Server sessions in secure HTTP-only cookies, argon2 hashing |
| Export | Self-contained HTML report |
| Tests | Vitest |

Folders: `frontend/`, `backend/` and `docs/`, with `AGENTS.md` in the root. The rules engine is its own module inside `backend/`.

## Data
| Table | Holds |
|---|---|
| users | username, password hash, role |
| tasks | creator, name, type, unit, daily minimum, weekly target, leave allowance |
| memberships | user, task, join date, leave date |
| entries | membership, app date, question number, difficulty, status, minutes, created and updated times |
| day_results | membership, app date, result (completed, leave, compensated, missed) |
| compensations | membership, missed date, state, streak before |
| period_results | task, week or month, totals, winners, locked time |
| audit_log | admin changes |

## Rules engine
- Store timestamps in UTC and time amounts in whole minutes.
- One function converts a timestamp to its **app date** and is the only place that knows about 5:30 a.m.
- The clock is passed in, so tests can set any time.
- Streak, leave, compensation and ranking logic are plain functions with no database calls.
- The server calculates points. It never trusts points sent by the browser.

## Closing days and periods
- A scheduled job runs after 5:30 a.m.
- The server also catches up on any unclosed days when it starts and on requests, so a sleeping server loses nothing. Running it twice must change nothing.
- A closed day's result can get worse after an edit, never better. The admin can override.
- A day with compensation open stays pending until the window closes.
- A locked period_results row is not recalculated, except by the admin.

## Security
Validate all input, rate-limit login, protect against CSRF, check ownership on every entry and download, and keep secrets in environment variables.
