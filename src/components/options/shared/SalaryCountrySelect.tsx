import { COUNTRIES, countryName, getFlag } from '@/src/data/countries';
import { countryCurrencyCodes } from '@/src/data/countryCurrencies';
import { CURRENCIES, findCurrency } from '@/src/data/currencies';
import { Check } from 'lucide-react';
import { useId, useMemo } from 'react';
import { fieldCls } from './fieldCls';
import { SearchableDropdown } from './SearchableDropdown';
import { useSearchableDropdown } from './useSearchableDropdown';

export interface SalaryMarket {
  country: string;
  currency: string;
}

type Option = SalaryMarket & { label: string; currencyName: string };

const options: Option[] = [
  ...COUNTRIES.flatMap(({ code, name }) =>
    countryCurrencyCodes(code).map((currency) => ({
      country: code,
      currency,
      label: name,
      currencyName: findCurrency(currency)?.name ?? '',
    })),
  ),
  ...CURRENCIES.map(({ code, name }) => ({
    country: '',
    currency: code,
    label: name,
    currencyName: name,
  })),
];
const optionKey = ({ country, currency }: SalaryMarket) => `${country}:${currency}`;

interface Props {
  value: SalaryMarket;
  onChange: (value: SalaryMarket) => void;
  error?: string;
  id?: string;
}

export function SalaryCountrySelect({ value, onChange, error, id }: Props) {
  const key = optionKey(value);
  const descriptionId = useId();
  const { country, currency } = value;
  const choices = useMemo(() => {
    if (!currency || options.some((option) => option.country === country && option.currency === currency))
      return options;
    // Keep a previously saved pay currency selectable even if it differs from the current list.
    const currencyName = findCurrency(currency)?.name ?? currency;
    return [{ country, currency, label: country ? countryName(country) : currencyName, currencyName }, ...options];
  }, [country, currency]);
  const selected = choices.find((option) => optionKey(option) === key);
  const dropdown = useSearchableDropdown<Option>({
    filter: (search) => {
      const query = search.trim().toLowerCase();
      const terms = query.split(/\s+/);
      const matches = choices.filter(({ country, currency, label, currencyName }) => {
        const text = `${label} ${country} ${currency} ${currencyName} ${country ? '' : 'currency only'}`.toLowerCase();
        return terms.every((term) => text.includes(term));
      });
      // An exact currency search also gives a quick way to save pay without a country.
      const exactCurrency = matches.findIndex((option) =>
        !option.country && [option.currency.toLowerCase(), option.currencyName.toLowerCase()].includes(query),
      );
      if (exactCurrency > 0) matches.unshift(...matches.splice(exactCurrency, 1));
      return matches;
    },
    onSelect: ({ country, currency }) => onChange({ country, currency }),
    findOpenIndex: () => choices.findIndex((option) => optionKey(option) === key),
  });

  return (
    <SearchableDropdown
      dropdown={dropdown}
      minPanelWidth={280}
      searchPlaceholder="Search country or currency…"
      emptyText="No countries or currencies found."
      getKey={optionKey}
      isSelected={(option) => optionKey(option) === key}
      renderRow={(option) => (
        <>
          <span aria-hidden="true" className="w-5 shrink-0 text-base">
            {option.country && getFlag(option.country)}
          </span>
          <span className="flex-1 truncate">
            {option.label}
            {!option.country && <span className="text-gray-500 dark:text-gray-400"> (currency only)</span>}
          </span>
          <span className="shrink-0 font-mono text-xs text-gray-500 dark:text-gray-400">
            <span className="sr-only">, </span>{option.currency}
          </span>
          <Check aria-hidden="true" className={`size-4 shrink-0 ${optionKey(option) === key ? '' : 'invisible'}`} />
        </>
      )}
      trigger={
        <button
          id={id}
          type="button"
          className={`${fieldCls(error)} flex min-h-[38px] items-center gap-2 text-left`}
          onClick={dropdown.toggle}
          aria-haspopup="listbox"
          aria-expanded={dropdown.open}
          aria-invalid={error ? true : undefined}
          aria-describedby={selected ? descriptionId : undefined}
        >
          {selected ? (
            <>
              {selected.country && (
                <span aria-hidden="true" className="shrink-0">{getFlag(selected.country)}</span>
              )}
              <span className="flex-1 truncate">{selected.label}</span>
              <span className="shrink-0 font-mono text-xs text-gray-500 dark:text-gray-400">
                {selected.currency}
              </span>
              <span id={descriptionId} className="sr-only">
                {selected.label}, {selected.currency}
              </span>
            </>
          ) : (
            <span className="flex-1 truncate text-gray-500 dark:text-gray-400">Select country…</span>
          )}
          <span aria-hidden="true" className="shrink-0 text-xs text-gray-500 dark:text-gray-400">▾</span>
        </button>
      }
    />
  );
}
