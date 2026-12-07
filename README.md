# example_plugins

An example custom plugin repo for Axonwall.

This repo is a **working example** of a third-party (custom) plugin
repo — the kind of repo a person adds to Axonwall alongside the
official `axonwall/plugins` repo. It contains one real demo plugin,
[`example-hello`](plugins/example-hello/), and the same tooling the
official repo uses (catalog schema, validator, CI), so you can copy
this repo, rename it, replace the demo plugin with your own, and have
a valid custom plugin repo.

It is **not** a source of production plugins. `example-hello` is a
demo: it writes a greeting file and does nothing else. Do not install
it expecting a feature — install it to see how a custom plugin is
structured, or copy it to start your own.

## How to use it

1. **Copy this repo** (fork it, or clone it and push it to your own
   remote). Rename it to something that names your plugins.
2. **Replace the demo plugin**: copy `plugins/example-hello/` to
   `plugins/<your-id>/`, rename the id in `plugin.json` (and in
   `compile/index.ts` and the tests), and replace the greeting logic
   with your own compiler. Delete `example-hello` when you have a real
   plugin, or keep it as a smoke test.
3. **Validate**: run `node scripts/validate-catalog.mjs` from the repo
   root. It validates every `plugin.json` and regenerates
   `catalog.json` (do not edit `catalog.json` by hand). CI runs
   `node scripts/validate-catalog.mjs --check` plus the validator
   tests.
4. **Read the authoring guide**: [docs/adding-a-custom-plugin-repo.md](docs/adding-a-custom-plugin-repo.md)
   covers the layout, the manifest fields, signing and trust, update
   tracking, validation, and the offline story — including what is
   not built yet.

## Layout

```
example_plugins/
  README.md                  # this file
  LICENSE                    # MIT (this repo's license; the official plugins repo is GPL-2.0-or-later)
  catalog.json               # generated index (do not edit by hand)
  catalog.schema.json        # JSON Schema for a plugin manifest (copied from axonwall/plugins)
  plugins/
    example-hello/           # the demo plugin
      plugin.json            # the manifest (the canonical definition)
      README.md              # user-facing doc
      config.schema.json     # the plugin's DesiredState section schema
      compile/               # TS DesiredState→config compiler + tests
      tests/                 # cross-cutting tests that move with the plugin
      CHANGELOG.md           # per-plugin changelog
  scripts/
    validate-catalog.mjs     # validate every plugin.json + regenerate catalog.json
    validate-catalog.test.mjs# validator tests (node:test, no dependencies)
  docs/
    adding-a-custom-plugin-repo.md  # the authoring guide
  .github/workflows/
    ci.yml                   # validate catalog, run validator + plugin tests
```

## What a plugin is

A plugin is declarative data plus code. There is no runtime plugin
loader or ABI: plugin definitions are compiled into the daemon binary
and the Next.js UI bundle at build time, and "installation" at runtime
means installing distro packages, downloading sha256-verified bundled
binaries, enabling systemd units, and writing the config files the
plugin's compiler produces. The full interface a plugin must satisfy
is in the official repo's
[docs/plugin-contract.md](https://github.com/axonwall/plugins/blob/main/docs/plugin-contract.md);
the authoring guide in this repo covers how to write one in a custom
repo.

The contract was extracted in Batch 0 (monorepo PR
[axonwall/axonwall #263](https://github.com/axonwall/axonwall/pull/263),
merged 2026-12-07): a source-agnostic nft hook registry replaces the
static plugin-compiler imports, a Go manifest reader builds
`PluginDefinition` values from `plugin.json`, and a CI drift gate
asserts the TypeScript manifest and the Go definition agree.

## How a custom repo reaches an appliance

Build-time, via a git submodule — the same pattern as the official
repo. The monorepo pins a custom repo as a submodule and compiles its
plugins in; a custom plugin reaches a box through a new appliance
build. There is no on-box repo addition today, and no runtime plugin
loading. The authoring guide explains the two update tiers and the
trust model in full, and says plainly what is not built yet.

## Multi-source: provenance

Every plugin carries a `source` provenance block (repo, URL, pinned
ref, official flag, reserved verification fields). This repo's plugin
says `official: false` and names `axonwall/example_plugins` — that is
what makes it a custom plugin rather than an official one. Ids are a
single global namespace: official wins by default, and a custom repo
may replace an official plugin only via an explicit `overrides[]`
entry plus operator confirmation. Core ids (`core-*`) can never be
provided by a custom repo. The tooling in this repo is source-agnostic
(no hardcoded repo URLs), so it works unchanged in any repo.

## License

MIT. The official plugins repo (`axonwall/plugins`) is
GPL-2.0-or-later; this example repo is deliberately MIT so you can
copy it into a repo under any license. Your plugins' own licenses are
yours to choose — note them in each plugin's README.
