# OPS-04 · First standalone release

A player opens the root URL, plays solo or creates a room and invites a second device on the same origin. Joining, live updates and rematch must work through a single proxy. Losing telemetry must not block play. Never send room payloads to OTLP. Restarting loses rooms and must not expose stale invitations. Only the gateway reaches HTTP, only the collector reaches metrics. Fail closed on missing digest in staging. Keep the existing OpenShift deployment independent.
