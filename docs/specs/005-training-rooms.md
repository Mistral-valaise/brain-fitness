# Spec 005 · Live training rooms

Implements [P3](../PRD.md#p3--shared-training). Scope is one Node process with a same-origin JSON endpoint. A browser without the injected bf-rooms meta tag has solo controls only. Use npm run rooms for local testing.

## Flow

```mermaid
stateDiagram-v2
  [*] --> Lobby: create
  Lobby --> Lobby: join until eight
  Lobby --> Countdown: host starts with at least two
  Countdown --> Playing: server time reaches start
  Playing --> Playing: advance individually
  Playing --> Watching: fail or clear last stage
  Watching --> Results: everyone remaining finished
  Results --> Lobby: host requests rematch
  Lobby --> [*]: empty or expired
  Playing --> [*]: empty or expired
  Results --> [*]: empty or expired
```

A room expires one hour after creation in any state. Only the lobby accepts new players. The initial host is the first player. If they leave, the earliest remaining member becomes host. Explicit leave removes the player's standing. Missing heartbeats for 90 seconds do the same, even for a finished player. A round already started can finish with one survivor. Reloading loses the player token. A closed or expired room requires a fresh invitation.

## Transport

POST /room with application/json, at most 1024 bytes. No cookies. The invitation is a 24-character random base64url code in the URL fragment. Never put the player token in the URL. The client polls roughly every 850 ms while joined, suppresses overlapping polls and discards results superseded by actions or exit. A failed response can be reconciled by polling. There is no guaranteed delivery across a reload.

| Action | Required input beyond action | Effect |
| --- | --- | --- |
| create | game 0–6, name, avatar 0–5 | Allocate room, return host snapshot |
| join | code, name, avatar | Allocate separate participant token |
| poll | code, token | Refresh presence and return latest snapshot |
| start | code, token | Host generates shared tasks and sets start to server now + 3000 ms |
| answer | code, token, run, step, choice | Acknowledge preview or grade integer array and advance exactly once |
| again | code, token | Host resets completed standings after all remaining players finish |
| leave | code, token | Remove participant and return left=true |

A snapshot has code, caller token, host flag, game, run, step, elapsed milliseconds, started flag, task and sorted players. The task is null while waiting, during countdown and after individual completion. Negative elapsed values drive the countdown. Other players expose only name, avatar, highest passed level, correct, total and final ms (null while playing). The answer key stays on the server. Memory previews deliberately show marks. Stimuli such as visible colors are inspectable. This protocol cannot prevent assistance or automation.

Domain errors are JSON with an error key. Handle name by correcting the nickname, full by checking capacity or an ongoing game, gone by creating or joining a fresh room. Invalid actions and stale answers do not change scores. Invalid transport gets HTTP 400 or 413. A transient failure leaves the current view intact. Resynchronize on the next poll.

## Grading

Each stage has five scored responses. At least four hits passes it. Three passes end the challenge. A failure ends the run after that stage's fifth answer. Memory previews and opening letters never enter the denominator. The cumulative accuracy includes the final failed stage. The server compares unrounded ratios and millisecond times, with exact ties retaining join order. While playing the table is provisional. Final time includes thinking, reading Help, warm-ups, polling delay and network transit, starting after the countdown.

| Game | Stages 1 / 2 / 3 | Graded input |
| --- | --- | --- |
| 0 Pattern recall | 4 / 7 / 10 dots | All positions in any order, submit after selection |
| 1 Odd one out | 4×4 / 7×7 / 8×8 | Index of the one matching target direction |
| 2 Mental math | Generator levels 2 / 5 / 8 | Selected result |
| 3 Sequences | Generator levels 2 / 5 / 8 | Next term |
| 4 Missing number | Generator levels 2 / 5 / 8 | Missing operand |
| 5 N-back | 1 / 2 / 3 opening letters per stage | 0 different, 1 same relative to N back |
| 6 Color focus | 4 / 5 / 6 colors | Ink index, independent of UI locale |

## Acceptance and regression

- R1. A lone host, non-host start, duplicate name, ninth member, late join and guessed token cannot proceed. Host departure reassigns control. Simulate time passing without sleeping.
- R2. Before start no stimulus is exposed. With independent tokens every discipline yields the same tasks at equal steps. Grade all 15 correctly. Replay an answer and a previous run. Neither changes the score.
- R3. A participant at stage 1 with 4/10 outranks stage 0 with 3/5. Among two stage 1 players, 7/10 beats 4/10 even if slower. Equal hits across all stages use elapsed time.
- R4. In two browser contexts open an invitation from the first browser, use different languages, solve the same five sums and verify promotion and standings without horizontal overflow.
- R5. Verify the gateway rejects cross-site and oversized submissions. Room operations must not emit OTLP payloads. Validate one Recreate web deployment and both public TLS routes.

See [the ledger](TASKS.md) for evidence and unverified operational cases.
