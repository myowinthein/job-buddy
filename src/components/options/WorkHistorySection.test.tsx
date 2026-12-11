// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { WorkHistorySection } from './WorkHistorySection';
import { ToastProvider } from '@/src/components/ui/Toast';
import type { Profile, WorkHistoryEntry } from '@/src/types/profile';
import '@/src/testing/scrollIntoViewStub';

afterEach(cleanup);

function renderSection(profile: Partial<Profile>, onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <ToastProvider>
      <WorkHistorySection profile={{ professional: { noticePeriod: { immediate: true } }, ...profile }} onSave={onSave} />
    </ToastProvider>,
  );
  return { onSave };
}

it('keeps the Current badge visible on a collapsed role and updates it with current status', () => {
  renderSection({ workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }] });
  expect(screen.getByText('Current')).toBeTruthy();
  expect(screen.queryByText(/\(Active\)/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Acme: Engineer/ }));
  fireEvent.click(screen.getByLabelText('I currently work here'));
  expect(screen.queryByText('Current')).toBeNull();
});

it('orders saved roles by recency and moves a new current role only after a successful save', async () => {
  const workHistory: WorkHistoryEntry[] = [
    { company: 'Earlier', title: 'Engineer', startDate: '2018-04', endDate: '2020-06', isCurrent: false },
    { company: 'Ongoing', title: 'Engineer', startDate: '2021-05', isCurrent: true },
    { company: 'Later', title: 'Engineer', startDate: '2024-08', endDate: '2025-01', isCurrent: false },
  ];
  const onSave = vi.fn().mockRejectedValueOnce(new Error('Save failed')).mockResolvedValue(undefined);
  renderSection({ workHistory }, onSave);

  const roles = () => screen.getAllByRole('button', { name: /: Engineer/ });
  const role = (company: string) => screen.getByRole('button', { name: new RegExp(`^${company}: Engineer`) });
  const savedOrder = ['Ongoing', 'Later', 'Earlier'].map(role);
  expect(roles()).toEqual(savedOrder);

  fireEvent.click(screen.getByRole('button', { name: '+ Add Entry' }));
  fireEvent.change(screen.getByPlaceholderText('Acme Inc.'), { target: { value: 'New role' } });
  fireEvent.change(screen.getByPlaceholderText('Senior Software Engineer'), { target: { value: 'Engineer' } });
  const startDate = within(screen.getByRole('group', { name: /^Start Date/ }));
  fireEvent.change(startDate.getByLabelText('Year'), { target: { value: '2026' } });
  fireEvent.change(startDate.getByLabelText('Month'), { target: { value: '06' } });
  fireEvent.click(screen.getByLabelText('I currently work here'));
  const newRole = role('New role');
  expect(roles()).toEqual([...savedOrder, newRole]);

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Could not save your changes. Try again.');
  expect(roles()).toEqual([...savedOrder, newRole]);

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(roles()).toEqual([newRole, ...savedOrder]));
  expect(newRole.getAttribute('aria-expanded')).toBe('true');
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({
    workHistory: [
      ...workHistory.map((entry) => expect.objectContaining(entry)),
      expect.objectContaining({ company: 'New role', startDate: '2026-06', isCurrent: true }),
    ],
  }));
});

it('keeps an over-limit summary intact and rejects saving until it is shortened', async () => {
  const { onSave } = renderSection({});
  const summary = screen.getByPlaceholderText('A brief overview of your background and key strengths...');
  expect(summary.hasAttribute('maxlength')).toBe(false);
  const value = '😀'.repeat(1001);
  fireEvent.change(summary, { target: { value } });
  fireEvent.click(screen.getByText('Save'));
  expect((summary as HTMLTextAreaElement).value).toBe(value);
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Use 2000 characters or fewer')).toBeTruthy();
  fireEvent.change(summary, { target: { value: 'A shorter summary.' } });
  expect(screen.queryByText('Use 2000 characters or fewer')).toBeNull();
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
});

