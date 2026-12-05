import { InjectionToken } from '@angular/core';

// Imported by main.ts before translations load, so this file must not use $localize.

export type Language = 'en' | 'is';

/** localStorage key for the chosen language; absent means "follow the browser". */
export const LANGUAGE_STORAGE_KEY = 'wt.language';

/** Picker options, each named in its own language so it's recognisable whatever language is showing. */
export const LANGUAGES: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'is', label: 'Íslenska' },
];

/** The language the app was started in (set by main.ts). */
export const APP_LANGUAGE = new InjectionToken<Language>('APP_LANGUAGE', {
  providedIn: 'root',
  factory: () => 'en',
});

/** A saved choice wins; otherwise Icelandic if the browser prefers it, else English. */
export function pickLanguage(stored: string | null, browserLanguages: readonly string[]): Language {
  if (stored === 'en' || stored === 'is') {
    return stored;
  }
  return browserLanguages.some((l) => l.toLowerCase().startsWith('is')) ? 'is' : 'en';
}

/** Angular LOCALE_ID for number and date formatting. */
export function localeIdFor(language: Language): string {
  return language === 'is' ? 'is' : 'en-US';
}
