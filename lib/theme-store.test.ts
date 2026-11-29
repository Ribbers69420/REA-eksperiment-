import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStoredThemeMode,
  resolveThemeMode,
  toggleResolvedTheme,
} from './theme-store';

test('parseStoredThemeMode accepts valid theme values and falls back safely to system', () => {
  assert.equal(parseStoredThemeMode('dark'), 'dark');
  assert.equal(parseStoredThemeMode('light'), 'light');
  assert.equal(parseStoredThemeMode('system'), 'system');
  assert.equal(parseStoredThemeMode(null), 'system');
  assert.equal(parseStoredThemeMode('invalid-theme'), 'system');
});

test('resolveThemeMode resolves explicit light/dark and honors system preference', () => {
  assert.equal(resolveThemeMode('dark', false), 'dark');
  assert.equal(resolveThemeMode('light', true), 'light');
  assert.equal(resolveThemeMode('system', true), 'dark');
  assert.equal(resolveThemeMode('system', false), 'light');
});

test('toggleResolvedTheme flips cleanly between light and dark', () => {
  assert.equal(toggleResolvedTheme('light'), 'dark');
  assert.equal(toggleResolvedTheme('dark'), 'light');
});
