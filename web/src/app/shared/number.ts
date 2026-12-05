import { NumberSymbol, getLocaleNumberSymbol } from '@angular/common';
import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Parses user-typed decimals, accepting a comma as the separator. Blank or invalid text gives `null`. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(normalized)) {
    return null;
  }
  return Number(normalized);
}

/** Form validator: blank passes, otherwise the text must parse with `parseDecimal`. */
export function decimalValidator(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value.trim();
  return value === '' || parseDecimal(value) !== null ? null : { decimal: true };
}

/** Form validator: blank or unparsable passes (other validators report those), otherwise `min <= value <= max`. */
export function decimalRangeValidator(min: number, max: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const value = parseDecimal(control.value);
    return value === null || (value >= min && value <= max) ? null : { range: { min, max } };
  };
}

/** A number as text for an input, with the locale's decimal separator ("1,84" in Icelandic). Exact: no rounding or grouping. */
export function formatDecimalInput(value: number, locale: string): string {
  return String(value).replace('.', getLocaleNumberSymbol(locale, NumberSymbol.Decimal));
}
