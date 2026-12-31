# Maintenance policy

Brain Fitness is in maintenance mode. KubeDojo is the flagship; Kritzel and Brain Fitness receive reliability/security work rather than new features. This file records the owner's approved operating limits for maintainers and agents; it does not grant GitHub permissions or install another automation. Follow [AGENTS.md](AGENTS.md) for the development loop.

## Autonomy and review boundary

Only merge a Dependabot or Renovate PR without additional owner approval if **all** of the following hold:

- The complete diff is limited to a clear dependency patch or same-release image digest update. Verify old/new versions, transitive changes, upstream release notes, and pinned image provenance. A group must be entirely eligible. A group name, bot identity, or green CI alone is not sufficient.
- The PR head and current main base are verified immediately before merging. All actual required CI checks, including applicable security scans, are successful on the exact candidate. A missing, skipped, pending, stale or failing required check is not success.
- No unexpected code, behavior/default changes, breaking changes, new dependencies, tag/OS/runtime/toolchain upgrades, or uncertain risk. A digest change is not automatically safe.

For an already-reviewed, otherwise eligible patch PR whose base is stale, request `@dependabot rebase` once per stale head and wait. Re-evaluate the entire diff and checks on the new head. Stop if a rebase is ineffective or a check fails; do not retry until green, weaken tests, skip checks, or bypass protections.

All other PRs require the owner's approval before merge: minor/major version updates (including tooling), feature or architecture changes, security-boundary changes, grouped updates containing ineligible changes, and uncertain dependency updates. For failures or risks, diagnose the exact check and propose the next step. Do not autonomously fix a failed pipeline or close an issue. No direct main pushes, destructive branch/history operations, repository settings changes, secret handling, tags, release publication, or production deployment without separate authorization.

## Weekly review

The owner's existing Monday 12:00 Europe/Berlin routine covers all three repos. Do not create a duplicate workflow or schedule. On each review:

1. Check main, open PRs, required checks, diffs, upstream release notes, and visible security alerts/scan results; record anything that cannot be inspected.
2. Apply only the narrow patch/digest rule above. Request a reviewed stale patch rebase as allowed. Leave everything else for a decision.
3. Review new issues, documentation/actual release drift, and stale branches; report rather than silently deleting or closing.
4. Across all three repos combined, prepare at most one **new** small planned maintenance PR per week, prioritizing the most valuable reliability/security issue. The owner can approve exceptions explicitly. Keep changes separate and reviewable; no merges outside the patch rule.
5. Give a concise report:
   - **Merged:** PR, version/digest delta, exact checked head and status.
   - **Waiting:** PR/issue, age/reason, pending CI/upstream.
   - **Escalated:** concrete decision, recommendation, risk/check evidence.
   - **Observations:** security signals, docs/version drift, stale branches, limits of inspection.

Never infer that a successful build equals successful release or live rollout. Protect the owner's time and existing learning/family priorities.
