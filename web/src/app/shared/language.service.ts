import { DOCUMENT, Injectable, inject } from '@angular/core';
import { APP_LANGUAGE, LANGUAGE_STORAGE_KEY, Language } from './language';

/** The UI language. Translations are applied at startup, so switching saves the choice and reloads. */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);

  public readonly current: Language = inject(APP_LANGUAGE);

  public setLanguage(language: Language): void {
    if (language === this.current) {
      return;
    }
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    this.reload();
  }

  /** Reloads the page; separate so tests can replace it. */
  public reload(): void {
    this.document.location.reload();
  }
}