describe('WorkHistorySection — initRow location backward-compat loader', () => {
  it('migrates a legacy plain-string location into the city field', () => {
    const { onSave } = renderSection({
      workHistory: [{
        company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true,
        location: 'San Francisco, CA' as unknown as WorkHistoryEntry['location'],
      }],
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      workHistory: [expect.objectContaining({ location: { countryCode: undefined, city: 'San Francisco, CA' } })],
    }));
  });

  it('reads a modern {countryCode, city} location object unchanged', () => {
    const { onSave } = renderSection({
      workHistory: [{
        company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true,
        location: { countryCode: 'US', city: 'Austin' },
      }],
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      workHistory: [expect.objectContaining({ location: { countryCode: 'US', city: 'Austin' } })],
    }));
  });

  it('omits location entirely when neither country nor city is set', () => {
    const { onSave } = renderSection({
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      workHistory: [expect.objectContaining({ location: undefined })],
    }));
  });
});

describe('WorkHistorySection — date validation across the keystroke/blur/save-time paths', () => {
  it('shows a year-range error live while typing, before a month is even chosen (keystroke path)', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('+ Add Entry'));
    const startDate = screen.getByRole('group', { name: /^Start Date/ });
    fireEvent.change(within(startDate).getByLabelText('Year'), { target: { value: '1800' } });
    expect(within(startDate).getByRole('alert').textContent).toMatch(/Year must be between/);
    expect(within(screen.getByRole('group', { name: /^End Date/ })).getByLabelText('Year')).toBeTruthy();
  });

  it('the direct-update path (onChange with a complete date) independently agrees on an out-of-range year', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('+ Add Entry'));
    const yearInputs = screen.getAllByLabelText('Year');
    const monthSelects = screen.getAllByLabelText('Month');
    fireEvent.change(yearInputs[0], { target: { value: '1800' } });
    fireEvent.change(monthSelects[0], { target: { value: '06' } }); // completes "1800-06"
    expect(screen.getByText(/Year must be between/)).toBeTruthy();
  });

  it('requires company, title, and start date once an entry is started', () => {
    const { onSave } = renderSection({ workHistory: [] });
    fireEvent.change(screen.getByPlaceholderText('San Francisco'), { target: { value: 'Austin' } });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a company name')).toBeTruthy();
    expect(screen.getByText('Enter a job title')).toBeTruthy();
    expect(screen.getByText('Enter a start date')).toBeTruthy();
  });

  it('shows a required company-name error on blur even without typing (blur path)', () => {
    renderSection({ workHistory: [] });
    const companyInput = screen.getByPlaceholderText('Acme Inc.');
    fireEvent.blur(companyInput);
    expect(screen.getByText('Enter a company name')).toBeTruthy();
  });

  it('rejects an end date before the start date at save time', () => {
    const { onSave } = renderSection({
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2022-06', isCurrent: false, endDate: '2020-01' }],
    });
    // Saving must reveal errors even though populated entries start collapsed.
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('End date cannot be before start date')).toBeTruthy();
  });

  it('does not require an end date when the entry is marked as currently active', () => {
    const { onSave } = renderSection({
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
    });
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalled();
  });
});

describe('WorkHistorySection — Work Arrangement radio group', () => {
  // Regression coverage for a real bug: native radios only fire `change` when
  // the checked state actually flips (a genuinely new selection) — re-clicking
  // an already-checked radio, or arrow-key navigation onto a new one, both
  // rely on that same `change` event, distinct from `click`. A no-op onChange
  // previously meant a new selection never reached React state unless `click`
  // happened to also fire (which a keyboard-driven change does not). Selecting
  // 'remote' below exercises exactly that onChange path — the fix doesn't
  // distinguish click-driven from keyboard-driven changes, so this covers both.
  it('selects an option (via its change event) and deselects it on a second click of the same option', () => {
    const { onSave } = renderSection({
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Acme: Engineer/ })); // expand the collapsed card
    const remote = screen.getByDisplayValue('remote') as HTMLInputElement;

    fireEvent.click(remote);
    expect(remote.checked).toBe(true);

    fireEvent.click(remote);
    expect(remote.checked).toBe(false);

    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      workHistory: [expect.objectContaining({ arrangement: undefined })],
    }));
  });

  it('switching between two different options keeps only the newly-selected one checked', () => {
    const { onSave } = renderSection({
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Acme: Engineer/ }));
    const remote = screen.getByDisplayValue('remote') as HTMLInputElement;
    const hybrid = screen.getByDisplayValue('hybrid') as HTMLInputElement;

    fireEvent.click(remote);
    fireEvent.click(hybrid);
    expect(remote.checked).toBe(false);
    expect(hybrid.checked).toBe(true);

    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      workHistory: [expect.objectContaining({ arrangement: 'hybrid' })],
    }));
  });
});

