# Brain Fitness product requirements · v0.5

The purpose is short, repeatable practice, either independently or with people you invite. A family can use a phone each, pick different languages and play the same round. A solo player can take as long as needed and keep records on their device. Scores reflect performance in these games. There are no clinical claims, diagnostic results or prescriptions.

## Users and outcomes

| User | Job | Observable success |
| --- | --- | --- |
| First-time player | Understand a task without leaving it | Open Help, read an example, return to the same stimulus |
| Regular player | Improve accuracy and check pace | Finish a set, see elapsed time, repeat or change level |
| Host | Organize a short activity without accounts | Choose a discipline, send one URL, start with 2–8 players |
| Guest | Join on a different device | Open the link, choose a nickname and icon, play in a preferred language |
| Person taking a break | Follow breathing without watching every second | Hear distinct phase envelopes, mute, pause or leave immediately |
| Sandbox operator | Run a disposable demo and inspect service health | Reproduce the build and distinguish availability, startup and game data |

## Product contracts

### P1 · Home and help

The brand is a keyboard-operable Home control on every screen. Leaving abandons an unfinished drill and removes the current room participant. Persisted boards and completed sets survive. Show contextual Help on each of ten solo activities, room setup and active stages. Keep the current selection on dismissal. The elapsed clock continues while reading. Language changes keep the current task. German, English, French and Spanish ship together. Names and mathematics stay as entered or generated. Preserve light and dark themes, readable mobile tap areas, icon labels and reduced motion.

### P2 · Independent practice

A daily session consists of five pattern recall, five arrow search and five arithmetic questions. Standalone practice adds sequences and missing numbers. Each has ten selectable levels. A finished set advances on 4–5 correct, stays on 3 and drops on 0–2 within the range. Only a complete daily workout counts towards the daily streak. Count local calendar days, including daylight saving changes.

N-back has N opening stimuli and ten graded comparisons. Color focus has ten ink-color choices. Both have three difficulties and save best accuracy as hits out of ten for each level. The clock counts up without a deadline. Sudoku and Orbit Merge resume the board separately per level. Their elapsed time measures this visit to a board, resets on reopening and stops when the game ends. There is no global solo leaderboard.

### P3 · Shared training

One host picks one of the seven scored disciplines. Share through the system share sheet or copy the link. Entry needs only an unused nickname and an avatar. The server defines the start, task order, grade and final time. Everyone can progress at their own pace through three stages. A failed stage ends that player's run. Players who finish early can see live standings. The host can return everyone to the lobby for another round of the same discipline. Changing discipline requires a new room.

Sort first by highest passed stage, then accuracy over all graded answers, then shortest elapsed time. No bonus for early taps, no answer countdown and no transfer to private daily scores. Network delay affects time. Treat this as friendly play. The [room specification](specs/005-training-rooms.md) defines exact rules, disconnection and privacy.

### P4 · Guided breathing

Offer 4-7-8, box and custom durations. Allow 1–30 seconds for inhale/exhale, 0–30 for holds, 1–20 cycles. Show phase, remaining seconds and cycle count even when silent. Use soft air that rises on inhale and falls on exhale, with a quiet sustained pitch during holds. No recording, microphone or downloaded soundtrack. Sound starts off for a new profile.

Request a screen wake lock during active breathing. If denied or unavailable, preserve the visual timer and controls. A darker in-app palette is optional and temporary. Pause on hidden tabs. Pause, end, completion and Home must release audio and the wake lock. Breathing remains untimed by the score system and has no winners.

### P5 · Privacy and deployment

The static site supports solo use without network reporting. The Node service adds temporary live rooms. The observed profile adds technical signals and separately consented solo completion events. Solo gameplay must work if storage or telemetry fails. Clearly disclose room sharing before joining. Avoid accounts, chat, tracking IDs, persisted room profiles and public rankings.

Maintain the existing 28-day web success and startup objectives in the [runbook](../deploy/OBSERVABILITY.md). Room traffic has a different failure model and needs independent measurement before setting its own objective.

## Release criteria

Automate deterministic scoring, progression, privacy and two isolated browser sessions. Validate the static and observed builds, four languages and both Helm paths. Record outstanding hardware, usability, load and live cluster checks separately. A change ships with implementation evidence and rollback notes in the [task ledger](specs/TASKS.md). Future proposals stay open until approved and verified.
