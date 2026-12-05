import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from './api-error';

describe('apiErrorMessage', () => {
  it('reads the server error message', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: { error: 'Email already registered' },
    });
    expect(apiErrorMessage(err, 'fallback')).toBe('Email already registered');
  });

  it('falls back when the body has no message', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 500 }), 'fallback')).toBe('fallback');
    expect(apiErrorMessage(new Error('x'), 'fallback')).toBe('fallback');
  });
});
