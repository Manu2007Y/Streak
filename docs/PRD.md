# Streak: product requirements

## 1. Purpose
One friend group logs daily work, keeps streaks and competes. It runs on honesty: no proof, no LeetCode check or API.

## 2. Accounts
- Login with username only at a single `/login` page. Usernames are unique, ignoring case.
- There is no public sign-up. Only the admin creates accounts (username only for normal users, username + password for admins).
- When an admin enters their username on `/login`, the page prompts for their password before signing in and opens `/admin`.

## 3. Tasks
- One user creates a task. Others join it and get the same rules.
- Only the task creator (or an admin) can edit or delete a task.
- The creator sets: name, type (DSA, time-based or number-based), an optional daily target (with leave allowance), and an optional weekly target. At least one of daily target or weekly target must be set.
- Time-based: the creator chooses minutes or hours, with optional daily minimum and/or weekly total time target.
- Number-based: the creator sets an optional daily minimum count and/or weekly total count target.
- DSA: optional daily minimum in points and/or optional weekly target (either N Optimal Hard questions per week or total weekly points).
- When both daily and weekly targets are set, the creator chooses whether weekly streak requires all daily targets + weekly target, or only the weekly target.
- When a task has only a weekly target (no daily target), daily streak, leaves, and compensation do not apply.
- On re-joining a task on the same day or the next day after leaving, streaks and activity continue. If one or more days were missed in between, streaks start fresh while old history is kept and already-scored question numbers earn no points again.

## 4. Entries
- DSA: question number, difficulty, status, optional notes, optional image.
- Points: Easy 1, Medium 2, Hard 3.
- Status is **Optimal** (earns points) or **Solved** (recorded, 0 points).
- A question number earns points only once per user per task.
- Time-based: time spent. Several entries in a day add up.
- Number-based: numeric amount. Several entries in a day add up.
- No entries are allowed for dates before the user's join date.

## 5. Days, weeks, months
- A day runs from 5:30 a.m. to 5:30 a.m. (Asia/Kolkata).
- A week runs Monday to Sunday. A month is the calendar month. Both change at 5:30 a.m.

## 6. Editing
- Entries for today can be added, edited, or deleted immediately with no approval.
- Adding, editing, or deleting an entry for a past day (on or after the join date and before today) requires a **commit message** and **unanimous approval** from all other active members of that task (1 deny rejects it). Admin can force-approve or force-deny any pending commit.
- Once approved, day results, leaves, compensations, and streaks are re-evaluated from that date forward up to yesterday following the normal rules, and any affected completed weekly/monthly leaderboard results recalculate.
- To turn an old Solved question into Optimal, log it again today. Points count today.

## 7. Daily streak
- One streak per user per task.
- Meeting the daily minimum adds 1.
- A missed day uses a leave automatically, if one is left.
- A leave day keeps the streak but does not add to it.
- No leave is used when the streak is already 0.
- Allowance is "N leaves per P weeks", with periods starting on Monday. Unused leaves do not carry over.

## 8. Compensation
- Offered when a day is missed, no leave is left and the streak was above 0.
- The streak shows 0. The user has until the next 5:30 a.m. to press **Compensate**.
- Required that day: 2x the remaining uncompleted work from the missed day (`2 × (dailyMinimum - missedDayDone)`), plus 1x for today (`dailyMinimum`). For example, if the daily minimum is 60 min and 20 min was done yesterday, 40 min remained, so `2 × 40 + 60 = 140 min` is required today.
- Success restores the streak and counts both days: 31 becomes 33.
- Failure, or two missed days in a row without leave, ends the streak.
- No limit on how often it is used.
- The extra work counts in full on leaderboards, on the day it is done.

## 9. Weekly streak
- Counted in weeks.
- If the task has a weekly target and requires daily targets (or has only a daily target), a week succeeds when every day from the join date (or Monday) through Sunday is completed, on leave, or compensated, **and** the weekly target (if any) is met.
- If the task has only a weekly target (or the creator chose weekly-target-only mode), a week succeeds when the weekly target is met by Sunday 5:30 a.m.
- A failed week resets it to 0.
- If Sunday is missed (when daily targets are required), the week is decided after the Monday compensation window closes.

## 10. Leaderboards
- One per task, for its members only. No overall score.
- Weekly and monthly only. No daily winner.
- Ranked by points (DSA), time (time-based), or count (number-based). Ties are shared. Each member's current daily streak and today's activity for that task are displayed (for visibility only, not used in ranking).
- Results lock when the period ends, and recalculate if a past entry in that period is edited or deleted (or overridden by the admin). Each user's number of wins is shown.
- No winner if the task has one member or everyone scored 0.

## 11. My Activity
- View history per task from day one, with date filters.
- Download as a standalone HTML report (.html), one table section per task.
- DSA columns: date, question number, difficulty, status, notes, image, points, day status.
- Time columns: date, time spent, daily minimum, day status.
- Number columns: date, count, daily minimum, day status.
- Day status: completed, leave, compensated, missed or in progress.
- Users download only their own data. The admin can download anyone's.
- History stays available after leaving a task.

## Out of scope for version 1
Multiple groups, overall scores, proof uploads, LeetCode integration, notifications, mobile app.
