# Implementation patterns

## A new solo exercise

Start with the stimulus, what counts as an answer, the exact score denominator and the progression rule. Keep generation and scoring independent of DOM rendering. The question generator in src/game.ts returns cells and answers. In solo mode those answers stay in memory locally. New multiple-choice games need distinct choices and exactly one correct choice. For recall tasks specify whether order matters. For variable difficulty test both endpoints and transitions.

## Interface conventions

Use the locale order de, en, fr, es. Test expansion in French and German and immediate language switching during a round. Use inline SVG from trusted source for icons, a localized accessible name on the button and actual buttons for keyboard input. Keep reduced motion and muted operation usable. A hint should show a concrete example and clarify what to press without solving the active question.

Keep state outside markup. A render must not advance a turn, reset a clock or emit a second completion. Treat visibility changes, Home, Back, cancel and completion as separate lifecycle cases. Preserve intentional local progress and handle unavailable storage.

## Assets and telemetry

ES module imports must resolve on the static Python server, OpenShift NGINX and Node. When adding a browser module, update deploy/run.sh (copy and ConfigMap), deploy/observed.sh and the explicit file list in deploy/obs/server.mjs. Test the rendered ConfigMap. Keep server-only sources outside the public file list.

Use bounded event types and route names. Each new metric needs a denominator, failure interpretation and an owner in the task ledger. Keep IDs out of metric labels. Run tests/telemetry.py against a local receiver. New SLOs need known totals, counter resets and no-traffic cases. Do not mix local practice scores with service health.