describe('WorkHistorySection — Notice Period validation', () => {
  it('requires an explicit availability choice before saving without inventing one', async () => {
    const { onSave } = renderSection({
      professional: {},
      workHistory: [{ company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
    });
    expect((screen.getByLabelText('Available Now') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Available Later') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Select your availability')).toBeTruthy();
    await screen.findByText('Save');
    fireEvent.click(screen.getByText('Available Now'));
    expect(screen.queryByText('Select your availability')).toBeNull();
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      professional: expect.objectContaining({ noticePeriod: expect.objectContaining({ immediate: true }) }),
    }));
  });
  it('shows the duration input only after selecting Available Later', () => {
    renderSection({ workHistory: [] });
    expect(screen.queryByPlaceholderText('3')).toBeNull();
    fireEvent.click(screen.getByText('Available Later'));
    expect(screen.getByPlaceholderText('3')).toBeTruthy();
  });

  it('shows "Enter a duration" when the value is cleared', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('Available Later'));
    const input = screen.getByPlaceholderText('3');
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText('Enter a duration')).toBeTruthy();
  });

  it('shows "Must be at least 1" for zero or negative values', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('Available Later'));
    fireEvent.change(screen.getByPlaceholderText('3'), { target: { value: '0' } });
    expect(screen.getByText('Must be at least 1')).toBeTruthy();
  });

  it('shows the per-unit maximum error when the value exceeds it', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('Available Later'));
    // Default unit is "week" (max 52).
    fireEvent.change(screen.getByPlaceholderText('3'), { target: { value: '53' } });
    expect(screen.getByText('Maximum is 52 weeks')).toBeTruthy();
  });

  it("re-validates against the new unit's max when the unit changes", () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('Available Later'));
    const duration = screen.getByRole('spinbutton', { name: 'Notice period duration' });
    fireEvent.change(duration, { target: { value: '30' } });
    expect(screen.queryByText(/Maximum is/)).toBeNull();

    // Switch to "months" (max 24) — 30 now exceeds it.
    const unitSelect = screen.getByRole('combobox', { name: 'Notice period unit' });
    fireEvent.change(unitSelect, { target: { value: 'month' } });
    const error = screen.getByRole('alert');
    expect(error.textContent).toBe('Maximum is 24 months');
    expect(duration.getAttribute('aria-invalid')).toBe('true');
    expect(duration.getAttribute('aria-describedby')).toBe(error.id);
    fireEvent.change(duration, { target: { value: '2' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(duration.getAttribute('aria-invalid')).toBe('false');
    expect(duration.getAttribute('aria-describedby')).toBeNull();
  });

  it('accepts a valid duration with no error', () => {
    renderSection({ workHistory: [] });
    fireEvent.click(screen.getByText('Available Later'));
    fireEvent.change(screen.getByPlaceholderText('3'), { target: { value: '4' } });
    expect(screen.queryByText('Enter a duration')).toBeNull();
    expect(screen.queryByText('Must be at least 1')).toBeNull();
    expect(screen.queryByText(/Maximum is/)).toBeNull();
  });
});

