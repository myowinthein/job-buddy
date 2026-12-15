// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SalarySection } from './SalarySection';
import { ToastProvider } from '@/src/components/ui/Toast';
import type { Profile } from '@/src/types/profile';
import '@/src/testing/scrollIntoViewStub';

afterEach(cleanup);

function renderSection(profile: Partial<Profile>, onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <ToastProvider>
      <SalarySection profile={profile} onSave={onSave} />
    </ToastProvider>,
  );
  return { onSave };
}

it('loads saved expected salaries collapsed with a precise amount, currency and period', () => {
  renderSection({ salary: { expected: [{ amount: 1250.75, currency: 'USD', period: 'annual' }] } });
  expect(screen.getByText('USD 1,250.75')).toBeTruthy();
  expect(screen.getByText('per year')).toBeTruthy();
  expect(screen.queryByPlaceholderText('100000')).toBeNull();
  fireEvent.click(document.querySelector<HTMLButtonElement>('[data-entry-toggle][aria-expanded="false"]')!);
  expect((screen.getByPlaceholderText('100000') as HTMLInputElement).value).toBe('1250.75');
});

it('searches by shared currency, suggests it on an empty row, and preserves an explicit currency', () => {
  const { onSave } = renderSection({
    salary: { current: { amount: 5000, currency: 'USD', period: 'monthly' }, expected: [] },
  });
  const chooseCountry = (label: string, name: string) => {
    fireEvent.click(screen.getByLabelText(label, { selector: 'button' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Search country or currency…' }), {
      target: { value: 'EUR' },
    });
    expect(screen.getByRole('option', { name: /France\s*,\s*EUR/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: new RegExp(`^${name}\\s*,\\s*EUR$`) }));
  };
  chooseCountry('Target country (optional)', 'Germany');
  expect(document.getElementById('field-expected-0-country')?.textContent).toContain('Germany');
  expect(document.getElementById('field-expected-0-currency')?.textContent).toContain('EUR');
  fireEvent.change(screen.getByPlaceholderText('100000'), { target: { value: '65000' } });
  chooseCountry('Job country (optional)', 'Netherlands');
  expect(document.getElementById('field-currentCurrency')?.textContent).toContain('USD');
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).toHaveBeenLastCalledWith({
    salary: {
      current: { amount: 5000, currency: 'USD', country: 'NL', period: 'monthly' },
      expected: [{ amount: 65000, currency: 'EUR', country: 'DE', period: 'monthly' }],
    },
  });
});

it('lets a saved country be cleared while keeping the pay and currency', () => {
  const { onSave } = renderSection({
    salary: { current: { amount: 5000, currency: 'EUR', country: 'DE', period: 'monthly' }, expected: [] },
  });
  fireEvent.click(screen.getByLabelText('Job country (optional)', { selector: 'button' }));
  fireEvent.click(screen.getByRole('option', { name: 'No country specified' }));
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).toHaveBeenLastCalledWith({
    salary: { current: { amount: 5000, currency: 'EUR', country: undefined, period: 'monthly' }, expected: [] },
  });
});

it('lists both currencies for a country with multiple options and lets the user choose', () => {
  renderSection({});
  fireEvent.click(screen.getByLabelText('Target country (optional)', { selector: 'button' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search country or currency…' }), {
    target: { value: 'Panama' },
  });
  fireEvent.click(screen.getByRole('option', { name: /Panama\s*,\s*PAB \/ USD/ }));
  expect(document.getElementById('field-expected-0-currency')?.textContent)
    .toContain('Select currency');
});

describe('SalarySection — current-salary country migration (initCurrentCountry)', () => {
  it('passes an already-ISO country code through unchanged on save', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({ current: expect.objectContaining({ country: 'TH' }) }),
    });
  });

  it('normalizes a legacy full country name to its ISO code', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'Thailand', period: 'monthly' },
        expected: [],
      },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({ current: expect.objectContaining({ country: 'TH' }) }),
    });
  });

  it('keeps country optional when loading an existing currency-only entry', () => {
    const { onSave } = renderSection({
      salary: { current: { amount: 5000, currency: 'THB', period: 'monthly' }, expected: [] },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({
        current: expect.objectContaining({ currency: 'THB', country: undefined }),
      }),
    });
  });

  it('preserves a shared currency without requiring a country', () => {
    // USD maps to many countries — deliberately not auto-resolved.
    const { onSave } = renderSection({
      salary: { current: { amount: 5000, currency: 'USD', period: 'monthly' }, expected: [] },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({
        current: expect.objectContaining({ currency: 'USD', country: undefined }),
      }),
    });
  });
});

