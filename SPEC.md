# Custom plugin repo specification (SPEC)

**Status:** normative for the repo format described here; the appliance-side
facility that consumes it is **designed but not built** (see §12). Do not
read this spec as a claim that registration works today — it does not.

**Scope:** this spec defines what a git repository must contain to be a
valid Axonwall custom plugin repo, and the rules the appliance applies
to it. It is grounded in the Batch 0 contract (monorepo PR
[#263](https://github.com/axonwall/axonwall/pull/263), merged
2026-12-07), the official plugins repo
([`axonwall/plugins`](https://github.com/axonwall/plugins), main
`909a58193b64`), the custom plugin repos design
(`~/scratch/plugins-custom-repos-design.md`), and the worked reference
implementation in this repo (`axonwall/example_plugins`, PR #1).

**Audience:** a person authoring a custom plugin repo. The companion
authoring guide, [`docs/adding-a-custom-plugin-repo.md`](docs/adding-a-custom-plugin-repo.md),
is the tutorial; this document is the contract. Where the two disagree,
this spec wins — report the disagreement as a bug.

## 1. Purpose and scope

A **custom plugin repo** is a git repo holding one or more Axonwall
plugins that is not the official `axonwall/plugins` repo. Its plugins
carry a `source` provenance block naming the repo with
`official: false`, and the appliance treats them as third-party.

A plugin is declarative data plus code. There is no runtime plugin
loader or ABI: plugin definitions are compiled into the daemon binary
and the Next.js UI bundle at build time, and "installation" at runtime
means installing distro packages, downloading sha256-verified bundled
binaries, enabling systemd units, and writing the config files the
plugin's compiler produces.

### 1.1 What this spec covers

- The repository layout a custom repo must have (§2).
- The plugin manifest (`plugin.json`) — every field, its type, and its
  validation rules (§3).
- The catalog (`catalog.json`) — format, generation, and failure rules (§4).
- The compile contract — the hook registry shape and what `compile/`
  may contain (§5).
- The config schema (`config.schema.json`) (§6).
- Trust and signing (§7), the multi-source model (§8), update tracking
  (§9), and the offline / air-gapped story (§10).
- Conformance — how a repo proves it conforms (§11).
- Status — what is implemented today vs designed but not built (§12).

### 1.2 What this spec does NOT cover

- **Runtime plugin loading.** There is no loader, no ABI, and no
  mechanism for code to arrive at runtime. Runtime consumption can
  only ever deliver manifest-only / install-only plugins (no
  `compile/`, no `daemon/` code, no UI). Full runtime plugins would
  need a loader/ABI plus sandboxing — a separate security-reviewed
  project, not part of this facility.
- **The console UI for repo management** ("Plugin Sources"), the
  DesiredState `pluginRepos[]` section, and the `axonwallctl plugin repo …`
  commands. These are designed (§12) but not built; their shapes are
  described in the design doc, not specified here.
- **The npm model, versioning changes, or the docs-portal trust model.**
  Plugins version independently with semver in `plugin.json#version`;
  the monorepo pins a repo as a whole (submodule gitlink). The docs
  bundle's verification (signature against
  `/etc/axonwall/release-signing.pub`) stays official-only.
- **Core plugins.** `core-firewall`, `core-nas`, `core-k3s`,
  `core-virt`, and `core-vigilante` stay in the monorepo. A custom repo
  may never provide or override a `core-*` id (§3.2, §7).

### 1.3 Conformance language

The key words **MUST**, **MUST NOT**, **REQUIRED**, **SHALL**,
**SHALL NOT**, **SHOULD**, **SHOULD NOT**, **RECOMMENDED**, **MAY**,
and **OPTIONAL** in this document are to be interpreted as described
in RFC 2119. A repo that violates a MUST is not a valid custom plugin
repo, and the validator (§11) rejects it.

## 2. Repository layout

The layout is the contract: the validator, the catalog generator, and
the monorepo's manifest reader all assume it. Mirror the reference
implementation in this repo.

### 2.1 Required files

```
<your-repo>/
  README.md                  # what the repo is, how to use it
  LICENSE                    # your license (this example repo is MIT;
                             # the official repo is GPL-2.0-or-later)
  catalog.json               # generated index — MUST NOT be edited by hand (§4)
  catalog.schema.json        # JSON Schema for a plugin manifest (§3).
                             # MUST be copied from axonwall/plugins;
                             # MUST NOT be hand-written as a divergent schema.
  plugins/
    <plugin-id>/             # e.g. plugins/example-hello/
      plugin.json            # the manifest — the canonical definition (§3)
      README.md              # user-facing doc (install, config, ports,
                             # troubleshooting)
      config.schema.json     # the plugin's DesiredState section schema (§6)
      compile/               # TS DesiredState→config compiler + tests (§5)
      CHANGELOG.md           # per-plugin changelog
  scripts/
    validate-catalog.mjs     # validate every plugin.json + regenerate
                             # catalog.json (§4, §11)
    validate-catalog.test.mjs# validator tests (node:test, no dependencies)
  .github/workflows/
    ci.yml                   # validate catalog, run validator + plugin
                             # tests (§11)
```

### 2.2 Optional files and directories

| Path | When it exists |
| ---- | -------------- |
| `plugins/<id>/daemon/` | ONLY if the plugin has bespoke daemon logic (a dedicated engine manager, or helpers for a per-plugin branch in the monorepo's `ReconfigurePlugin`). Most plugins have no `daemon/` directory at all. |
| `plugins/<id>/ui/` | ONLY if the plugin owns UI beyond the generic plugins page (console pages / API routes). Under build-time consumption these are compiled into the console like any official plugin's pages. Under runtime consumption a plugin has no UI (§5.4). |
| `plugins/<id>/docs/*.md` | Optional per-plugin guides, aggregated at build time into the docs bundle under `docs/plugins/<id>/`, with optional manifest `docs: { slug, index }` metadata. Aggregation takes a list of sources and attributes each guide to its repo, so custom plugin docs do not collide with official ones. |
| `plugins/<id>/tests/` | Cross-cutting tests that move with the plugin (e.g. a manifest test). The reference implementation has `plugins/example-hello/tests/manifest.test.ts`. |
| `docs/` | Repo-level docs. This repo has `docs/adding-a-custom-plugin-repo.md` (the authoring guide) and this spec (`SPEC.md` at the repo root). |

### 2.3 Tooling is source-agnostic

The validator, the plugin template, and the CI MUST work unchanged in
any repo: no hardcoded `axonwall/plugins` URLs, no assumption that the
repo is the official one. A custom repo MUST be able to copy the
tooling and pass validation with zero edits to it. The only
repo-specific values are the plugin manifests themselves and the
`source` blocks they carry.

### 2.4 SHA-256 repositories

New GitHub repositories created on 2026-12-05 defaulted to SHA-256.
This repo (`axonwall/example_plugins`) is SHA-256. Any workflow in a
SHA-256 repo MUST use `actions/checkout@v6`: `actions/checkout@v4`
performs a plain SHA-1 `git init` before fetching and fails on a
SHA-256 repository. Do not downgrade this.

## 3. The plugin manifest (`plugin.json`)

`plugin.json` is the single canonical definition of a plugin. Its field
set is exact. The Go manifest reader
(`apps/axonwalld/engine/plugin_manifest_reader.go`,
`ReadPluginManifest`, merged in monorepo PR #263) rejects any unknown
field (`DisallowUnknownFields`), so a typo'd field fails loudly instead
of being silently dropped. `nftHooks` and `menuEntry` are the only
exceptions: they are TS-side only, so the reader accepts and ignores
them.

The machine-readable form of this section is `catalog.schema.json`
(`$id: https://axonwall.com/schemas/catalog.schema.json`, JSON Schema
draft 2020-12). It is the merged form of the TypeScript
`PluginManifestSchema` (`packages/axonwall_lib/src/schemas/index.ts`
in the monorepo, as of merged PR #263) and the Go `PluginDefinition`
reader. Where this spec and the schema disagree, the schema wins —
report the disagreement as a bug.

### 3.1 Field reference

| Field | Type | Required | Notes |
| ----- | ---- | -------- | ----- |
| `id` | string `^[a-z0-9-]+$` | **yes** | Single global namespace across all repos (§8). MUST NOT start with `core-` (§3.2). |
| `name` | string, non-empty | **yes** | Human-readable name. |
| `version` | string, non-empty | **yes** | Version of the plugin's own integration — independent per-plugin semver (`MAJOR.MINOR.PATCH`). Upstream-app versions stay inside the manifest (e.g. `suricata-ids 7.0.8` tracks Suricata). Update tracking compares this field (§9). |
| `category` | `core_role` \| `extension` | no (default `extension`) | `core_role` is rejected in a custom repo's catalog — core plugins stay in the monorepo. |
| `description` | string | no (default `''`) | Short human-readable description. |
| `author` | string | no (default `Axonwall Community`) | |
| `defaultEnabled` | boolean | no | Whether the plugin is enabled by default on a fresh appliance. |
| `dependencies` | string[] | no (default `[]`) | Plugin ids this plugin depends on (§3.3). |
| `systemdUnits` | string[] | no (default `[]`) | systemd unit names the daemon enables for this plugin. |
| `privileges` | string[] | no (default `[]`) | Declared privileges. Declarative today, NOT enforced by any sandbox (§7.4). |
| `ldapIntegration` | object | no | See §3.5. `serviceAccountCn` is required when present. |
| `packages` | `{ debian, alpine, arch }` string arrays | no | Distro packages installed for this plugin, per OS family. A plugin with no packages is config-only and installs nothing — a valid, common shape (see `example-hello`). |
| `cliBinaries` | string[] | no | CLI binaries the plugin provides. Mapped to Go `RequiredBinaries` by the manifest reader. |
| `binaries` | array (see §3.4) | no | Bundled binaries: downloaded, sha256-verified, extracted into the plugin's own directory, never installed into the system. Names MUST be unique. |
| `binDirs` | string[] | no | Plugin-owned directories (relative to the per-plugin directory, no absolute paths, no `..`, no empty segments, no trailing slash) added to PATH for daemon invocations and interactive shells. |
| `env` | object string→string | no | Extra env vars for the plugin's processes. Keys MUST match `^[A-Za-z_][A-Za-z0-9_]*$`. Values MAY reference `${PLUGIN_DIR}`, expanded to the per-plugin directory. |
| `source` | object | no | Provenance (§3.6). Stamped authoritatively by the root the manifest is read from. |
| `nftHooks` | array of `{ table, chain, priority }` | no | TS-side only, declarative metadata: which nft table/chain/priority this plugin's rules belong to. The nft compiler uses the plugin's hook functions (§5), not this field. The Go reader accepts and ignores it. |
| `menuEntry` | `{ title, path, icon? }` | no | TS-side only (console sidebar/menu entry). `title` and `path` are required when present; `icon` is optional. The Go reader accepts and ignores it. |

Only `id`, `name`, and `version` are required. Every other field is
optional, and the defaults noted above are applied by the TypeScript
schema and the Go reader, not by JSON Schema itself.

### 3.2 The id rules

- `id` MUST match `^[a-z0-9-]+$` (lowercase letters, digits, hyphens
  only). The schema enforces this pattern.
- `id` MUST NOT start with `core-`. Core plugins stay in the monorepo
  and can never be provided by any repo in a catalog. This is enforced
  by `scripts/validate-catalog.mjs`, not by the schema pattern.
- `category` MUST be `extension` for everything in a custom repo. A
  `core_role` entry is rejected by the validator.
- Ids are a single global namespace (§8). Do NOT namespace ids
  (`repo/plugin`): ids are keys everywhere — `DesiredState.plugins[].id`,
  `checkPluginApiGuard('…')`, nft hook tables, systemd units,
  `plugins.json`, the `config` record. Namespacing would require
  touching every id-keyed lookup in both languages and would break
  every existing special-case.

### 3.3 Dependencies

Every `dependencies[]` entry MUST resolve to an id in this catalog or
to a monorepo core id (`core-firewall`, `core-nas`, `core-k3s`,
`core-virt`, `core-vigilante`). Anything else fails validation with
the missing id named. Dependencies MAY cross repos: a custom plugin
MAY depend on an official plugin or on a plugin from another
registered repo. A missing or shadowed dependency fails the plugin's
install with the dependency named — never silently.

### 3.4 Bundled binaries (`binaries[]`)

Three kinds, discriminated by `kind`. Every entry requires a real
64-hex `sha256` pin. A missing pin or a `SHA256_TODO_*` marker fails
validation, at load time and in the validator. The daemon fails closed
on them: it refuses to download or extract. (The JSON Schema allows
`SHA256_TODO_<name>` as a temporary marker, faithful to the TypeScript
schema; `scripts/validate-catalog.mjs` rejects it in a published
catalog, because a catalog entry MUST be installable.)

- **`archive`** — a tarball/zip: `url` (http(s)), `sha256`, `format`
  (`tar` | `tar.gz` | `tgz` | `zip`), `pathInArchive` (clean relative
  path, MUST be omitted with `extract: 'tree'`), `extract` (`binary`
  — one member into `bin/` — or `tree`, the whole archive into the
  plugin dir), `stripComponents` (0–8, only with `extract: 'tree'`),
  `oses` (subset of `debian`/`alpine`/`arch`; omitted means every OS).
  Binary names MUST be plain file names, never `.` or `..`.
- **`binary`** — a raw single-file binary: `url`, `sha256`, `oses`.
  Strict: `format`, `pathInArchive`, and every distro field are
  rejected outright. The binary is placed at
  `<plugindir>/bin/<name>` with mode 0755.
- **`distroPackage`** — a distro package fetched as a file: `sha256`,
  `distro` (`debian`), `package` (Debian package name), `source`
  (Debian source package name, when it differs from the binary package
  — required then, or the daemon builds the wrong pool URL),
  `version` (full version including epoch), `arch` (`amd64`, `all`,
  …), `oses`.

`oses` gates an entry to the listed host OS families; a gated-out
entry is skipped at install and ignored by verification, never an
error.

### 3.5 LDAP integration (`ldapIntegration`)

A plugin that needs LDAP declares it here. `serviceAccountCn` is
required when the block is present. `groups` entries each need `cn`,
`gidNumber` (1000–65535), and `role` (`admin` | `operator` |
`readonly` | `vigil`). `enabledByDefault` defaults to `true`;
`inheritApplianceRoleGroups` defaults to `true`; `envPrefix` is
optional (the env-var prefix the plugin's LDAP credentials are
exposed under). All LDAP provisioning goes through `directory-ldap`
via `PluginManager.ensurePluginLDAP` / `DirectoryManager`;
`ReconfigurePlugin` fails closed reporting LDAP errors. A plugin's
LDAP spec is validated at catalog time, not at install time.

### 3.6 `source` provenance and verification (reserved)

Every manifest carries an OPTIONAL `source` block:

```json
{
  "repo": "axonwall/example_plugins",
  "url": "https://github.com/axonwall/example_plugins",
  "ref": "<pinned commit SHA, 40 or 64 hex — never a branch>",
  "official": false,
  "verification": {
    "catalogSha256": "<64-hex digest of the catalog.json this came from>",
    "signatureAlgorithm": "RSA-PKCS1v15-SHA256",
    "signingKeyFingerprint": "<fingerprint of the per-repo public key>"
  }
}
```

Rules:

- `repo` is required when `source` is present (a short repo name, e.g.
  `axonwall/plugins` for the official repo or an operator-chosen name
  for a custom repo).
- `url` is the git remote URL. `ref`, when present, MUST be a pinned
  commit SHA (40 or 64 hex) — never a branch. The validator enforces
  this.
- `official` defaults to `true` in the schema. A custom repo's
  manifests MUST carry `official: false`. (The reference plugin
  `example-hello` declares `"official": false` with
  `repo: "axonwall/example_plugins"`.)
- The loader stamps the root's source as authoritative when a manifest
  is read out of a repo — a manifest's own `source` block is a
  fallback for standalone reads.
- The `verification` fields reserve the per-repo catalog-signature
  mechanism (§7.2): `catalogSha256` (64-hex digest of the
  `catalog.json` the definition came from),
  `signatureAlgorithm` (e.g. `RSA-PKCS1v15-SHA256`), and
  `signingKeyFingerprint` (fingerprint of the per-repo public key the
  catalog signature is verified against — never the release key).
  Nothing verifies these fields yet; they are reserved so the trust
  model can land without changing the schema.

## 4. The catalog (`catalog.json`)

`catalog.json` is the generated index — the single source of truth for
id, version, category, deps, packages, units, menu, and nftHooks. It is
generated by `scripts/validate-catalog.mjs`. **Do NOT edit it by hand.**

### 4.1 Format

```json
{
  "schemaVersion": 1,
  "generated": "Generated by scripts/validate-catalog.mjs — do not edit by hand.",
  "plugins": [ /* one object per plugin, the full plugin.json content */ ]
}
```

Each entry in `plugins` is the plugin's full manifest (all fields of
§3, including its `source` block). The reference implementation's
catalog contains one entry, `example-hello` 0.1.0, with
`source.official: false` and `repo: "axonwall/example_plugins"`.

### 4.2 Generation and validation rules

`scripts/validate-catalog.mjs` (Node built-ins only, no dependencies)
validates every `plugin.json` under `plugins/` and regenerates
`catalog.json`. It enforces the contract in `catalog.schema.json` and
in the Go manifest reader, plus rules JSON Schema alone does not
express:

- **Unknown fields are rejected.** The exact field set is the one in
  §3.1 (the same set the Go reader accepts with
  `DisallowUnknownFields`). `nftHooks` and `menuEntry` are the only
  TS-side-only fields, accepted and ignored by the reader.
- **`SHA256_TODO_*` markers are REJECTED.** The TypeScript schema
  allows them as a temporary marker, but the Go reader rejects them at
  load time and a published catalog entry MUST be installable.
- **No plugin id may start with `core-`.** Core plugins stay in the
  monorepo and can never be provided by any repo in this catalog.
- **`category: "core_role"` is rejected.**
- **Every `dependencies[]` entry MUST resolve** to an id in this
  catalog or to a monorepo core id (§3.3); anything else fails with
  the id named.
- **Duplicate ids across the catalog fail.**
- **`source.ref`, when present, MUST be a pinned commit SHA** (40 or
  64 hex) — never a branch.

Usage:

```
node scripts/validate-catalog.mjs        # validate + regenerate catalog.json
                                         # (a local run fixes the drift)
node scripts/validate-catalog.mjs --check
                                         # validate only, do not write;
                                         # exits 1 if catalog.json is stale
                                         # (this is what CI runs)
```

A repo MUST keep `catalog.json` in sync: CI runs `--check` and fails
if the checked-in catalog does not match what the validator would
generate from the current `plugins/` tree.

### 4.3 What the catalog is used for

The monorepo consumes the catalog at build time (submodule path): it
is the index the build reads to know which plugins a repo provides,
their versions, and their manifests. The daemon's manifest reader
(`LoadPluginManifests(roots)`) reads the individual `plugin.json`
files, not the catalog, but the catalog is the human- and CI-readable
record of the same set — if the two disagree, the catalog is stale and
CI fails (§4.2).

## 5. The compile contract

### 5.1 The hook registry

The nft compiler (`packages/axonwall_lib/src/compile/nft/index.ts`)
used to statically import every plugin compiler. It now goes through
the hook registry (`compile/nft/plugin-hooks.ts`, merged in monorepo
PR #263): each plugin contributes a hook and the compiler calls the
hooks, never the plugin modules directly.

A hook is:

```ts
interface NftPluginHook {
  pluginId: string;
  source: PluginSource; // provenance: repo, url, pinned ref, official, verification
  compileNftRules?: (state: DesiredState, ctx?: NftHookContext) => NftRulesContribution;
  compileFiles?: (state: DesiredState, ctx?: NftHookContext) => NftHookFiles;
  compileBundle?: (state: DesiredState, ctx?: NftHookContext) => unknown;
}
```

- `compileNftRules` returns `{ sets, rules, allowPorts? }` — `sets`
  are `set` definition lines, `rules` are rule lines for the filter
  chains (the caller decides placement), `allowPorts` are listener
  ports resolved alongside the rules. All lines are bare (no leading
  indentation); the caller indents.
- `compileFiles` returns `{ files, reloadServices?, warnings? }` —
  files are `{ path, content, fileMode }`, plus the services to reload
  after writing them.
- `compileBundle` is the escape hatch for the two plugins whose
  compiled output also feeds core-shared files (ipsec xfrm commands
  and virt vxlan commands in `netdev_config.json`); every other plugin
  needs only the two hooks.
- The hook's functions take the whole DesiredState plus an optional
  `NftHookContext` (interface map, listener scope, merged HAProxy
  config). They do NOT assume a single manifest root or repo.
- Hooks own their enabled-gating (from state), except where the call
  site must keep it (HAProxy's merged config).

The registry (`NftPluginHookRegistry`) is built from an ordered list
of sources (`roots: PluginSource[]` — official first, then customs in
registration order). Registration is **first-wins per id**; a later
hook for the same id is recorded as shadowed (via
`shadowed(pluginId)`), never silently replacing the registered one.
The 8 core/infra compilers stay direct imports — only plugin compilers
go through the registry.

### 5.2 What `compile/` contains

A plugin's `compile/` directory holds its hook implementation. When
the plugin is consumed by the monorepo, the composition root
(`plugin-hooks.ts`) registers its hook from the submodule path instead
of importing it. The hook MUST satisfy the monorepo's `NftPluginHook`
type — that type is the authority.

The reference implementation, `plugins/example-hello/compile/index.ts`,
is the smallest valid shape:

- It exports one hook, `exampleHelloHook`, with
  `pluginId: "example-hello"` and `source: { repo:
  "axonwall/example_plugins", url:
  "https://github.com/axonwall/example_plugins", official: false }`.
- `compileNftRules` returns an empty contribution (`{ sets: [], rules:
  [] }`): the demo emits no firewall rules. Its manifest still
  declares an `nftHooks` entry (table `inet filter`, chain
  `example-hello`, priority 10) to show where rules would go — a real
  plugin returns its `sets` and `rules` here.
- `compileFiles` writes exactly one file when the plugin is enabled,
  `/etc/axonwall/example-hello/greeting.txt` (mode `0644`),
  containing the greeting from its config. When disabled it returns
  `{ files: [] }`. No services are reloaded: nothing reads the file
  but a human.
- It sanitizes its config input: control characters are stripped, the
  message is trimmed and capped at 200 characters, and an empty value
  falls back to the default. A config value MUST never be able to
  inject newlines or control bytes into a generated file.

The hook file in this repo uses local structural stand-ins for the
`@axonwall/lib` types so the example reads without a dependency on
`@axonwall/lib` in this repo. When the plugin is consumed by the
monorepo, the real types are imported from `@axonwall/lib` and the
stand-ins are deleted.

### 5.3 What `compile/` MUST NOT contain

- A `compile/` directory MUST NOT assume a single manifest root or
  repo. The hook receives the whole DesiredState and an optional
  context; it MUST NOT read plugin definitions from a hardcoded path.
- A `compile/` directory MUST NOT perform installation, package
  management, or daemon actions. It is a DesiredState → config
  compiler: it returns rules and files; the daemon applies them.
- A plugin MUST NOT emit nft rules except through its hook. The
  `nftHooks` manifest field is declarative metadata (§3.1); the
  compiler uses the hook functions, not that field.

### 5.4 Compile and runtime consumption

Under build-time consumption (the primary path, §9.1) a plugin's
`compile/` is compiled into `@axonwall/lib` like any official plugin's
compiler, and its hook is registered from the submodule path. Under
runtime consumption (§9.2) a plugin has NO `compile/` — the nft
compiler has no runtime hook, and a runtime plugin's card MUST say
what it cannot do (no nft rules, no config compilation, no UI).

## 6. The config schema (`config.schema.json`)

The plugin's DesiredState section still lives in the monorepo's
`DesiredStateSchema` (`packages/axonwall_lib/src/schemas/index.ts`).
A plugin's config type stays there until the schema is federated (a
plugin contributing its own section), which is a later stage. The
per-plugin `config.schema.json` in a repo is a copy of that section
for documentation and validation — **the monorepo's schema is
canonical until federation lands**. Back-compat for existing
DesiredState documents is required when federation happens.

The reference implementation,
`plugins/example-hello/config.schema.json`, is the shape to copy:

- `$schema: https://json-schema.org/draft/2020-12/schema`, with a
  `$id` naming the plugin's config schema.
- It documents the DesiredState key (`exampleHello`) and states
  explicitly that the section lives in the monorepo's
  `DesiredStateSchema` until config schemas are federated, and that
  the monorepo zod schema remains canonical until then.
- Its properties are the plugin's config fields with types, defaults,
  and descriptions: `enabled` (boolean, default `false` — enable the
  plugin; disabled writes nothing) and `message` (string, default
  `"Hello from example-hello!"`, `maxLength: 200` — the greeting
  written to `/etc/axonwall/example-hello/greeting.txt`).

A `config.schema.json` MUST describe the same fields, types, and
defaults as the plugin's section in the monorepo's
`DesiredStateSchema`. If the two disagree, the monorepo's schema wins
and the copy is stale — report it as a bug.

## 7. Trust and signing

### 7.1 The blunt fact first

The daemon runs as root, installs OS packages, downloads and executes
binaries, enables systemd units, and writes nftables/ZFS/k3s state. A
plugin manifest is therefore **not data — it is a root
code-execution instruction**: `packages.debian` becomes `apt-get
install`, `binaries[]` becomes downloaded executables,
`systemdUnits` become services. A malicious or compromised custom repo
is equivalent to malicious appliance firmware. Any trust design that
does not start from that sentence is wrong.

### 7.2 Hard requirements

A custom repo MUST satisfy all of these. Do not ship the facility
without them:

1. **Pinned ref, never a branch.** Every repo is pinned to an exact
   commit SHA, in DesiredState and in the daemon's resolved state. A
   branch tip is not a pin.
2. **Catalog signature verification, same mechanism as the docs
   bundle.** Each repo publishes `catalog.json` +
   `catalog.json.sha256` + `catalog.json.sha256.sig`; the daemon
   verifies the signature over the checksum file against the
   **per-repo public key pinned at registration** (not the release
   key — a custom repo MUST NOT be able to present itself as
   official). Verification failure is latching (§9.3). This is the
   piece pin-only does not give you: a pin says "this exact commit",
   a signature says "this catalog came from the holder of this key".
   For third-party code you need both. The `verification` fields in
   the manifest (§3.6) reserve the per-repo catalog-signature fields
   for this mechanism.
3. **sha256 pins for any binaries a custom plugin declares.** The
   existing `binaries[]` rule applies unchanged: no pin, no install;
   `SHA256_TODO_*` never verifies (§3.4).
4. **No `core_role`, no `core-*` ids** (§3.2). A custom repo cannot
   claim to be core.
5. **Registration is admin-only** and every repo-management action is
   logged (who added/removed/updated a repo, old pin → new pin) — the
   daemon already logs plugin actions; the same logging is extended
   to repo actions.
6. **Removal is blocked while any of its plugins are installed or
   enabled** (or, on explicit force, removal uninstalls them first —
   but never leaves an installed plugin with no definition behind
   it). An installed plugin whose repo is removed MUST NOT become an
   unmanageable ghost.

### 7.3 What exists today (reuse, do not rebuild)

- **Submodule pin = trust** for the official repo: the monorepo pins
  exact commits; the build is reproducible from pinned refs.
- **sha256 pins for bundled binaries** + `bundled.json` records +
  fail-closed `verifyBundledBinaries()` + `SHA256_TODO_*` never
  verifies.
- **Docs-bundle verification**: `.sha256` + detached RSA `.sig` over
  the checksum file, verified against
  `/etc/axonwall/release-signing.pub`, fail-closed, with an explicit
  unsigned escape (`AXONWALL_DOCS_ALLOW_UNSIGNED=1`). The custom-repo
  catalog signature (§7.2.2) copies this mechanism, not a new one —
  but against the per-repo key, never the release key.
- **Offline package cache**: archives sha256-verified against
  `manifest.json` before installing; a cache with packages but no
  manifest is refused.
- **Local-socket-only daemon API + console operator auth**: repo
  management is admin-only by construction. The daemon API is
  `GET /v1/system/plugins` and `POST /v1/system/plugins/action`,
  served over a local Unix socket (`AGENT_API_SOCKET`) — only on-box
  code can call it.

### 7.4 Deferred, separate projects

- **Privilege scoping / sandboxing.** The manifest `privileges` field
  is declarative today, not enforced by any sandbox. Enforcing it (or
  running plugin code out-of-process / in WASM) is a separate
  security-reviewed design. Do not promise it as part of this
  facility. **Until it exists, the honest statement is: a registered
  custom repo is trusted as much as the monorepo itself.**
- **Key rotation / revocation.** Per-repo keys need a rotation story
  (re-pin the key in DesiredState; the daemon refuses catalogs signed
  by the old key after rotation). Revocation of a compromised repo =
  remove the repo (§7.2.6) + the daemon stops serving its
  definitions. No separate revocation list in v1.
- **Allow-listing as a separate concept.** Not needed as a separate
  mechanism: registration **is** the allow-list. Only repos an admin
  explicitly adds are trusted. There is no "discover and install from
  a public directory" in this design — `plugins.axonwall.com` stays
  catalog-only and does not become an app store.
- **Reproducible-build attestation for custom repos.** Nice for the
  official repo's own CI; out of scope for custom repos in v1.

### 7.5 Unsigned repos

A repo that is unsigned MUST be refused at registration, unless the
operator sets an explicit per-repo `allowUnsigned: true` — and the
console MUST show that repo as "unsigned" permanently (the same
explicitness as `AXONWALL_DOCS_ALLOW_UNSIGNED=1`). This mirrors the
docs-bundle escape; it keeps the operator's choice explicit and
visible forever.

## 8. Multi-source model

The contract is multi-source from the start. The custom plugin repos
design defines the facility; this spec defines what a repo MUST
contain for the facility to consume it.

### 8.1 Provenance

Every definition MUST carry `source` (repo, URL, pinned ref, official
flag, reserved verification fields — §3.6). The loader stamps the
root's source as authoritative when a manifest is read out of a repo.
Every plugin card and every `PluginStatus` MUST carry its `source`.

### 8.2 One global id namespace

Plugin ids are a single global namespace (§3.2). Do NOT namespace ids
(`repo/plugin`). Conflicts are resolved by priority + explicit
override, and provenance is always visible via the `source` field.

### 8.3 Conflict resolution

- **Official wins by default.** If a custom repo provides an id that
  the official repo also provides, the official definition is used
  and the custom one is listed as **shadowed** (visible in the console
  with its repo named, never silently dropped).
- **Explicit override.** A custom repo MAY replace an official plugin
  only if (a) the id is in that repo's `overrides[]` at registration,
  and (b) the operator confirms the override in the console (a named
  confirmation, not a checkbox buried in a form). The override is
  then shown as a permanent badge on the plugin card ("provided by
  <repo>, overrides official") and in `PluginStatus`.
- **Two customs colliding:** first-registered wins; the later one is
  shadowed. The operator can change the order by re-ordering repos in
  the console (the order is part of DesiredState).
- **Core ids are never overridable.** `core-firewall`, `core-nas`,
  `core-k3s`, `core-virt`, `core-vigilante` — and any future `core-*`
  — cannot be provided or overridden by a custom repo. Registration
  containing a `core-*` id is rejected outright.

The Go manifest reader (`LoadPluginManifests(roots)`) takes an ordered
list of manifest roots and returns the merged, conflict-resolved set:
official wins by default, first-registered wins among customs,
explicit `overrides[]` lets a custom root replace an official
definition but never another custom, `core-*` ids from a non-official
root fail the whole load, and losers are retained as shadowed with
`ShadowedBy` and `Reason`. Every definition carries `Source`
provenance.

### 8.4 Surfacing

Every plugin card and every `PluginStatus` carries `source: {repo,
url, ref, official, shadowedBy?, overridesOfficial}`. The console's
plugin list gains a source filter (Official / each custom repo /
shadowed). The daemon's `GET /v1/system/plugins` response is the
source of truth for this — the console MUST NOT compute provenance
from `BUILTIN_PLUGINS` alone.

## 9. Update tracking

Two tiers, matching the two consumption paths.

### 9.1 Tier 1 — build-time repos (the primary path)

A build-time custom repo is a submodule (or an entry in a monorepo
`plugin-sources.json`) pinned by commit SHA. Tracking = the same
machinery as the official repo: the pin advances when the operator (or
their fork's CI) advances it; `release-tagger.sh` gains a loop over all
pinned plugin sources; the appliance updater delivers the new pin
inside a firmware update. **There is no on-box polling for Tier 1
repos** — the box learns about updates exactly the way it learns about
official plugin updates: a new appliance version. Update detection for
the operator happens in the source repo's CI (a "pin is behind
upstream" check on the fork), not on the box.

A custom plugin under Tier 1 is a **full plugin** — manifest,
compiler, daemon logic, UI pages, LDAP, nft hooks — indistinguishable
from an official one except for its `source` provenance. The daemon,
the UI bundle, and the offline story are unchanged (§10).

One cost of Tier 1 MUST be solved: the appliance updater polls
`github.com/axonwall/axonwall/releases`. A user-built image is not
there. So Tier 1 needs **either** (i) the operator builds and manually
installs the `.deb` (works today, no new code), **or** (ii) a
configurable update channel (the updater accepts a custom release base
URL — a small, explicit feature). (ii) is the recommended companion
to Tier 1; (i) is the fallback.

### 9.2 Tier 2 — runtime repos (only if built)

The daemon polls each registered repo on a schedule (daily, plus
on-demand from the console — the same shape as the updater's
`cachedReleaseInfo`, 60 s cache, polling GitHub releases). Detection:
fetch `catalog.json` (+ `.sha256` + `.sig`) from the repo at its
**pinned ref** for the current state, and compare against the repo's
default branch tip (via `git ls-remote` or the releases API) for
availability. "Update available" = the tip's `catalog.json` has a
higher `plugin.json#version` for any installed plugin, or new plugin
ids. Applying an update = **advancing the pin** (after re-running the
§7 validation + signature verification against the pinned key) and
re-reading the manifests.

What happens on update depends on the plugin class:

- **Manifest-only plugins** are re-read and affected plugins
  reconfigured via the existing `ReconfigurePlugin()` path.
- **Code-carrying plugins report "rebuild required"** and are NOT
  silently applied — the console shows the new version as available
  but the plugin keeps running the old compiled-in code until a
  firmware update. The daemon MUST NEVER apply a manifest change that
  references a compiler, daemon code, or UI page that is not compiled
  in; the update path MUST check that and refuse with a named reason.

Tier 2 can only ever deliver manifest-only / install-only plugins:
install distro packages + systemd units + sha256-verified bundled
binaries, enable/disable, and a generic `config` record. It CANNOT
deliver any plugin with a `compile/` dir (the nft compiler has no
runtime hook), any plugin with `daemon/` code (no Go loader), any
plugin with UI pages/routes (the Next.js bundle is static-exported),
any eBPF dataplane, any k3s manifest deployer that needs daemon
helpers, or any LDAP-integrated plugin that needs `ensurePluginLDAP`
wiring. A runtime plugin's card MUST say what it cannot do — no nft
rules, no config compilation, no UI — so nobody is surprised.

### 9.3 Per-repo status

Surfaced in the console: `ok` (pin current, signature valid),
`update-available` (tip ahead), `stale` (pin is N commits behind —
Tier 1 only, computed in CI), `unreachable`, `signature-failed`,
`invalid-catalog`. `signature-failed` and `invalid-catalog` are
latching: the daemon keeps serving the last-known-good catalog and
refuses to apply anything from the repo until an operator
re-validates.

## 10. Offline / air-gapped

### 10.1 Tier 1 (build-time) works offline, unchanged

Everything a custom plugin needs is compiled into the image. Package
installs use the offline cache first (`verifyAndCollectOfflinePackages()`
from `/var/lib/axonwall/plugin-cache`, sha256-verified against
`manifest.json`; a cache without a manifest is refused) and fall back
to apt/apk only when online. Bundled binaries are verified against
their pins whether they come from the cache or a download. A custom
repo's packages MUST be staged into the offline cache the same way
official ones are (`packaging/generate-plugin-cache-manifest.sh` —
today not wired into CI; if custom repos are to work air-gapped, the
cache-manifest tooling MUST accept a custom repo's package list, which
is a small extension, not a new mechanism).

### 10.2 Tier 2 (runtime) does not work offline for anything new

No network means: no catalog fetch, no update detection, no new repo
registration (unless staged — §10.3). What keeps working: the
**last-known-good cached catalog** is served read-only (the daemon
keeps the cached `catalog.json` + `.sha256` + `.sig` and continues to
list, enable, and disable already-registered plugins). A plugin that
is already installed keeps working; its packages come from the
offline cache if staged.

### 10.3 Staged drop-in (the air-gapped path)

A signed catalog tarball (`catalog.json` + `.sha256` + `.sig`) can be
staged onto the box (USB, the plugin-cache directory, or a file upload
in the console) and imported like a registration/update. This is the
air-gapped path for both adding a repo and updating one. It uses the
same verification as the network path — staging is transport, not
trust.

## 11. Conformance

A repo proves it conforms by passing all of these, in CI and locally:

1. **`node scripts/validate-catalog.mjs`** passes, and
   **`node scripts/validate-catalog.mjs --check`** passes (the
   checked-in `catalog.json` is in sync with `plugins/`). This is
   what CI runs.
2. **Validator tests pass**: `node --test
   scripts/validate-catalog.test.mjs` (16/16 in the reference
   implementation). The tests are dependency-free (`node:test`).
3. **Plugin tests pass.** The reference implementation runs its demo
   plugin's tests in CI (13/13: `compile/example-hello.test.ts` +
   `tests/manifest.test.ts`, via vitest installed on demand). Every
   plugin SHOULD carry tests for its compiler hook and a manifest
   test asserting its `plugin.json` validates against the schema.
4. **`tsc --noEmit` is clean** for any TypeScript in the repo (the
   reference implementation's `compile/` is checked this way).
5. **Every `plugin.json` validates against `catalog.schema.json`**
   (ajv draft 2020-12 in the reference implementation's checks), and
   every `config.schema.json` is a valid JSON Schema.
6. **CI uses `actions/checkout@v6`** for SHA-256 repos (§2.4). The
   reference CI also pins Node.js 24.

The reference implementation's CI (`.github/workflows/ci.yml`) runs
all of the above on every push to `main` and every pull request, and
is green on the reference PR. A repo whose CI is red is not
conforming, even if the files look right.

Conformance is about the repo format only. It does NOT prove the
appliance can consume the repo — that requires the facility (§12),
which is not built yet.

## 12. Status — what is implemented vs what is designed

Read this section first before acting on anything else in this spec.
It is the difference between a repo you can author today and a
facility you cannot use yet.

### 12.1 Implemented today (2026-12-07)

- **The Batch 0 contract** (monorepo PR #263, merged 2026-12-07 as
  `2fd504e5cf1e`): the nft hook registry
  (`packages/axonwall_lib/src/compile/nft/plugin-hooks.ts`), the Go
  manifest reader (`apps/axonwalld/engine/plugin_manifest_reader.go`,
  `ReadPluginManifest` / `LoadPluginManifests(roots)`), the CI drift
  gate (`scripts/check-sync.mjs`, wired into `build-iso.yml`), and
  the `source` provenance field on the schema and on
  `PluginDefinition` / `PluginStatus`. The drift gate checks the
  TypeScript manifest against the Go definition on id, version,
  packages, units, and binaries; the `plugin.json` leg was a
  documented TODO for Batch 1.
- **The official plugins repo** (`axonwall/plugins`, main
  `909a58193b64`): skeleton (catalog schema, validator, template,
  contract, CI — PR #1) plus the four Batch 1 nft plugins merged
  (reverse-proxy-waf, caching-proxy, netboot-pxe, mail-gateway — PRs
  #2–#5). The four manifests were copied from both live definitions
  and agree on every field (all 1.0.0).
- **This example repo** (`axonwall/example_plugins`, PR #1): one real
  demo plugin (`example-hello` 0.1.0 — config-only, writes
  `/etc/axonwall/example-hello/greeting.txt` from its config, no
  packages, no services, no bundled binaries, no nft rules),
  `catalog.json` + `catalog.schema.json` (schema copied verbatim from
  the official repo), `scripts/validate-catalog.mjs` + tests, the
  authoring guide, and CI with `checkout@v6`. Verified: validator
  pass + `--check` (1 plugin), validator tests 16/16, example plugin
  tests 13/13, `tsc --noEmit` clean, `plugin.json` validates against
  the schema (ajv draft 2020-12).
- **This spec** (this document, PR #2 in this repo).

You can author a custom plugin repo now, validate it, and have it be
a correct repo.

### 12.2 Designed but NOT built

- **The appliance-side registration facility**: the DesiredState
  `pluginRepos[]` section, the console "Plugin Sources" UI, the
  `axonwallctl plugin repo …` commands, and the daemon's per-repo
  polling and signature verification. There is currently **no way to
  register a custom repo on a running appliance, and no on-box repo
  polling**. A custom plugin reaches a box through a build (Tier 1,
  §9.1), not by being added to a running box.
- **The runtime registry (Tier 2, §9.2).** Only if explicitly wanted
  (§12.3, D6).
- **Sandboxing / privilege enforcement** (§7.4). Until it exists, a
  registered repo is trusted as much as the monorepo itself.
- **Config-schema federation** (§6). The DesiredState schema remains
  monolithic; plugin config sections stay in the monorepo schema and
  are re-exported.
- **Batch 1 monorepo side.** The monorepo PRs that move the four nft
  plugins (M1–M5: add the `plugins` submodule, wire each plugin
  through the registry, then delete the four literals and switch to
  `plugin.json` as canonical) are in progress as of 2026-12-07. The
  monorepo's `BUILTIN_PLUGINS` literals are still canonical today,
  and the Go manifest reader is not wired into the compiled-in
  literals.

### 12.3 Open decisions

The design doc's ten decisions (D1–D10) remain Josh's call. This spec
is written to be compatible with the recommended answers, but it does
NOT decide them: D1 consumption path (build-time only vs build-time +
runtime manifest-only), D2 trust model (pin-only vs pin + per-repo
catalog signature, recommended, vs adding sandboxing), D3 registration
surface (DesiredState + console + CLI, recommended), D4 conflict
policy (official-wins + explicit override, recommended), D5 whether
custom plugins may ship code (yes at build-time, no at runtime,
recommended), D6 whether the runtime registry Phase 2 is in scope at
all (default no), D7 update channel for user-built images (manual
`.deb` vs configurable update channel, recommended), D8 whether the
official repo itself gains runtime tracking (recommended no), D9
unsigned custom repos (refuse outright vs allow with explicit
per-repo `allowUnsigned` + permanent badge, recommended), D10 repo
removal with installed plugins (block, recommended, vs
force-uninstall). Do not treat the recommendations as approved
decisions.

## 13. References

- **This repo (reference implementation):**
  [`axonwall/example_plugins`](https://github.com/axonwall/example_plugins)
  — PR #1 (the worked example: `example-hello`, catalog, validator,
  authoring guide, CI); PR #2 (this spec).
- **Authoring guide (tutorial):**
  [`docs/adding-a-custom-plugin-repo.md`](docs/adding-a-custom-plugin-repo.md)
  in this repo.
- **Plugin contract (the interface a plugin must satisfy):**
  [`docs/plugin-contract.md`](https://github.com/axonwall/plugins/blob/main/docs/plugin-contract.md)
  in the official plugins repo.
- **Official plugins repo:**
  [`axonwall/plugins`](https://github.com/axonwall/plugins) — main
  `909a58193b64` (skeleton + four nft plugins merged).
- **Manifest schema:** `catalog.schema.json` in the official plugins
  repo (copied verbatim into this repo); `$id:
  https://axonwall.com/schemas/catalog.schema.json`, JSON Schema draft
  2020-12.
- **Custom plugin repos design (the facility design):**
  `~/scratch/plugins-custom-repos-design.md` — registration (§1),
  update tracking (§2), consumption (§3), conflicts (§4), trust (§5),
  console/CLI (§6), offline (§7), Batch 0/1 constraints (§8),
  decisions D1–D10 (§9). Verified against monorepo main
  `f63b24a267dc` (2026-12-07).
- **Plugins migration plan:**
  `~/scratch/track4/plugins-migration-plan.md` (§4 Batch 1: the nft
  four, then the literals-deletion completion PR; Batches 2–5).
- **Docs/plugins architecture report:**
  `~/scratch/docs-plugins-architecture-report.md`.
- **Batch 0 contract (monorepo):** PR
  [#263](https://github.com/axonwall/axonwall/pull/263), merged
  2026-12-07 as `2fd504e5cf1e` — hook registry, Go manifest reader,
  drift gate, provenance `source`.
