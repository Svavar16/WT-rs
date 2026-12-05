import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

/** `system` follows the OS; `light`/`dark` force a scheme. */
export type ColorSchemePreference = 'system' | 'light' | 'dark';

/** localStorage key; `index.html` reads it too, to apply the scheme before Angular boots. */
export const COLOR_SCHEME_STORAGE_KEY = 'wt.color-scheme';

/** The light/dark mode: the user's choice, falling back to the OS setting. */
@Injectable({ providedIn: 'root' })
export class ColorSchemeService {
  private readonly document = inject(DOCUMENT);
  private readonly root = this.document.documentElement;
  /** index.html's per-scheme `theme-color` metas, with their original colours. */
  private readonly themeColorMetas = [
    ...this.document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
  ].map((meta) => ({
    meta,
    color: meta.content,
    scheme: (meta.getAttribute('media') ?? '').includes('dark') ? 'dark' : 'light',
  }));
  private readonly osDark = signal(false);
  private readonly chosen = signal<ColorSchemePreference>(readStoredPreference());

  public readonly preference = this.chosen.asReadonly();

  /** `true` while dark mode is showing. Read it to re-render what CSS can't reach, e.g. canvas charts. */
  public readonly dark = computed(() =>
    this.chosen() === 'system' ? this.osDark() : this.chosen() === 'dark',
  );

  public constructor() {
    this.apply(this.chosen());
    if (typeof globalThis.matchMedia !== 'function') {
      return;
    }
    const query = globalThis.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent): void => this.osDark.set(event.matches);
    this.osDark.set(query.matches);
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
  }

  /** Switches the scheme and remembers it for later visits. */
  public setPreference(preference: ColorSchemePreference): void {
    this.chosen.set(preference);
    this.apply(preference);
    if (preference === 'system') {
      localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
    } else {
      localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, preference);
    }
  }

  // An inline color-scheme on <html> overrides theme.scss's `light dark`; clearing it hands control back to the OS.
  private apply(preference: ColorSchemePreference): void {
    this.root.style.colorScheme = preference === 'system' ? '' : preference;
    // The browser/status bar colour: per-scheme metas normally; a forced scheme sets both to its colour.
    const forced = this.themeColorMetas.find((m) => m.scheme === preference)?.color;
    for (const { meta, color } of this.themeColorMetas) {
      meta.content = forced ?? color;
    }
  }
}

function readStoredPreference(): ColorSchemePreference {
  const stored = localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}
