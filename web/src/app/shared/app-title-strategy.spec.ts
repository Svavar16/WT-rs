import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { AppTitleStrategy } from './app-title-strategy';
import { sharedText } from './shared.lang';

@Component({ template: '' })
class Blank {}

describe('AppTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'list', title: 'My weigh-ins', component: Blank },
          { path: 'untitled', component: Blank },
        ]),
        { provide: TitleStrategy, useClass: AppTitleStrategy },
      ],
    });
  });

  const titleAfter = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    return TestBed.inject(Title).getTitle();
  };

  it('puts the page title before the app name', async () => {
    expect(await titleAfter('/list')).toBe(`My weigh-ins · ${sharedText.appName}`);
  });

  it('shows just the app name on a page without a title', async () => {
    expect(await titleAfter('/untitled')).toBe(sharedText.appName);
  });
});
