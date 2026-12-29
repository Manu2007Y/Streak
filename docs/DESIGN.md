# Streak: Design System & UI/UX Spec

## 1. Visual Direction

**Aesthetic:** Engineered, crisp, distraction-free consumer app (think Linear + GitHub + Strava). Dark-first with an equally sharp light mode.
**Hard visual rules (must follow):**

- **NO** default Tailwind blue-grey (`slate-900`, `gray-800`) backgrounds. Use true neutral zinc/obsidian.
- **NO** neon or orange-to-pink gradients on backgrounds, cards, or buttons.
- **NO** heavy drop shadows in dark mode; use crisp `1px` borders and subtle surface elevation instead.
- **NO** cramped admin-dashboard sidebar on desktop. Use a clean top navigation bar with a centered `max-w-5xl` (1024px) container.

## 2. Colour Palette (CSS Variables / Tokens)

### Dark Mode (Default)

| Token              | Hex       | Usage                                      |
| ------------------ | --------- | ------------------------------------------ |
| `--bg-canvas`      | `#09090B` | Page background                            |
| `--bg-surface`     | `#121215` | Primary cards, navbar, bottom bar          |
| `--bg-elevated`    | `#1A1A1F` | Inputs, hover states, modals, nested pills |
| `--border-subtle`  | `#242429` | Default card & table borders (`1px`)       |
| `--border-strong`  | `#35353D` | Hover borders, active inputs               |
| `--text-primary`   | `#FAFAFA` | Headings, streak numbers, primary labels   |
| `--text-secondary` | `#A1A1AA` | Metadata, dates, table headers             |
| `--text-muted`     | `#63636E` | Placeholders, disabled text                |

### Light Mode

| Token              | Hex       | Usage                                   |
| ------------------ | --------- | --------------------------------------- |
| `--bg-canvas`      | `#F8F8F7` | Warm off-white page background          |
| `--bg-surface`     | `#FFFFFF` | Cards, navbar, modals                   |
| `--bg-elevated`    | `#F1F1EF` | Inputs, secondary buttons, subtle pills |
| `--border-subtle`  | `#E4E4E7` | Default borders (`1px`)                 |
| `--border-strong`  | `#D4D4D8` | Hover & focus borders                   |
| `--text-primary`   | `#111113` | Primary text & numbers                  |
| `--text-secondary` | `#52525B` | Secondary labels                        |
| `--text-muted`     | `#A1A1AA` | Placeholders                            |

### Semantic & Status Colours (Shared, adjust tint opacity per theme)

| Role               | Hex       | Usage                                                                                     |
| ------------------ | --------- | ----------------------------------------------------------------------------------------- |
| `--accent-primary` | `#10B981` | Completed target, active streak badge, primary CTA fill (`#059669` hover), heatmap levels |
| `--status-warn`    | `#F59E0B` | Compensation active (3x), streak-at-risk banner, #1 leaderboard rank                      |
| `--status-leave`   | `#38BDF8` | Leave day pill & heatmap cell (calm, non-punitive)                                        |
| `--status-danger`  | `#EF4444` | Missed day, streak lost, delete confirmation, form errors                                 |
| `--diff-easy`      | `#10B981` | DSA Easy badge (10% tinted bg + solid text)                                               |
| `--diff-medium`    | `#F59E0B` | DSA Medium badge (10% tinted bg + solid text)                                             |
| `--diff-hard`      | `#F43F5E` | DSA Hard badge (10% tinted bg + solid text)                                               |

_Accessibility rule:_ Never rely on colour alone—always pair status colours with a short label or Lucide icon (e.g., Check, Flame, Shield, AlertTriangle).

## 3. Typography & Spacing

- **UI & Headings:** `Plus Jakarta Sans` (weights 500, 600, 700). Tight letter-spacing (`-0.02em`) on headings.
- **Numbers, Streaks, Timers & Question #s:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` so numbers align cleanly and never jitter when counting up.
- **Icons:** `lucide-react` exclusively, `1.75px` stroke width.
- **Border Radius:** Cards `14px`, Buttons & Inputs `10px`, Badges/Pills `9999px` (or `6px` for table tags).
- **Spacing:** Generous internal card padding (`20px` mobile, `24px` desktop). Grid gap `16px`–`20px`.

## 4. Navigation & Responsive Layout

