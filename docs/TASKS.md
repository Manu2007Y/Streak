# Tasks

Do one phase at a time. Commit after each one passes.

Every phase with screens is done only if they also work at 360, 768 and 1280px without sideways page scrolling.

## Phase 0: Setup
- [ ] Project folders, database connection, test runner, `.gitignore`

**Done when:** frontend and backend start locally, one sample test passes, no secrets are in Git.

## Phase 0.5: Design system
- [ ] Theme tokens, core components, Home and Leaderboard mockups with sample data

**Done when:** both screens look finished on phone and laptop in both themes, animations work, and you have approved the look. Later phases reuse these components.

## Phase 1: Accounts
- [ ] Login, logout, admin login, admin creates users and resets passwords

**Done when:** duplicate usernames are refused, passwords are hashed, a normal user cannot reach admin actions.

## Phase 2: Tasks
- [ ] Create, list, join, leave

**Done when:** a second user joins and sees identical rules, and cannot change them.

## Phase 3: Entries
- [ ] Add, edit, delete DSA and time entries

**Done when:** Easy, Medium, Hard Optimal give 1, 2, 3. Solved gives 0. A repeat question gives 0. 5:29 a.m. belongs to the previous day and 5:30 a.m. to the new one.

## Phase 4: Daily streak and leave
- [ ] Close days, apply leave, show streaks

**Done when:** tests cover completed, leave, missed and leave refill. Late entries do not repair a streak. Closing twice changes nothing.

## Phase 5: Compensation
- [ ] Offer, progress, success, failure

**Done when:** a 31 streak becomes 33 with 3x work, stays 0 with less, two missed days end it, and it is not offered while leave remains.

## Phase 6: Weekly streak
- [ ] Weekly targets and weekly count

**Done when:** tests cover a missing Hard question, a Solved Hard (does not count), a mid-week join and a missed Sunday compensated on Monday.

## Phase 7: Leaderboards
- [ ] Weekly and monthly ranking, locking, win counts

**Done when:** ties share a win, a one-member task has no winner, a locked result survives a later edit, month change resets the board.

## Phase 8: My Activity and Excel
- [ ] History table, filters, download

**Done when:** the .xlsx opens, has one sheet per task, matches the screen, and a user cannot download another's data.

## Phase 9: Admin tools
- [ ] Edit users, tasks, entries and results

**Done when:** every admin change is recorded in the audit log.

## Phase 10: Polish and deploy
- [ ] Phone layout, empty and error states, deploy, database backup

**Done when:** two friends can use it from their phones, the reset happens at the right time on the live server, and a backup has been restored once as a test.
