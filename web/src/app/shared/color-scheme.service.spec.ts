import { TestBed } from '@angular/core/testing';
import { COLOR_SCHEME_STORAGE_KEY, ColorSchemeService } from './color-scheme.service';

/** A controllable stand-in for `matchMedia('(prefers-color-scheme: dark)')`. */
function fakeDarkQuery(matches: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const query = {
    matches,
    addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
  };
  return {
    matchMedia: vi.fn(() => query),
    listeners,
    change(dark: boolean) {
      query.matches = dark;
      listeners.forEach((fn) => fn({ matches: dark } as MediaQueryListEvent));
    },
  };
}

describe('ColorSchemeService', () => {
  const root = document.documentElement;

  beforeEach(() => {
    localStorage.clear();
    root.style.colorScheme = '';
  });

  afterEach(() => vi.unstubAllGlobals());

  it('follows the OS by default', () => {
    const os = fakeDarkQuery(false);
    vi.stubGlobal('matchMedia', os.matchMedia);
    const service = TestBed.inject(ColorSchemeService);

    expect(os.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(service.preference()).toBe('system');
    expect(service.dark()).toBe(false);
    os.change(true);
    expect(service.dark()).toBe(true);
    expect(root.style.colorScheme).toBe('');
  });

  it('forces a scheme, applies it to <html> and remembers it', () => {
    vi.stubGlobal('matchMedia', fakeDarkQuery(false).matchMedia);
    const service = TestBed.inject(ColorSchemeService);

    service.setPreference('dark');
    expect(service.dark()).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');

    service.setPreference('system');
    expect(service.dark()).toBe(false);
    expect(root.style.colorScheme).toBe('');
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
  });

  it('points the browser theme-color at the chosen scheme', () => {
    vi.stubGlobal('matchMedia', fakeDarkQuery(false).matchMedia);
    document.head.insertAdjacentHTML(
      'beforeend',
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf9fd">' +
        '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#2a2b2e">',
    );
    const metas = () =>
      [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(
        (m) => m.content,
      );
    const service = TestBed.inject(ColorSchemeService);

    service.setPreference('dark');
    expect(metas()).toEqual(['#2a2b2e', '#2a2b2e']);
    service.setPreference('light');
    expect(metas()).toEqual(['#faf9fd', '#faf9fd']);
    service.setPreference('system');
    expect(metas()).toEqual(['#faf9fd', '#2a2b2e']);

    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  });

  it('ignores the OS while a scheme is forced', () => {
    const os = fakeDarkQuery(false);
    vi.stubGlobal('matchMedia', os.matchMedia);
    const service = TestBed.inject(ColorSchemeService);
    service.setPreference('light');
    os.change(true);
    expect(service.dark()).toBe(false);
  });

  it('restores a saved preference and ignores garbage', () => {
    vi.stubGlobal('matchMedia', fakeDarkQuery(false).matchMedia);
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, 'dark');
    expect(TestBed.inject(ColorSchemeService).dark()).toBe(true);

    TestBed.resetTestingModule();
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, 'purple');
    expect(TestBed.inject(ColorSchemeService).preference()).toBe('system');
  });

  it('stops listening to the OS when the app is destroyed', () => {
    const os = fakeDarkQuery(true);
    vi.stubGlobal('matchMedia', os.matchMedia);
    TestBed.inject(ColorSchemeService);
    expect(os.listeners.size).toBe(1);
    TestBed.resetTestingModule();
    expect(os.listeners.size).toBe(0);
  });

  it('defaults to light where matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(TestBed.inject(ColorSchemeService).dark()).toBe(false);
  });
});
