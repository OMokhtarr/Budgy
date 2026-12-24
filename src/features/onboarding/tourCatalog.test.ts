import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import en from '@/core/i18n/locales/en.json';
import ar from '@/core/i18n/locales/ar.json';
import {
  ALL_RELEASES,
  TOURS,
  WELCOME_SLIDES,
  releasesForPlatform,
  tourAttr,
  type Release,
} from './tourCatalog';

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' } }));

type Tree = { [key: string]: unknown };

const get = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Tree)[k] : undefined), obj);

const both = (path: string) => {
  for (const [name, lang] of [['en', en], ['ar', ar]] as const) {
    expect(get(lang, path), `${name}: ${path}`).toBeTruthy();
  }
};

/**
 * Problems with a release list: repeated keys, unknown tours, missing copy.
 * `langs` is the pair of languages to look in, so a test can supply its own.
 */
function releaseProblems(releases: Release[], langs: unknown[] = [en, ar]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const f of releases.flatMap((r) => r.features)) {
    if (seen.has(f.key)) problems.push(`duplicate key ${f.key}`);
    seen.add(f.key);
    if (!f.route !== !f.tourId) problems.push(`route and tour must go together ${f.key}`);
    if (f.tourId && !(f.tourId in TOURS)) problems.push(`unknown tour ${f.tourId}`);
    for (const field of ['title', 'body']) {
      for (const lang of langs) {
        if (!get(lang, `onboarding.releases.${f.key}.${field}`)) problems.push(`no copy ${f.key}.${field}`);
      }
    }
  }
  return problems;
}

describe('tour copy', () => {
  it('every tour step has an English and Arabic title and body', () => {
    for (const [id, steps] of Object.entries(TOURS)) {
      for (const s of steps) for (const f of ['title', 'body']) both(`onboarding.tours.${id}.${s.key}.${f}`);
    }
  });
  it('every welcome slide and control has both languages', () => {
    for (const s of WELCOME_SLIDES) for (const f of ['title', 'body']) both(`onboarding.slides.${s.id}.${f}`);
    for (const k of ['skip', 'next', 'previous', 'done', 'getStarted', 'showMe', 'step', 'chooseLanguage', 'english', 'arabic', 'whatsNew', 'currencyFailed']) {
      both(`onboarding.controls.${k}`);
    }
    for (const k of ['title', 'welcome', 'replay', 'replayToast', 'whatsNew']) both(`onboarding.settings.${k}`);
  });
});

describe('notes', () => {
  it('has a tour and is announced in What\'s new', () => {
    // The note view's steps, then the table's own tour the first time it has rows (its targets aren't there before).
    expect(TOURS.notes.map((s) => s.key)).toEqual(['day', 'write', 'switch']);
    expect(TOURS.notesTable).toEqual([{ key: 'row', gesture: 'swipe' }, { key: 'confirm' }]);
    expect(ALL_RELEASES.flatMap((r) => r.features).map((f) => f.key)).toContain('notes');
  });
});

describe('releases', () => {
  it('release features have unique keys, a known tour and copy', () => {
    expect(releaseProblems(ALL_RELEASES)).toEqual([]);
  });
  it('the check accepts a valid release and rejects a duplicate key or unknown tour', () => {
    const f = { key: 'x', art: 'brand' as const, route: '/sms', tourId: 'sms' as const };
    const copy = { onboarding: { releases: { x: { title: 't', body: 'b' } } } };
    expect(releaseProblems([{ features: [f] }], [copy])).toEqual([]);
    expect(releaseProblems([{ features: [f] }, { features: [f] }], [copy])).toContain('duplicate key x');
    expect(releaseProblems([{ features: [{ ...f, tourId: 'nope' as never }] }], [copy])).toContain('unknown tour nope');
    expect(releaseProblems([{ features: [f] }], [{}])).toContain('no copy x.title');
    expect(releaseProblems([{ features: [{ key: 'x', art: 'brand' }] }], [copy])).toEqual([]);
    expect(releaseProblems([{ features: [{ ...f, tourId: undefined }] }], [copy])).toContain('route and tour must go together x');
  });
  it('releasesForPlatform drops other platforms and empty releases', () => {
    const r = [{ features: [{ key: 'x', art: 'brand', route: '/sms', tourId: 'sms', platforms: ['android'] }] }] as Release[];
    expect(releasesForPlatform(r, 'web')).toEqual([]);
    expect(releasesForPlatform(r, 'android')[0].features).toHaveLength(1);
  });
});

describe('tourAttr', () => {
  it('joins several refs with a space', () =>
    expect(tourAttr('categories.menu', 'accounts.tabs')).toEqual({ 'data-tour': 'categories.menu accounts.tabs' }));
});

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

describe('tour targets', () => {
  // Refs named in a tourAttr(...) call; a plain string like t('accounts.add') does not count.
  const targeted = new Set(
    walk('src')
      .filter((f) => f.endsWith('.tsx'))
      .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/tourAttr\(([^)]*)\)/g)])
      .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((q) => q[1])),
  );
  it('every tour step has a target in the code', () => {
    for (const [id, steps] of Object.entries(TOURS))
      for (const s of steps) {
        const ref = `${id}.${s.key}`;
        expect(targeted.has(ref), ref).toBe(true);
      }
  });
});