describe('WorkHistorySection — Notice Period save round-trip', () => {
  const validEntry: WorkHistoryEntry = { company: 'Acme', title: 'Engineer', startDate: '2020-01', isCurrent: true };

  it('saves with a valid Available Later duration — the save is not blocked by a spurious empty-string error', () => {
    const { onSave } = renderSection({ workHistory: [validEntry] });
    fireEvent.click(screen.getByText('Available Later'));
    fireEvent.change(screen.getByPlaceholderText('3'), { target: { value: '2' } });

    fireEvent.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      professional: expect.objectContaining({
        noticePeriod: { immediate: false, value: 2, unit: 'week' },
      }),
    }));
  });

  it('blocks save and shows an error for an invalid Available Later duration', () => {
    const { onSave } = renderSection({ workHistory: [validEntry] });
    fireEvent.click(screen.getByText('Available Later'));
    fireEvent.change(screen.getByPlaceholderText('3'), { target: { value: '0' } });

    fireEvent.click(screen.getByText('Save'));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Must be at least 1')).toBeTruthy();
  });

  it('saves immediate:true with no value/unit when Available Now is selected', () => {
    const { onSave } = renderSection({
      workHistory: [validEntry],
      professional: { noticePeriod: { immediate: false, value: 3, unit: 'month' } },
    });
    fireEvent.click(screen.getByText('Available Now'));

    fireEvent.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      professional: expect.objectContaining({
        noticePeriod: { immediate: true, value: undefined, unit: undefined },
      }),
    }));
  });

  it('round-trips a previously-saved Available Later value through the initial load', () => {
    const { onSave } = renderSection({
      workHistory: [validEntry],
      professional: { noticePeriod: { immediate: false, value: 6, unit: 'month' } },
    });

    expect((screen.getByPlaceholderText('3') as HTMLInputElement).value).toBe('6');
    expect(screen.getByDisplayValue('months')).toBeTruthy();

    fireEvent.click(screen.getByText('Save'));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      professional: expect.objectContaining({
        noticePeriod: { immediate: false, value: 6, unit: 'month' },
      }),
    }));
  });
});


describe('WorkHistorySection — row identity', () => {
  it.each([false, true])('deleting a populated row preserves the successor date (partial: %s)', (partial) => {
    renderSection({ workHistory: [{ company: 'Old', title: 'Role', startDate: '2020-03', endDate: '2021-05', isCurrent: false }] });
    fireEvent.click(screen.getByRole('button', { name: /^Old: Role/ }));
    fireEvent.click(screen.getByText('+ Add Entry'));
    const months = screen.getAllByLabelText('Month') as HTMLSelectElement[];
    const years = screen.getAllByLabelText('Year') as HTMLInputElement[];
    if (partial) {
      fireEvent.change(months[2], { target: { value: '06' } });
      fireEvent.change(years[2], { target: { value: '20' } });
    }
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove entry' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect((screen.getAllByLabelText('Month')[0] as HTMLSelectElement).value).toBe(partial ? '06' : '');
    expect((screen.getAllByLabelText('Year')[0] as HTMLInputElement).value).toBe(partial ? '20' : '');
    expect((screen.getAllByLabelText('Month')[1] as HTMLSelectElement).value).toBe('');
    expect((screen.getAllByLabelText('Year')[1] as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByText('+ Add Entry'));
    expect(screen.getAllByRole('button', { name: 'Remove entry' })).toHaveLength(partial ? 2 : 1);
    if (partial) {
      expect((screen.getAllByLabelText('Month')[2] as HTMLSelectElement).value).toBe('');
      expect((screen.getAllByLabelText('Year')[2] as HTMLInputElement).value).toBe('');
    }
  });
});


it('shows required errors for an explicitly added blank experience instead of silently dropping it', () => {
  const { onSave } = renderSection({
    workHistory: [{ company: 'Example', title: 'Engineer', startDate: '2020-01', isCurrent: true }],
  });
  expect(screen.getAllByRole('button', { name: 'Remove entry' })).toHaveLength(1);
  fireEvent.click(screen.getByText('+ Add Entry'));
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).not.toHaveBeenCalled();
  for (const error of ['Enter a company name', 'Enter a job title', 'Enter a start date', 'Enter an end date']) {
    expect(screen.getByText(error)).toBeTruthy();
  }
});

it('can save a summary and availability with no work experience', () => {
  const { onSave } = renderSection({ workHistory: [] });
  fireEvent.change(screen.getByLabelText('Career Summary'), { target: { value: 'Starting my career' } });
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ workHistory: [] }));
  expect(screen.queryByRole('alert', { name: /required/ })).toBeNull();
});
