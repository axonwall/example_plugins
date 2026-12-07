# Changelog — example-hello

## 0.1.0 — 2026-12-07

Initial demo release.

- Writes `/etc/axonwall/example-hello/greeting.txt` from the
  `exampleHello.message` config value when enabled.
- Config-only: no packages, no services, no bundled binaries, no nft
  rules. The `nftHooks` entry is declarative only.
- Manifest carries `source` provenance (`axonwall/example_plugins`,
  `official: false`).
