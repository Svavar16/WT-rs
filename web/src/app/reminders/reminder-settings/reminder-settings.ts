import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { NotifyService } from '../../shared/notify.service';
import { ReminderService } from '../reminder.service';
import { remindersText } from '../reminders.lang';

@Component({
  selector: 'app-reminder-settings',
  imports: [MatCardModule, MatSlideToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-card appearance="outlined" class="form-card">
      <mat-card-header>
        <mat-card-title>{{ text.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content class="stack">
        <p>{{ text.description }}</p>
        <mat-slide-toggle
          data-action="toggle-reminder"
          [checked]="reminders.enabled()"
          [disabled]="busy() || reminders.availability() !== 'available'"
          (change)="toggle($event)"
          >{{ text.toggle }}</mat-slide-toggle
        >
        @if (hint(); as hint) {
          <p class="hint">{{ hint }}</p>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    p {
      margin: 0;
    }
    .hint {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
  `,
})
export class ReminderSettings {
  protected readonly reminders = inject(ReminderService);
  private readonly notify = inject(NotifyService);

  protected readonly text = remindersText;
  protected readonly busy = signal(false);
  protected readonly hint = computed(() => {
    switch (this.reminders.availability()) {
      case 'install-first':
        return remindersText.installFirst;
      case 'unsupported':
        return remindersText.unsupported;
      case 'blocked':
        return remindersText.blocked;
      case 'available':
        return '';
    }
  });

  protected toggle(event: MatSlideToggleChange): void {
    const on = event.checked;
    this.busy.set(true);
    (on ? this.reminders.enable() : this.reminders.disable()).subscribe({
      next: () => {
        this.busy.set(false);
        this.notify.success(on ? remindersText.enabled : remindersText.disabled);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        // Put the switch back to the real state.
        event.source.checked = this.reminders.enabled();
        this.notify.error(err, remindersText.failed);
      },
    });
  }
}
