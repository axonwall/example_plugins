# Example Hello

A demo plugin. It writes a greeting file from its config — and does
nothing else. That is the whole point: it shows the smallest real plugin
(a manifest, a config schema, a compiler hook, tests) without installing
anything, enabling any service, or changing any firewall rule.

**Do not treat this as a production plugin.** It exists so you can copy
it, rename it, and replace the greeting with your own plugin's behavior.
See [docs/adding-a-custom-plugin-repo.md](../../docs/adding-a-custom-plugin-repo.md)
for the full authoring guide.

## What it does

When enabled, the compiler writes one file:

```
/etc/axonwall/example-hello/greeting.txt
```

containing the greeting from the plugin's config. When disabled (the
default), it writes nothing.

## What it does not do

- Installs no distro packages (`packages` is empty in `plugin.json`).
- Enables no systemd units (`systemdUnits` is empty).
- Ships no bundled binaries (`binaries` is empty).
- Emits no nft rules. The manifest declares an `nftHooks` entry
  (table `inet filter`, chain `example-hello`) to show where rules
  would go, but `compileNftRules` returns an empty contribution.
  A real plugin returns its `sets` and `rules` there.

## Install

This plugin comes from a custom repo (`axonwall/example_plugins`),
not the official one — its manifest's `source` block says
`official: false`. How a custom repo reaches an appliance is covered
in the authoring guide; in short, a custom plugin reaches a box
through a build (the monorepo pins the repo as a submodule and
compiles the plugin in), not by being added to a running box.

## Configuration

The plugin's DesiredState section is `exampleHello` (the section
schema lives in the monorepo's `DesiredStateSchema` until config
schemas are federated — see `config.schema.json` for the copy).

| Option | Default | Purpose |
| ------ | ------- | ------- |
| `enabled` | `false` | Enable the plugin (writes the greeting file; disabled writes nothing). |
| `message` | `"Hello from example-hello!"` | The greeting written to the file. Plain text; control characters are stripped and the message is capped at 200 characters. |

## Layout

```
plugins/example-hello/
  plugin.json            # the manifest (the canonical definition)
  README.md              # this file
  config.schema.json     # the DesiredState section schema (JSON Schema copy)
  compile/
    index.ts             # the compiler hook (NftPluginHook shape, PR #263)
    example-hello.test.ts# hook tests (vitest)
  tests/
    manifest.test.ts     # manifest shape tests (vitest)
  CHANGELOG.md           # per-plugin changelog
```

## Copying it

To start your own plugin from this one: copy the whole
`plugins/example-hello/` directory to `plugins/<your-id>/`, rename
the id in `plugin.json` (and in `compile/index.ts`'s `pluginId` and
`source`, and in the tests), replace the greeting logic with your
own compiler, update `config.schema.json`, and run
`node scripts/validate-catalog.mjs` from the repo root to regenerate
`catalog.json`. The validator fails on duplicate ids, unknown
dependencies, `core-*` ids, and `SHA256_TODO_*` markers — fix what it
reports before opening a PR.
