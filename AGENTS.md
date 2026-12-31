# Working on Brain Fitness

Read [the product requirements](docs/PRD.md), [task ledger](docs/specs/TASKS.md), [architecture](docs/ARCHITECTURE.md) and [security model](SECURITY.md) before choosing a task. [Patterns](docs/PATTERNS.md) explains how to extend the code. Keep one task ID in the PR and describe the user-observable behavior.

For routine reviews, follow the owner-approved [maintenance policy](MAINTENANCE.md).

## Development loop

1. Confirm the branch, base SHA and clean paths. Keep unrelated user changes. Pick an open task and record the acceptance evidence needed. For new work add a spec and edge cases before implementation.
2. Use Node 24 and npm ci. npm test compiles TypeScript to dist and runs Node tests. Edit source, never dist, staged assets, downloaded charts or a generated lock by hand.
3. For cross-screen changes test narrow and wide layouts, both themes, all four locales and keyboard navigation. Restore focus, release timers and stop any media on exit. Never use player-controlled markup.
4. For backend changes test valid requests, malformed requests, repeat actions, disconnects, and what reaches logs and traces. For deployment changes run both Helm versions covered by CI. Use deploy/OBSERVABILITY.md for storage, limits and rollback.
5. Update README, relevant specs and task status with test names and limitations. Capture authentic screenshots with disposable data. Keep credentials, actual invitations and personal data out of examples. Open a reviewable PR. Document release or migration impacts.

## Handoff

Include the task ID, commit, completed checks, outstanding manual checks, assumptions and rollback in the handoff. Coordinate changes to shared entry points and the deployment asset lists. Run tests after integration. CI success alone does not establish that an OpenShift deployment or physical device test succeeded.
