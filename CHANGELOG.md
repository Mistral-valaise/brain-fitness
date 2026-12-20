# Changelog

All notable changes to Brain Fitness are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.2.0] - 2026-12-20

### Added

- **drain**: add localized maintenance UX, lock-margin PreSync gate, and rollout proof (AC-BF-01..10) ([#22](https://github.com/Mistral-valaise/brain-fitness/pull/22))

### Changed

- **spec**: keep training groups playing during planned releases ([#19](https://github.com/Mistral-valaise/brain-fitness/pull/19)) ([#20](https://github.com/Mistral-valaise/brain-fitness/pull/20))
- **deps-dev**: bump typescript from 5.9.3 to 7.0.2 ([#15](https://github.com/Mistral-valaise/brain-fitness/pull/15))

### Operations

- **release**: deduplicate CI and synchronize published versions (AC-BF-09) ([#21](https://github.com/Mistral-valaise/brain-fitness/pull/21))
- **deps**: bump azure/setup-helm from 4.3.1 to 5.1.0 in the actions group ([#16](https://github.com/Mistral-valaise/brain-fitness/pull/16))
- **release**: auto-publish releases on main, eliminate tag race, and harden arm64 apk upgrade ([#18](https://github.com/Mistral-valaise/brain-fitness/pull/18))

## [1.1.0] - 2026-12-18

### Added

- **telemetry**: trace /room and /room/stream SSE with W3C traceparent and rich PII-free attributes ([#13](https://github.com/Mistral-valaise/brain-fitness/pull/13))
- **marketing**: add live-UI cinema promo video with CC-BY music & README banner ([#10](https://github.com/Mistral-valaise/brain-fitness/pull/10))

### Fixed

- **container**: apply Alpine security upgrades in runtime image and enable Dependabot ([#14](https://github.com/Mistral-valaise/brain-fitness/pull/14))

### Changed

- **readme**: add live demo link (brainfitness.mistraln.de) ([#12](https://github.com/Mistral-valaise/brain-fitness/pull/12))

## [1.0.0] - 2026-12-14

### Added

- Standalone multi-arch (`linux/amd64`, `linux/arm64`) Brain Fitness server with 12 cognitive games, daily training, breathing guide, and synchronized live multiplayer rooms.
- Internal-only drain control (`GET /internal/drain`, `POST /internal/drain/lock`, `POST /internal/drain/unlock`) and optional Argo CD `PreSync` drain-gate hook for zero-interruption single-replica rollouts.
- Calculated semantic versioning, signed OCI images (SBOM, provenance, keyless Cosign), and OCI Helm chart publication.

### Security

- Strict CSP, per-client sliding-window rate limiting, salted `scrypt` room passwords, non-root read-only containers, OpenShift restricted SCC compatibility, and private internal metrics/drain isolation.

[1.2.0]: https://github.com/Mistral-valaise/brain-fitness/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Mistral-valaise/brain-fitness/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Mistral-valaise/brain-fitness/releases/tag/v1.0.0
