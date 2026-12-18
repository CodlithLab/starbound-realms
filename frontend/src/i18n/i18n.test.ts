import { describe, it, expect } from 'vitest';
import i18n from './index';
import en from './locales/en.json';
import es from './locales/es.json';

function keyPaths(obj: unknown, prefix = ''): string[] {
  if (Array.isArray(obj) || typeof obj !== 'object' || obj === null) {
    return [prefix];
  }
  return Object.entries(obj).flatMap(([key, value]) =>
    keyPaths(value, prefix ? `${prefix}.${key}` : key)
  );
}

describe('i18n locales', () => {
  it('es has the same keys as en (full key parity)', () => {
    expect(keyPaths(es).sort()).toEqual(keyPaths(en).sort());
  });

  it('switching to es resolves translated strings, then switches back', async () => {
    await i18n.changeLanguage('es');

    expect(i18n.language).toBe('es');
    expect(i18n.t('hero.connect')).toBe('Conectar Freighter');
    expect(i18n.t('sidebar.title')).toBe('Sistemas Propios');
    expect(i18n.t('galaxy.title', { systemId: 42, resourceType: 'Plasma' })).toBe(
      'Sistema 42 — Plasma'
    );

    await i18n.changeLanguage('en');
    expect(i18n.language).toBe('en');
  });
});

describe('i18n configuration', () => {
  it('initializes with English locale and resolves strings', () => {
    expect(i18n.language).toBe('en');
    expect(i18n.t('nav.brand')).toBe('✦ STARBOUND REALMS');
    expect(i18n.t('hero.connect')).toBe('Connect Freighter');
    expect(i18n.t('filters.allResources')).toBe('All Resources');
    expect(i18n.t('sidebar.title')).toBe('Owned Systems');
    expect(i18n.t('minimap.ariaLabel')).toBe('Galaxy minimap');
  });

  it('interpolates parameters correctly', () => {
    expect(i18n.t('galaxy.title', { systemId: 42, resourceType: 'Plasma' })).toBe('System 42 — Plasma');
    expect(i18n.t('hero.connected', { address: 'G123...456' })).toBe('✓ Connected — G123...456');
  });
});
