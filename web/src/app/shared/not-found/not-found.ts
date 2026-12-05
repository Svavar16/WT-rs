import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { sharedText } from '../shared.lang';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="centered">
      <h1>{{ text.notFoundTitle }}</h1>
      <p>{{ text.notFoundText }}</p>
      <a matButton="outlined" routerLink="/">{{ text.notFoundHome }}</a>
    </section>
  `,
})
export class NotFound {
  protected readonly text = sharedText;
}
