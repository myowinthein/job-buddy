import { describe, it, expect } from 'vitest';
import { findCurrency } from './currencies';
import { COUNTRIES } from './countries';
import { countryCurrencyCodes } from './countryCurrencies';

describe('findCurrency', () => {
  it('finds a currency by ISO 4217 code', () => {
    const c = findCurrency('USD');
    expect(c?.code).toBe('USD');
    expect(c?.name).toBe('US Dollar');
  });

  it('is case-insensitive', () => {
    expect(findCurrency('usd')?.code).toBe('USD');
    expect(findCurrency('Gbp')?.code).toBe('GBP');
  });

  it('returns undefined for an unknown code', () => {
    expect(findCurrency('XYZ')).toBeUndefined();
  });
});

it('includes supported currency choices for every salary country', () => {
  for (const { code } of COUNTRIES) {
    const codes = countryCurrencyCodes(code);
    expect(codes.length, code).toBeGreaterThan(0);
    for (const currency of codes) expect(findCurrency(currency)?.code).toBe(currency);
  }
  expect(countryCurrencyCodes('DE')).toEqual(['EUR']);
  expect(countryCurrencyCodes('NL')).toEqual(['EUR']);
  expect(countryCurrencyCodes('PA')).toEqual(['PAB', 'USD']);
});
