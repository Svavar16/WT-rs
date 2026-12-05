import { registerLocaleData } from '@angular/common';
import { loadTranslations } from '@angular/localize';
import { LANGUAGE_STORAGE_KEY, pickLanguage } from './app/shared/language';

/** Picks the language, loads its translations, then boots the app (see bootstrap.ts for why it's split). */
async function start(): Promise<void> {
  const language = pickLanguage(readStoredLanguage(), navigator.languages);
  if (language === 'is') {
    const [messages, locale] = await Promise.all([
      import('./locale/messages.is.json'),
      import('@angular/common/locales/is'),
    ]);
    loadTranslations(messages.default.translations);
    registerLocaleData(locale.default);
  }
  document.documentElement.lang = language;
  const { bootstrap } = await import('./bootstrap');
  await bootstrap(language);
}

function readStoredLanguage(): string | null {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

start().catch((err: unknown) => console.error(err));
