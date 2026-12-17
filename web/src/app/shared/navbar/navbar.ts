import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { AuthService } from '../../auth/auth.service';
import { WeightService } from '../../weights/weight.service';
import { ColorSchemePreference, ColorSchemeService } from '../color-scheme.service';
import { LANGUAGES, Language } from '../language';
import { LanguageService } from '../language.service';
import { routinesText } from '../../routines/routines.lang';
import { sharedText } from '../shared.lang';

const SCHEME_OPTIONS: readonly { value: ColorSchemePreference; label: string; icon: string }[] = [
  { value: 'system', label: sharedText.schemeSystem, icon: 'brightness_auto' },
  { value: 'light', label: sharedText.schemeLight, icon: 'light_mode' },
  { value: 'dark', label: sharedText.schemeDark, icon: 'dark_mode' },
];

@Component({
  selector: 'app-navbar',
  imports: [
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatToolbarModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {
  private readonly auth = inject(AuthService);
  private readonly weights = inject(WeightService);
  private readonly router = inject(Router);
  private readonly colorScheme = inject(ColorSchemeService);
  private readonly languageService = inject(LanguageService);

  protected readonly text = sharedText;
  protected readonly routineText = routinesText;
  protected readonly schemeOptions = SCHEME_OPTIONS;
  protected readonly languages = LANGUAGES;
  protected readonly language = this.languageService.current;
  protected readonly scheme = this.colorScheme.preference;
  protected readonly loggedIn = this.auth.isLoggedIn;
  protected readonly profileLabel = computed(
    () => this.auth.user()?.userName || sharedText.navProfile,
  );

  protected setScheme(preference: ColorSchemePreference): void {
    this.colorScheme.setPreference(preference);
  }

  protected setLanguage(language: Language): void {
    this.languageService.setLanguage(language);
  }

  protected logout(): void {
    this.auth.logout().subscribe(() => {
      this.weights.reset();
      void this.router.navigate(['/login']);
    });
  }
}
