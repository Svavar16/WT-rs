import { LOCALE_ID } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { APP_LANGUAGE, Language, localeIdFor } from './app/shared/language';

// Loaded by main.ts only after translations are in place: every $localize string in the app
// is evaluated when its module first loads, so nothing here may be imported earlier.
export function bootstrap(language: Language) {
  return bootstrapApplication(App, {
    ...appConfig,
    providers: [
      ...appConfig.providers,
      { provide: LOCALE_ID, useValue: localeIdFor(language) },
      { provide: APP_LANGUAGE, useValue: language },
    ],
  });
}