- **Desktop (`>= 768px`):** Sticky top header (`56px` height, translucent backdrop blur) with:
  - Left: Wordmark (`Streak` with small emerald dot/flame icon).
  - Center: 3 clean nav links (`Home`, `Tasks`, `Activity`) + `Admin` (only visible to admin).
  - Right: Theme toggle (Sun/Moon) + User avatar/menu (Logout).
- **Mobile (`< 768px`, tested at `360px`):**
  - Compact top bar (`52px`): Wordmark + countdown pill + theme toggle.
  - Fixed bottom navigation bar (`60px` + safe area): `Home`, `Tasks`, `Activity`, plus a prominent emerald `+ Log` button or FAB.
- **Zero horizontal page scroll** at `360px`, `768px`, and `1280px`. Wide tables convert to stacked cards on mobile or scroll inside a bordered container.
- All touch targets >= `44px`. Inputs use `inputMode="numeric"` for question numbers and minutes.

## 5. Key Screen UX Blueprints

### Home Screen (Primary Daily Hub)

1. **Top Context Strip:** Greeting/date + live monospace countdown pill (`Resets in 04:12:30` to 5:30 a.m. IST).
2. **Task Cards Grid:** 1 column on mobile, 2 columns on desktop. Each card has strict 3-tier hierarchy:
   - **Header:** Task title, subtle type tag (`DSA` / `Time`), and an inline `+ Log` button (opens a fast slide-over/modal so logging takes 2 taps without leaving Home).
   - **Hero Row:** Left shows today's progress (e.g., `2 / 3 pts` or `45 / 60 min` with a clean horizontal progress bar that turns emerald on completion). Right shows the large monospace Daily Streak (`14` with flame icon) and a smaller Weekly Streak pill (`3w`).
   - **Footer Strip:** Compact 7-day Mon–Sun dot bar (emerald = done, sky = leave, amber = compensated, red = missed, hollow = upcoming) + Leaves remaining (`2 leaves left`) + Weekly target indicator (`1 Hard ✓` or `0/1 Hard`).
3. **Compensation State (inline on the card):** If a streak is lost and compensation is open, the card border turns `--status-warn` (`#F59E0B`), shows `0` alongside `Was 31`, displays a `Compensate (3x)` CTA button, exact work needed, and the countdown. Once active, show a single clear 3x progress bar.

### Quick Log Entry Modal / Sheet

- Opens as a bottom sheet on mobile and centered modal on desktop.
- **DSA:** Numeric question number input (auto-focus), 3 segmented pills for `Easy (1)` / `Medium (2)` / `Hard (3)`, toggle for `Optimal` vs `Solved (0 pts)`, live points preview chip.
- **Warnings inline before submit:**
  - Repeat question number: muted amber banner (`Already scored — will log for 0 pts`).
  - Past date (closed day): warning banner (`Late entry — will not repair your streak`).

### Task Detail & Leaderboard

- **Header:** Task name, Join/Leave button, and a collapsible/inline Rules pill bar (Daily min, Weekly target, Leave allowance).
- **Activity Heatmap:** GitHub-style contribution grid using emerald intensity shades + sky blue for leave days.
- **Leaderboard:** Segmented toggle for `This Week` | `This Month` | `Past Winners`. Clean ranked rows (Rank #, Username, Score in monospace, Win Count badge). Rank #1 gets a subtle amber left-accent bar and trophy icon. Smooth Framer Motion layout transitions when ranks shift.

### My Activity

- Task selector tabs + Date range filter + `Download Report (.html)` button (secondary outline button with download icon).
- Clean table with subtle row hover, monospace numbers, colour-coded status pills (`Completed`, `Leave`, `Compensated`, `Missed`, `In Progress`), and inline Edit / Delete actions (Delete triggers a confirmation modal).

### Login & Admin

- **Login (`/login` and `/admin/login`):** Centered single card (`max-w-sm`) on `--bg-canvas`, zero clutter, clear inline error banner.
- **Admin:** Tabbed workspace (`Users`, `Tasks`, `Entries`, `Results`, `Audit Log`) reusing the exact same table and modal components.

## 6. Motion & Micro-interactions (Framer Motion)

- Routine transitions: `150ms–220ms`, ease-out. Never bouncy or sluggish.
- Progress bar fill + number count-up on entry logged.
- Subtle emerald glow pulse (once, `400ms`) when daily minimum is reached—no full-screen confetti.
- Respect `prefers-reduced-motion`. Use skeleton loaders matching card dimensions during fetches.