describe('SalarySection — expected-salary rows', () => {
  it('drops a fully-empty expected row from the save payload', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({ expected: [] }),
    });
  });

  it('preserves a stored expected currency without inferring a country', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [{ amount: 6000, currency: 'THB', period: 'annual' }],
      },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({
        expected: [
          expect.objectContaining({
            country: undefined,
            currency: 'THB',
            amount: 6000,
            period: 'annual',
          }),
        ],
      }),
    });
  });

  it('requires currency for a populated amount', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });
    // Type an amount into the (initially empty) expected row without picking a country.
    const amountInputs = screen.getAllByPlaceholderText('100000');
    fireEvent.change(amountInputs[0], { target: { value: '7000' } });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Choose a currency', { selector: 'p' })).toBeTruthy();
  });

  it('rejects a negative expected-salary amount', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [{ amount: 6000, currency: 'THB', country: 'TH', period: 'annual' }],
      },
    });
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-entry-toggle][aria-expanded="false"]')!);
    const amountInputs = screen.getAllByPlaceholderText('100000');
    fireEvent.change(amountInputs[0], { target: { value: '-500' } });
    expect(screen.getByText('Enter a valid amount', { selector: 'p' })).toBeTruthy();

    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('changing the period select of one expected row does not affect a different row', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [
          { amount: 6000, currency: 'THB', country: 'TH', period: 'monthly' },
          { amount: 8000, currency: 'USD', country: 'US', period: 'monthly' },
        ],
      },
    });

    // Expected rows appear first; the current-salary period follows.
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-entry-toggle][aria-expanded="false"]')))
      fireEvent.click(button);
    const periodSelects = screen.getAllByDisplayValue('Monthly');
    fireEvent.change(periodSelects[1], { target: { value: 'annual' } });
    fireEvent.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({
        expected: [
          expect.objectContaining({ country: 'TH', amount: 6000, period: 'monthly' }),
          expect.objectContaining({ country: 'US', amount: 8000, period: 'annual' }),
        ],
      }),
    });
  });
});

describe('SalarySection — currency selection', () => {
  it('saves a selected currency without requiring a country control', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });

    expect(screen.queryByText('Country')).toBeNull();
    fireEvent.click(document.getElementById('field-currentCurrency')!);
    fireEvent.change(screen.getByPlaceholderText('Search by code or name…'), { target: { value: 'SGD' } });
    fireEvent.click(screen.getByRole('option', { name: /SGD/ }));

    fireEvent.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith({
      salary: expect.objectContaining({
        current: expect.objectContaining({ country: 'TH', currency: 'SGD' }),
      }),
    });
  });
});

describe('SalarySection — invalid current-salary amount', () => {
  it('blocks save for a negative current-salary amount', () => {
    const { onSave } = renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });
    fireEvent.change(document.getElementById('field-currentAmount')!, {
      target: { value: '-100' },
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('clears the error once the amount becomes valid', () => {
    renderSection({
      salary: {
        current: { amount: 5000, currency: 'THB', country: 'TH', period: 'monthly' },
        expected: [],
      },
    });
    const input = document.getElementById('field-currentAmount')!;
    fireEvent.change(input, { target: { value: '-100' } });
    expect(screen.getByText('Enter a valid amount')).toBeTruthy();
    fireEvent.change(input, { target: { value: '6000' } });
    expect(screen.queryByText('Enter a valid amount')).toBeNull();
  });
});
