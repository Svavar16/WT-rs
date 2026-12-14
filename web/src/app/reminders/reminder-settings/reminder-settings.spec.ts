import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { NotifyService } from '../../shared/notify.service';
import { ReminderAvailability, ReminderService } from '../reminder.service';
import { remindersText } from '../reminders.lang';
import { ReminderSettings } from './reminder-settings';

describe('ReminderSettings', () => {
  const notify = { success: vi.fn(), error: vi.fn() };

  async function render(availability: ReminderAvailability, enable = vi.fn(() => of(undefined))) {
    TestBed.configureTestingModule({
      imports: [ReminderSettings],
      providers: [
        { provide: NotifyService, useValue: notify },
        {
          provide: ReminderService,
          useValue: {
            enabled: signal(false),
            availability: signal(availability),
            enable,
            disable: vi.fn(() => of(undefined)),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReminderSettings);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>('[data-action="toggle-reminder"] button');
    if (!button) throw new Error('no toggle');
    return { el, button, fixture };
  }

  beforeEach(() => {
    notify.success.mockReset();
    notify.error.mockReset();
  });

  it('turns the reminder on', async () => {
    const enable = vi.fn(() => of(undefined));
    const { button } = await render('available', enable);
    expect(button.disabled).toBe(false);
    button.click();
    expect(enable).toHaveBeenCalled();
    expect(notify.success).toHaveBeenCalledWith(remindersText.enabled);
  });

  it('explains why it is off on iPhone outside the app', async () => {
    const { el, button } = await render('install-first');
    expect(button.disabled).toBe(true);
    expect(el.textContent).toContain(remindersText.installFirst);
  });

  it('flips the switch back when turning on fails', async () => {
    const { button, fixture } = await render(
      'available',
      vi.fn(() => throwError(() => new Error('denied'))),
    );
    button.click();
    await fixture.whenStable();
    expect(notify.error).toHaveBeenCalled();
    expect(button.getAttribute('aria-checked')).toBe('false');
  });
});
