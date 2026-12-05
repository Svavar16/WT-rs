import { TestBed } from '@angular/core/testing';
import { LANGUAGE_STORAGE_KEY, localeIdFor, pickLanguage } from './language';
import { LanguageService } from './language.service';

describe('pickLanguage', () => {
  it('uses a saved choice first', () => {
    expect(pickLanguage('en', ['is-IS'])).toBe('en');
    expect(pickLanguage('is', ['en-US'])).toBe('is');
  });

  it('falls back to the browser, then English', () => {
    expect(pickLanguage(null, ['is-IS', 'en'])).toBe('is');
    expect(pickLanguage(null, ['de', 'IS'])).toBe('is');
    expect(pickLanguage(null, ['en-GB'])).toBe('en');
    expect(pickLanguage('klingon', [])).toBe('en');
  });

  it('maps to Angular locales', () => {
    expect(localeIdFor('is')).toBe('is');
    expect(localeIdFor('en')).toBe('en-US');
  });
});

describe('LanguageService', () => {
  beforeEach(() => localStorage.clear());

  it('saves the choice and reloads into it', () => {
    const service = TestBed.inject(LanguageService);
    const reload = vi.spyOn(service, 'reload').mockImplementation(() => undefined);
    service.setLanguage('is');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('is');
    expect(reload).toHaveBeenCalled();
  });

  it('does nothing when the language is already active', () => {
    const service = TestBed.inject(LanguageService);
    const reload = vi.spyOn(service, 'reload').mockImplementation(() => undefined);
    service.setLanguage('en');
    expect(reload).not.toHaveBeenCalled();
  });
});
