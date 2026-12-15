// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SalaryCountrySelect, type SalaryMarket } from './SalaryCountrySelect';
import '@/src/testing/scrollIntoViewStub';

afterEach(cleanup);

function renderSelect(value: SalaryMarket = { country: '', currency: '' }) {
  const onChange = vi.fn();
  render(<SalaryCountrySelect value={value} onChange={onChange} />);
  return onChange;
}

function search(value: string) {
  fireEvent.click(screen.getByRole('button'));
  fireEvent.change(screen.getByPlaceholderText('Search country or currency…'), {
    target: { value },
  });
}

it('shows the country placeholder when no salary market has been chosen', () => {
  renderSelect();
  expect(screen.getByText('Select country…')).toBeTruthy();
});

it('shows a legacy currency-only choice using its name and code', () => {
  renderSelect({ country: '', currency: 'THB' });
  expect(screen.getByText('Thai Baht')).toBeTruthy();
  expect(screen.getByText('THB')).toBeTruthy();
});

it.each(['THB', 'Thai Baht'])('searches for a currency-only choice by %s', (query) => {
  const onChange = renderSelect();
  search(query);
  fireEvent.click(screen.getByRole('option', { name: /Thai Baht.*currency only.*THB/ }));
  expect(onChange).toHaveBeenCalledWith({ country: '', currency: 'THB' });
});

it('reports an empty search result', () => {
  renderSelect();
  search('zzzznomatch');
  expect(screen.getByText('No countries or currencies found.')).toBeTruthy();
});
