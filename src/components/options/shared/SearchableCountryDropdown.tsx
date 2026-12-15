import { feedback } from '@/src/ui/feedback';
import { COUNTRIES, getFlag, findCountryByNameOrCode } from '@/src/data/countries';
import type { Country } from '@/src/data/countries';
import { countryCurrencyCodes } from '@/src/data/countryCurrencies';
import { Check } from 'lucide-react';
import { useId } from 'react';
import { useSearchableDropdown } from './useSearchableDropdown';
import { SearchableDropdown } from './SearchableDropdown';

interface Props {
  value: string;
  onChange: (code: string) => void;
  error?: string;
  placeholder?: string;
  id?: string;
  showCurrencies?: boolean;
}

const salaryCountries: Country[] = [
  { code: '', name: 'No country specified', callingCode: '' },
  ...COUNTRIES,
];

export function SearchableCountryDropdown({
  value, onChange, error, placeholder = 'Select country…', id, showCurrencies = false,
}: Props) {
  const selected = value ? findCountryByNameOrCode(value) : undefined;
  const countries = showCurrencies ? salaryCountries : COUNTRIES;
  const selectedCode = selected?.code ?? value;
  const selectionId = useId();
  const selectedCurrencies = countryCurrencyCodes(selectedCode).join(' / ');

  const dropdown = useSearchableDropdown<Country>({
    filter: (search) => {
      const query = search.trim().toLowerCase();
      if (!showCurrencies)
        return countries.filter(({ name, code }) =>
          name.toLowerCase().includes(query) || code.toLowerCase().includes(query),
        );
      const terms = query.split(/\s+/);
      return countries.filter(({ name, code }) => {
        const currencies = countryCurrencyCodes(code).join(' ');
        const searchable = `${name} ${code} ${currencies}`.toLowerCase();
        return terms.every((term) => searchable.includes(term));
      });
    },
    onSelect: (c) => onChange(c.code),
    findOpenIndex: () => countries.findIndex((c) => c.code === selectedCode),
  });

  const borderCls = error
    ? 'border-red-600 dark:border-red-400 focus:ring-red-500'
    : 'border-gray-500 dark:border-gray-400 focus:ring-blue-500';

  return (
    <SearchableDropdown
      dropdown={dropdown}
      minPanelWidth={240}
      searchPlaceholder={showCurrencies ? 'Search country or currency…' : feedback.countrySearchPlaceholder}
      emptyText={feedback.noCountriesFound}
      getKey={(c) => c.code}
      isSelected={(c) => c.code === selectedCode}
      renderRow={(c) => (
        <>
          {c.code && <span aria-hidden="true" className="shrink-0 text-base">{getFlag(c.code)}</span>}
          {!showCurrencies && (
            <span className="shrink-0 w-8 text-xs text-gray-500 dark:text-gray-400 font-mono uppercase">{c.code}</span>
          )}
          <span className="flex-1 truncate">{c.name}</span>
          {showCurrencies && (
            <>
              <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400 font-mono">
                {c.code && <span className="sr-only">, </span>}
                {countryCurrencyCodes(c.code).join(' / ')}
              </span>
              <Check aria-hidden="true" className={`size-4 shrink-0 ${c.code === selectedCode ? '' : 'invisible'}`} />
            </>
          )}
        </>
      )}
      trigger={
        <button
          id={id}
          type="button"
          onClick={dropdown.toggle}
          className={`w-full px-3 py-2 border ${borderCls} rounded-lg text-sm text-left bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 flex items-center gap-2 min-h-[38px]`}
          aria-haspopup="listbox"
          aria-expanded={dropdown.open}
          aria-describedby={showCurrencies ? selectionId : undefined}
        >
          {selected ? (
            <>
              <span aria-hidden="true" className="shrink-0">{getFlag(selected.code)}</span>
              <span className="flex-1 truncate text-gray-900 dark:text-gray-100">
                {selected.name}
              </span>
              {showCurrencies && (
                <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400 font-mono">
                  {selectedCurrencies}
                </span>
              )}
            </>
          ) : (
            <span className="flex-1 text-gray-500 dark:text-gray-400">{value || placeholder}</span>
          )}
          {showCurrencies && (
            <span className="sr-only" id={selectionId}>
              {selected ? `${selected.name}, ${selectedCurrencies}` : 'No country specified'}
            </span>
          )}
          <span className="text-gray-500 dark:text-gray-400 text-xs shrink-0">▾</span>
        </button>
      }
    />
  );
}
