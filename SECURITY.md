# Security and privacy

## Reporting

Send a minimal reproduction privately to the maintainers through GitHub private vulnerability reporting if available. Otherwise request a private contact without publishing sensitive details. Include the commit and affected deployment mode. Redact route credentials, tokens, real invitations, personal data and cluster identifiers. Use local disposable rooms for testing. There is no formal support window or public security SLA.

## Data handling

| Data | Location and visibility | Lifetime |
| --- | --- | --- |
| Solo history, preferences, puzzle state and best results | Browser local storage for that origin | Until site data is cleared or storage is unavailable |
| Invitation | URL fragment, share target, in-memory server map, room API requests | Valid until the room closes or expires. Copies can remain in history or messages |
| Participant token | Joining tab memory and server memory, same-origin POST body | Lost on reload or removal. Never share it |
| Nickname, avatar, score and time | Server memory and other participants' standings | Until leave, expiry or restart. Screenshots by participants are possible |
| Answer choices | Processed by Node to compute stage scores | No saved answer history. Temporary shared question lists include expected answers |
| Technical signals | Observed profile only. See [the guide](deploy/OBSERVABILITY.md) | Depends on backend retention and storage settings |

## Trust boundaries

- Anyone with the room link can join an open lobby. Use an alias and share only with intended participants. A nickname provides no identity proof. A participant can forward the link. No chat, account, global directory or moderation is provided.
- The room code and player token are independent random values, 18 bytes each. Check the caller token, host rights, run and current step on the server. Never accept a client score or elapsed time. Players can still collaborate, inspect displayed stimuli or use automation.
- Treat all names as untrusted. Limit to 1–20 Unicode letters, marks, numbers, spaces, underscores or hyphens, trim and reject blank or duplicate names ignoring case. Use textContent for display. Case folding does not eliminate visually similar names.
- POST JSON only. Check Fetch Metadata when supplied, allow no cross-origin reads and cap input at 1024 bytes including chunked bodies. Use no-store. Requests with no browser headers are possible. The process-wide budget of 400 requests per second, 100-room cap and 8-player cap are safeguards, not a capacity guarantee. One noisy client could disrupt others. Add ingress rate limiting and per-client fairness before a public launch.
- Never record request bodies, authorization material, invitations or raw URLs. The room handler bypasses application telemetry. The optional anonymous solo completion control is separate from sharing scores in a room. Audit independent reverse proxy and platform logging before inviting external users.
- Serve through HTTPS. OpenShift edge TLS terminates at the router. Validate ingress and namespace isolation, restrict Grafana, rotate the admin secret through an approved process and verify authorization after upgrades. Only public assets are served by Node. Keep Helm renders, kubeconfigs and secrets out of the repository.

## Verification and incident response

Run npm test, tests/telemetry.py, tests/rooms.py and tests/manifests.py as described in the README and CI. If an invitation leaks, leave the affected room and create a fresh one. An old link can still work until that room empties or expires. For widespread abuse restrict the public route first. A restart invalidates all active rooms. Preserve only sanitized diagnostic information. Check for external request logging and rotate any exposed administrative credentials. Follow the [rollback instructions](deploy/OBSERVABILITY.md) and retest privacy controls.
