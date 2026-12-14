# Changelog

All notable changes to Brain Fitness are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-14

### Added

- Standalone multi-arch (`linux/amd64`, `linux/arm64`) Brain Fitness server with 12 cognitive games, daily training, breathing guide, and synchronized live multiplayer rooms.
- Internal-only drain control (`GET /internal/drain`, `POST /internal/drain/lock`, `POST /internal/drain/unlock`) and optional Argo CD `PreSync` drain-gate hook for zero-interruption single-replica rollouts.
- Calculated semantic versioning, signed OCI images (SBOM, provenance, keyless Cosign), and OCI Helm chart publication.

### Security

- Strict CSP, per-client sliding-window rate limiting, salted `scrypt` room passwords, non-root read-only containers, OpenShift restricted SCC compatibility, and private internal metrics/drain isolation.

[1.0.0]: https://github.com/Mistral-valaise/brain-fitness/releases/tag/v1.0.0
