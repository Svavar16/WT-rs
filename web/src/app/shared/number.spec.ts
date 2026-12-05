import { FormControl } from '@angular/forms';
import { registerLocaleData } from '@angular/common';
import localeIs from '@angular/common/locales/is';
import {
  decimalRangeValidator,
  decimalValidator,
  formatDecimalInput,
  parseDecimal,
} from './number';

registerLocaleData(localeIs);

describe('parseDecimal', () => {
  it('parses dot and comma decimals', () => {
    expect(parseDecimal('82.5')).toBe(82.5);
    expect(parseDecimal('82,5')).toBe(82.5);
    expect(parseDecimal(' 90 ')).toBe(90);
  });

  it('returns null for blank or invalid text', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('   ')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('1.2.3')).toBeNull();
    expect(parseDecimal('.')).toBeNull();
  });
});

describe('decimalValidator', () => {
  it('accepts blank (leave that to Validators.required) and numbers', () => {
    expect(decimalValidator(new FormControl('', { nonNullable: true }))).toBeNull();
    expect(decimalValidator(new FormControl('1,85', { nonNullable: true }))).toBeNull();
  });

  it('rejects non-numbers', () => {
    expect(decimalValidator(new FormControl('x', { nonNullable: true }))).toEqual({
      decimal: true,
    });
  });
});

describe('decimalRangeValidator', () => {
  const inRange = decimalRangeValidator(20, 500);
  const control = (v: string) => new FormControl(v, { nonNullable: true });

  it('checks the parsed value against the bounds', () => {
    expect(inRange(control('20'))).toBeNull();
    expect(inRange(control('500,0'))).toBeNull();
    expect(inRange(control('19.9'))).toEqual({ range: { min: 20, max: 500 } });
  });

  it('ignores blank and invalid text', () => {
    expect(inRange(control(''))).toBeNull();
    expect(inRange(control('x'))).toBeNull();
  });
});

describe('formatDecimalInput', () => {
  it("uses the language's decimal separator without rounding or grouping", () => {
    expect(formatDecimalInput(1.84, 'en-US')).toBe('1.84');
    expect(formatDecimalInput(1.84, 'is')).toBe('1,84');
    expect(formatDecimalInput(88.375, 'is')).toBe('88,375');
    expect(formatDecimalInput(85, 'is')).toBe('85');
  });

  it('round-trips through parseDecimal', () => {
    expect(parseDecimal(formatDecimalInput(91.25, 'is'))).toBe(91.25);
  });
});
