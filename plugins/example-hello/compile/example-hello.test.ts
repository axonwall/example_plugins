/**
 * Tests for the example-hello compiler hook.
 *
 * Vitest-style, like the rest of the monorepo's compile tests. This
 * file runs in the monorepo's vitest suite when the plugin is consumed
 * (the monorepo runs vitest over the compile dirs); it also runs in
 * this repo's CI, which installs vitest for the plugin tests. Keep it
 * passing in both places: a hook that returns the wrong files is a
 * config bug, and a hook that returns the wrong rules is a firewall bug.
 */
import { describe, expect, it } from 'vitest';
import { exampleHelloHook, resolveMessage, DEFAULT_MESSAGE, GREETING_PATH } from './index.js';

describe('exampleHelloHook', () => {
  it('emits nothing when the plugin is disabled', () => {
    const state = { exampleHello: { enabled: false, message: 'hi' } } as never;
    expect(exampleHelloHook.compileNftRules?.(state)).toEqual({ sets: [], rules: [] });
    expect(exampleHelloHook.compileFiles?.(state)).toEqual({ files: [] });
  });

  it('emits nothing when the plugin has no config section', () => {
    const state = {} as never;
    expect(exampleHelloHook.compileNftRules?.(state)).toEqual({ sets: [], rules: [] });
    expect(exampleHelloHook.compileFiles?.(state)).toEqual({ files: [] });
  });

  it('emits no nft rules even when enabled (this demo changes no firewall rules)', () => {
    const state = { exampleHello: { enabled: true, message: 'hi' } } as never;
    expect(exampleHelloHook.compileNftRules?.(state)).toEqual({ sets: [], rules: [] });
  });

  it('writes the greeting file with the configured message when enabled', () => {
    const state = { exampleHello: { enabled: true, message: 'Hello, custom repo!' } } as never;
    const out = exampleHelloHook.compileFiles?.(state);
    expect(out?.files).toHaveLength(1);
    expect(out?.files[0].path).toBe(GREETING_PATH);
    expect(out?.files[0].fileMode).toBe(0o644);
    expect(out?.files[0].content).toContain('Hello, custom repo!');
    expect(out?.files[0].content).toContain('example-hello plugin');
  });

  it('uses the default message when none is configured', () => {
    const state = { exampleHello: { enabled: true } } as never;
    const out = exampleHelloHook.compileFiles?.(state);
    expect(out?.files[0].content).toContain(DEFAULT_MESSAGE);
  });

  it('is registered under its plugin id, from a custom (non-official) repo', () => {
    expect(exampleHelloHook.pluginId).toBe('example-hello');
    expect(exampleHelloHook.source.repo).toBe('axonwall/example_plugins');
    expect(exampleHelloHook.source.official).toBe(false);
  });
});

describe('resolveMessage', () => {
  it('falls back to the default for an empty message', () => {
    expect(resolveMessage('')).toBe(DEFAULT_MESSAGE);
    expect(resolveMessage('   ')).toBe(DEFAULT_MESSAGE);
    expect(resolveMessage(undefined)).toBe(DEFAULT_MESSAGE);
  });

  it('strips control characters and caps the length', () => {
    expect(resolveMessage('hi\nthere\x00')).toBe('hithere');
    expect(resolveMessage('x'.repeat(500))).toHaveLength(200);
  });
});
