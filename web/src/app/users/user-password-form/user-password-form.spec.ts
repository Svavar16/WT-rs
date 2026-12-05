import { FormControl, FormGroup } from '@angular/forms';
import { passwordsMatch } from './user-password-form';

describe('passwordsMatch', () => {
  const group = (newPassword: string, confirmPassword: string) =>
    new FormGroup({
      newPassword: new FormControl(newPassword),
      confirmPassword: new FormControl(confirmPassword),
    });

  it('passes when the two new passwords are equal', () => {
    expect(passwordsMatch(group('longenough', 'longenough'))).toBeNull();
  });

  it('flags a mismatch', () => {
    expect(passwordsMatch(group('longenough', 'longenougH'))).toEqual({ mismatch: true });
  });
});
