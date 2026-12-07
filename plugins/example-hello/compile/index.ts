/**
 * Example Hello compiler hook.
 *
 * This is the plugin's DesiredState -> config compiler: it contributes
 * nft rules and config files to the nft compiler through the hook
 * registry (monorepo `packages/axonwall_lib/src/compile/nft/plugin-hooks.ts`,
 * merged in PR #263). The nft compiler calls the hooks, never the plugin
 * modules directly — so this file is the only place that knows how this
 * plugin compiles.
 *
 * What this demo does (and does not do):
 * - It writes ONE file, `/etc/axonwall/example-hello/greeting.txt`,
 *   containing the greeting from its config. That is the whole demo:
 *   a config value in, a file out.
 * - It emits NO nft rules. The manifest declares an `nftHooks` entry
 *   (table `inet filter`, chain `example-hello`) to show where rules
 *   would go, but `compileNftRules` returns an empty contribution.
 *   A real plugin would return `sets` and `rules` here.
 * - It installs nothing and enables no services (`packages` and
 *   `systemdUnits` are empty in plugin.json). This is a config-only
 *   demo, on purpose.
 *
 * Hook shape (NftPluginHook): { pluginId, source, compileNftRules?,
 * compileFiles?, compileBundle? }. The hook's functions take the whole
 * DesiredState plus an optional NftHookContext; they do not assume a
 * single manifest root or repo.
 *
 * Types: when this plugin is consumed by the monorepo, import the real
 * types from @axonwall/lib and delete the local structural stand-ins
 * below:
 *   import type {
 *     NftPluginHook, NftRulesContribution, NftHookFiles, NftHookContext,
 *     DesiredState,
 *   } from '@axonwall/lib';
 * The monorepo's NftPluginHook type is the authority — this file must
 * satisfy it. The local stand-ins exist only so the example reads
 * without a dependency on @axonwall/lib in this repo.
 */

// --- Local structural stand-ins (delete when consuming via @axonwall/lib) ---
type DesiredState = Record<string, unknown> & {
  // The plugin's own config section. Until config schemas are federated,
  // the section lives in the monorepo's DesiredStateSchema under this key.
  exampleHello?: { enabled?: boolean; message?: string };
};

interface NftRulesContribution {
  sets: string[];
  rules: string[];
  allowPorts?: Array<{ dev: string; port: number; safeZoneName: string }>;
}

interface CompileFile {
  path: string;
  content: string;
  fileMode: number;
}

interface NftHookFiles {
  files: CompileFile[];
  reloadServices?: string[];
  warnings?: string[];
}

interface NftHookContext {
  warnings?: string[];
  ifDeviceMap?: Map<string, string>;
  lanExpr?: string;
}

interface NftPluginHook {
  pluginId: string;
  source: { repo: string; url?: string; ref?: string; official: boolean };
  compileNftRules?: (state: DesiredState, ctx?: NftHookContext) => NftRulesContribution;
  compileFiles?: (state: DesiredState, ctx?: NftHookContext) => NftHookFiles;
}
// --- End of stand-ins ---

const EMPTY_NFT: NftRulesContribution = { sets: [], rules: [] };
const EMPTY_FILES: NftHookFiles = { files: [] };

export const DEFAULT_MESSAGE = 'Hello from example-hello!';
export const GREETING_PATH = '/etc/axonwall/example-hello/greeting.txt';
const MAX_MESSAGE_LENGTH = 200;

function isEnabled(state: DesiredState): boolean {
  return state.exampleHello?.enabled === true;
}

/**
 * The greeting, sanitized for writing to a file: control characters
 * stripped, trimmed, capped at 200 characters, and falling back to the
 * default when the config value is empty. A config value must never be
 * able to inject newlines or control bytes into a generated file.
 */
export function resolveMessage(raw?: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[^\x20-\x7e]/g, '')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
  return cleaned || DEFAULT_MESSAGE;
}

/**
 * The plugin's hook, registered against its source root by the
 * composition root (plugin-hooks.ts in the monorepo). `source` is
 * stamped by the root the hook was read from — official first, then
 * customs in registration order — and the registry is first-wins per
 * id, so a later hook for the same id is shadowed, never silently
 * replacing this one. Note `official: false`: this plugin comes from a
 * custom repo (axonwall/example_plugins), not the official one.
 */
export const exampleHelloHook: NftPluginHook = {
  pluginId: 'example-hello',
  source: { repo: 'axonwall/example_plugins', url: 'https://github.com/axonwall/example_plugins', official: false },
  compileNftRules(_state, _ctx) {
    // This demo emits no firewall rules. A real plugin returns its
    // `sets` (set definition lines) and `rules` (rule lines for the
    // filter chains) here; the caller decides placement. All lines are
    // bare (no leading indentation); the caller indents.
    return EMPTY_NFT;
  },
  compileFiles(state, _ctx) {
    if (!isEnabled(state)) return EMPTY_FILES;
    const message = resolveMessage(state.exampleHello?.message);
    const content = [
      '# Greeting written by the example-hello plugin (axonwall/example_plugins).',
      '# This is a demo: edit the plugin config to change the message.',
      message,
      '',
    ].join('\n');
    // No services to reload: nothing reads this file but a human.
    return { files: [{ path: GREETING_PATH, content, fileMode: 0o644 }] };
  },
};
