// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act, within } from '@testing-library/react';

vi.mock('@/src/components/options/QuickFillSettings', () => ({ QuickFillSettings: () => null }));
vi.mock('@/src/quick-fill/preferences', () => ({ updateQuickFillPreferences: vi.fn().mockResolvedValue(undefined) }));

vi.mock('@/src/utils/storage', async () => (await import('@/src/testing/settingsSectionMocks')).storageMock());
vi.mock('@/src/utils/theme', async () => (await import('@/src/testing/settingsSectionMocks')).themeMock());
vi.mock('@/src/resume-ai/gemini', async () => (await import('@/src/testing/settingsSectionMocks')).geminiMock());
vi.mock('@/src/utils/driveSync', async () => (await import('@/src/testing/settingsSectionMocks')).driveSyncMock());
vi.mock('@/src/resume-ai/parser', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/src/resume-ai/parser')>(),
  generateDiff: vi.fn(() => []),
  applyChanges: vi.fn((base: object) => base),
}));
vi.mock('@/src/utils/profileValidator', () => ({
  validateImportedProfile: vi.fn((p: object) => ({ sanitized: p, invalidFields: [] })),
}));

import { SettingsSection } from './SettingsSection';
import { calculateDerivedFields } from '@/src/utils/derivedFields';
import { ToastProvider } from '@/src/components/ui/Toast';
import { getProfile, saveProfile, getGeminiApiKey, getGeminiSettings, saveGeminiSettings, clearAllStorage, saveLearnedMappings, getLearnedMappings, clearGeminiSettings, saveThemePreference } from '@/src/utils/storage';
import { checkApiKey, validateApiKey } from '@/src/resume-ai/gemini';
import { getFullDriveState, disconnectDrive, connectDrive, inspectDriveBackup, syncProfileToDrive, overwriteDriveWithLocal } from '@/src/utils/driveSync';
import { validateImportedProfile } from '@/src/utils/profileValidator';
import { applyTheme, getCurrentTheme, subscribeTheme } from '@/src/utils/theme';
import { generateDiff, applyChanges } from '@/src/resume-ai/parser';
import type { Profile } from '@/src/types/profile';
import type { FullDriveState } from '@/src/utils/driveSync';
import type { KeyValidationResult, FieldChange } from '@/src/resume-ai/types';
import { feedback } from '@/src/ui/feedback';

function renderSection(onImportComplete = vi.fn(), onResetComplete = vi.fn()) {
  render(
    <ToastProvider>
      <SettingsSection onImportComplete={onImportComplete} onResetComplete={onResetComplete} />
    </ToastProvider>,
  );
  return { onImportComplete, onResetComplete };
}

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'p1',
    personal: { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: { countryCode: 'US', callingCode: '+1', number: '5551234567' } },
    address: { city: 'Austin', country: 'US' },
    professional: {},
    salary: { current: { amount: 1000, currency: 'USD', period: 'monthly' }, expected: [] },
    workAuthorization: [], workHistory: [], education: [], languages: [],
    links: { linkedin: 'https://linkedin.com/in/jane' },
    documents: { cv: {} },
    ...overrides,
  } as Profile;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(generateDiff).mockReset().mockReturnValue([]);
  vi.mocked(getProfile).mockResolvedValue(null);
  vi.mocked(getGeminiApiKey).mockResolvedValue(null);
  vi.mocked(getGeminiSettings).mockResolvedValue({ apiKey: null, model: null, preference: 'auto', revision: null, verifiedAt: null });
  vi.mocked(getFullDriveState).mockResolvedValue({ connected: false, lastSynced: null, pendingSync: false, error: null });
  vi.mocked(getLearnedMappings).mockResolvedValue({});
});

const { createObjectURL, revokeObjectURL } = URL;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
});

it('keeps the latest Drive state when an earlier read finishes last', async () => {
  let finishOldRead!: (state: FullDriveState) => void;
  vi.mocked(getFullDriveState).mockImplementationOnce(() => new Promise(resolve => {
    finishOldRead = resolve;
  }));
  renderSection();
  vi.mocked(getFullDriveState).mockResolvedValue({
    connected: true, lastSynced: null, pendingSync: false, error: null,
  });
  act(() => window.dispatchEvent(new Event('jb:drive:state-changed')));
  await screen.findByRole('button', { name: 'Disconnect' });
  await act(async () => finishOldRead({
    connected: false, lastSynced: null, pendingSync: false, error: null,
  }));
  expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy();
});

it('keeps Settings footer links without showing the installed version', async () => {
  vi.stubGlobal('chrome', { runtime: { getManifest: () => ({ version: '7.6.5' }) } });
  try {
    renderSection();
    const navigation = await screen.findByRole('navigation', { name: 'Settings links' });
    const supportLinks = within(navigation).getByRole('group', { name: 'Support links' });
    const legalLinks = within(navigation).getByRole('group', { name: 'Legal links' });
    expect(within(supportLinks).getAllByRole('link').map((link) => link.textContent?.trim()))
      .toEqual(['Documentation', 'Report an issue', 'Support on Ko-fi']);
    expect(within(legalLinks).getAllByRole('link').map((link) => link.textContent?.trim()))
      .toEqual(['Privacy Policy', 'Disclaimer']);
    expect(navigation.closest('footer')).not.toBeNull();
    expect(screen.queryByRole('link', { name: /release notes/i })).toBeNull();
  } finally {
    cleanup();
    vi.unstubAllGlobals();
  }
});

describe('SettingsSection — explicit Gemini saves', () => {
  it('discards a cancelled probe when another key is checked and saved', async () => {
    vi.mocked(getGeminiSettings).mockResolvedValue({ apiKey: 'existing-key', model: 'gemini-3.5-flash-lite', preference: 'auto', revision: 'original', verifiedAt: null });
    let resolveFirstProbe!: (v: KeyValidationResult) => void;
    vi.mocked(checkApiKey).mockResolvedValue('valid');
    vi.mocked(validateApiKey)
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirstProbe = resolve; }))
      .mockResolvedValueOnce({ valid: true, model: 'gemini-3.8-flash' });
    renderSection();
    fireEvent.click(await screen.findByText('Replace Key'));
    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: 'first-key' } });
    fireEvent.click(screen.getByText('Save Key'));
    await waitFor(() => expect(validateApiKey).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByText('Replace Key'));
    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: 'second-key' } });
    fireEvent.click(screen.getByText('Save Key'));
    await waitFor(() => expect(saveGeminiSettings).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveGeminiSettings).mock.calls[0].slice(0, 4)).toEqual(['second-key', 'gemini-3.8-flash', 'auto', 'original']);
    await act(async () => { resolveFirstProbe({ valid: true, model: 'gemini-3.8-flash' }); });
    expect(saveGeminiSettings).toHaveBeenCalledTimes(1);
  });
});

describe('SettingsSection — profile import merges learned mappings, never overwrites', () => {
  it('reviews existing learned mappings even when the profile is empty, then merges on update', async () => {
    vi.mocked(getProfile).mockResolvedValue(null); // mappings still require review
    vi.mocked(getLearnedMappings).mockResolvedValue({ 'existing.com': { sig: { path: 'personal.firstName', count: 2 } } });

    const { onImportComplete } = renderSection();

    const file = new File(
      [JSON.stringify({ profile: makeProfile(), learnedMappings: { 'new.com': { sig2: { path: 'personal.email', count: 1 } } } })],
      'export.json', { type: 'application/json' },
    );
    const fileInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(await screen.findByText('Import All'));
    await waitFor(() => expect(onImportComplete).toHaveBeenCalled());
    expect(saveProfile).toHaveBeenCalledWith(expect.anything(), {
      incoming: { 'new.com': { sig2: { path: 'personal.email', count: 1 } } },
      base: { 'existing.com': { sig: { path: 'personal.firstName', count: 2 } } },
      source: makeProfile(),
    });
    expect(saveLearnedMappings).not.toHaveBeenCalled();
  });
});

function makeFieldChange(overrides: Partial<FieldChange> = {}): FieldChange {
  return {
    id: 'personal.firstName', label: 'First Name', section: 'Personal',
    currentValue: 'Jane', suggestedValue: 'Janet',
    displayCurrent: 'Jane', displaySuggested: 'Janet',
    status: 'conflict', accepted: true,
    ...overrides,
  };
}

describe('SettingsSection — importing into an existing (non-empty) profile', () => {
  const uploadProfile = (profile: Profile) => {
    const file = new File([JSON.stringify({ profile })], 'export.json', { type: 'application/json' });
    fireEvent.change(document.querySelector('input[type="file"][accept=".json"]')!, { target: { files: [file] } });
  };

  it('shows a toast for an unchanged valid import without writing data or opening a dialog', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    const { onImportComplete } = renderSection();
    uploadProfile(makeProfile());
    expect(await screen.findByText('No changes to import.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saveProfile).not.toHaveBeenCalled();
    expect(onImportComplete).not.toHaveBeenCalled();
  });

  it('opens the shared comparison with saved values selected after the profile changes', async () => {
    const original = makeProfile();
    const incoming = { ...original, personal: { ...original.personal, firstName: 'Janet' } };
    const current = { ...original, personal: { ...original.personal, firstName: 'Joan' } };
    vi.mocked(getProfile).mockResolvedValueOnce(original).mockResolvedValue(current);
    vi.mocked(generateDiff).mockReturnValueOnce([makeFieldChange()]).mockReturnValueOnce([
      makeFieldChange({ currentValue: 'Joan', displayCurrent: 'Joan' }),
    ]);
    renderSection();
    uploadProfile(incoming);
    fireEvent.click(await screen.findByRole('button', { name: 'Import All' }));
    expect(await screen.findByRole('dialog', { name: 'Review Profile' })).toBeTruthy();
    expect(screen.getByText('Joan')).toBeTruthy();
    expect(screen.getByText('Janet')).toBeTruthy();
    expect(screen.getByText('0 of 1 selected')).toBeTruthy();
    expect(screen.getByRole('alert').className).toContain('bg-amber-50');
    expect(screen.getByText(feedback.profileRecoveryChanged)).toBeTruthy();
    expect(saveProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Use Saved Profile/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('applies refreshed import choices against the latest saved profile after explicit review', async () => {
    const original = makeProfile();
    const incoming = { ...original, personal: { ...original.personal, firstName: 'Janet' } };
    const current = { ...original, personal: { ...original.personal, firstName: 'Joan' } };
    vi.mocked(getProfile).mockResolvedValueOnce(original).mockResolvedValue(current);
    vi.mocked(generateDiff).mockReturnValueOnce([makeFieldChange()]).mockReturnValueOnce([
      makeFieldChange({ currentValue: 'Joan', displayCurrent: 'Joan' }),
    ]);
    vi.mocked(applyChanges).mockReturnValueOnce(incoming);
    const { onImportComplete } = renderSection();
    uploadProfile(incoming);
    fireEvent.click(await screen.findByRole('button', { name: 'Import All' }));
    await screen.findByRole('dialog', { name: 'Review Profile' });
    fireEvent.click(screen.getByText('Select All'));
    fireEvent.click(screen.getByRole('button', { name: /^Import Selected/ }));
    await waitFor(() => expect(onImportComplete).toHaveBeenCalledTimes(1));
    expect(applyChanges).toHaveBeenCalledWith(current, [expect.objectContaining({ currentValue: 'Joan', accepted: true })]);
    expect(saveProfile).toHaveBeenCalledTimes(1);
  });

  it('requires an import action if the refreshed profile belongs to someone else', async () => {
    const original = makeProfile();
    const incoming = { ...original, personal: { ...original.personal, firstName: 'Janet' } };
    const current = { ...original, personal: { ...original.personal, firstName: 'Robin', email: 'robin@example.test' } };
    vi.mocked(getProfile).mockResolvedValueOnce(original).mockResolvedValue(current);
    vi.mocked(generateDiff).mockReturnValue([makeFieldChange({ currentValue: 'Robin', displayCurrent: 'Robin' })]);
    renderSection();
    uploadProfile(incoming);
    fireEvent.click(await screen.findByRole('button', { name: 'Import All' }));
    await screen.findByText('This may be another person’s profile');
    expect((screen.getByRole('button', { name: 'Import All' }) as HTMLButtonElement).disabled).toBe(true);
    expect(saveProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: /Update profile/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Review Changes' }));
    expect(screen.getByRole('dialog', { name: 'Review Profile' })).toBeTruthy();
    expect(screen.getByText('0 of 1 selected')).toBeTruthy();
    expect(screen.getByText('Robin')).toBeTruthy();
    expect(screen.getByText('Janet')).toBeTruthy();
  });

  it('shows the diff summary dialog instead of importing immediately', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(generateDiff).mockReturnValueOnce([makeFieldChange()]);

    renderSection();

    const file = new File([JSON.stringify({ profile: makeProfile() })], 'export.json', { type: 'application/json' });
    const fileInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    await screen.findByText('Import Profile');
    expect(screen.getByText('1 Changed')).toBeTruthy();
    expect(vi.mocked(saveProfile)).not.toHaveBeenCalled();
  });

  it.each([0, 1, 3])('imports accepted changes with a simple success message (%s invalid items)', async (invalidCount) => {
    const existing = makeProfile();
    vi.mocked(validateImportedProfile).mockReturnValueOnce({
      valid: invalidCount === 0,
      sanitized: existing,
      invalidFields: Array.from({ length: invalidCount }, (_, i) => ({
        path: `unknown.field${i}`, reason: 'Invalid value',
      })),
    });
    vi.mocked(getProfile).mockResolvedValue(existing);
    const changes = [makeFieldChange()];
    vi.mocked(generateDiff).mockReturnValueOnce(changes);
    const merged = { ...existing, personal: { ...existing.personal, firstName: 'Janet' } };
    vi.mocked(applyChanges).mockReturnValueOnce(merged);

    const { onImportComplete } = renderSection();

    const file = new File([JSON.stringify({ profile: makeProfile() })], 'export.json', { type: 'application/json' });
    const fileInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(await screen.findByText('Import All'));

    await waitFor(() => expect(onImportComplete).toHaveBeenCalled());
    expect(vi.mocked(applyChanges)).toHaveBeenCalledWith(existing, changes);
    expect(vi.mocked(saveProfile)).toHaveBeenCalledWith({ ...merged, derived: calculateDerivedFields(merged) });
    expect(screen.getByRole('alert').textContent).toContain('Profile imported.');
    expect(screen.getByRole('alert').textContent).not.toMatch(/skipped|invalid/i);
  });

  it('Keep Current (reject all) closes the dialog without saving anything', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(generateDiff).mockReturnValueOnce([makeFieldChange()]);

    renderSection();

    const file = new File([JSON.stringify({ profile: makeProfile() })], 'export.json', { type: 'application/json' });
    const fileInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(await screen.findByText('Keep Current'));

    await waitFor(() => expect(screen.queryByText('1 Changed')).toBeNull());
    expect(vi.mocked(saveProfile)).not.toHaveBeenCalled();
    expect(vi.mocked(applyChanges)).not.toHaveBeenCalled();
  });

  it('Review → Import Selected saves only the changes the review screen passes through', async () => {
    const existing = makeProfile();
    vi.mocked(getProfile).mockResolvedValue(existing);
    vi.mocked(generateDiff).mockReturnValue([makeFieldChange()]);
    const merged = { ...existing, personal: { ...existing.personal, firstName: 'Janet' } };
    vi.mocked(applyChanges).mockReturnValueOnce(merged);

    const { onImportComplete } = renderSection();

    const file = new File([JSON.stringify({ profile: makeProfile() })], 'export.json', { type: 'application/json' });
    const fileInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(await screen.findByText('Review Changes'));
    await screen.findByText('Review Profile');
    fireEvent.click(screen.getByText(/^Import Selected/));

    await waitFor(() => expect(onImportComplete).toHaveBeenCalled());
    expect(vi.mocked(saveProfile)).toHaveBeenCalledWith({ ...merged, derived: calculateDerivedFields(merged) });
  });
});

describe('SettingsSection — Appearance', () => {
  it('updates the selected appearance after another page changes it', async () => {
    renderSection();
    const changed = vi.mocked(subscribeTheme).mock.calls.at(-1)![0];
    vi.mocked(getCurrentTheme).mockReturnValueOnce('dark');
    act(() => changed());
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the selected appearance for this page when saving fails', async () => {
    vi.mocked(saveThemePreference).mockRejectedValueOnce(new Error('Storage unavailable'));
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    await screen.findByText(feedback.appearanceSaveFailed);
    expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
    expect(applyTheme).toHaveBeenLastCalledWith('dark');
    let finish!: () => void;
    vi.mocked(saveThemePreference).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveProperty('disabled', true);
    expect(screen.getByText(feedback.appearanceSaveFailed)).toBeTruthy();
    await act(async () => { finish(); });
    await waitFor(() => expect(screen.queryByText(feedback.appearanceSaveFailed)).toBeNull());
    expect(saveThemePreference).toHaveBeenLastCalledWith('dark');
  });
});

describe('SettingsSection — Reset All Data confirmation gate', () => {
  it('allows reset when required profile completion is zero', async () => {
    vi.mocked(getProfile).mockResolvedValue(null);
    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    expect(await screen.findByRole('dialog', { name: 'Reset All Data' })).toBeTruthy();
  });

  it('keeps the dialog open and does not report completion when profile removal fails', async () => {
    vi.mocked(clearAllStorage).mockRejectedValueOnce(new Error('Storage unavailable'));
    const { onResetComplete } = renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset All Data' }));
    await screen.findByText('Could not reset all data. Try again.');
    expect(screen.getByRole('dialog', { name: 'Reset All Data' })).toBeTruthy();
    expect(onResetComplete).not.toHaveBeenCalled();
  });

  it('disables the reset button until DELETE is typed, and clears storage once confirmed', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });

    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    await screen.findByRole('dialog', { name: 'Reset All Data' });

    const resetButton = screen.getByRole('button', { name: 'Reset All Data' }) as HTMLButtonElement;
    expect(resetButton.disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    expect(resetButton.disabled).toBe(false);

    fireEvent.click(resetButton);
    await waitFor(() => expect(vi.mocked(clearAllStorage)).toHaveBeenCalled());
    expect(disconnectDrive).toHaveBeenCalledWith(false);
  });

  it('deletes the Drive backup only when the backup checkbox is selected', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });

    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    await screen.findByRole('dialog', { name: 'Reset All Data' });

    const checkbox = screen.getByLabelText('Also delete the Drive backup');
    const warning = 'Your Drive backup will also be permanently deleted.';
    expect(screen.queryByText(warning)).toBeNull();
    fireEvent.click(checkbox);
    expect(screen.getByText(warning).id).toBe(checkbox.getAttribute('aria-describedby'));
    expect(screen.getByRole('dialog', { name: 'Reset All Data' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Reset All Data' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(checkbox);
    expect(screen.queryByText(warning)).toBeNull();
    expect(checkbox.getAttribute('aria-describedby')).toBeNull();
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset All Data' }));

    await waitFor(() => expect(vi.mocked(disconnectDrive)).toHaveBeenCalledWith(true));
  });

  it('also clears the Gemini key and resets the theme preference, matching the "all data" UI copy', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());

    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    await screen.findByRole('dialog', { name: 'Reset All Data' });

    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset All Data' }));

    await waitFor(() => expect(vi.mocked(clearAllStorage)).toHaveBeenCalled());
    expect(vi.mocked(clearGeminiSettings)).toHaveBeenCalled();
    expect(vi.mocked(saveThemePreference)).toHaveBeenCalledWith('system');
    expect(vi.mocked(applyTheme)).toHaveBeenCalledWith('system');
  });

  it('closes on Escape before confirming', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());

    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    await screen.findByRole('dialog', { name: 'Reset All Data' });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Reset All Data' })).toBeNull();
  });

  it('ignores Escape while a reset is actually in flight', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    let resolveClear!: () => void;
    vi.mocked(clearAllStorage).mockReturnValueOnce(new Promise((resolve) => { resolveClear = () => resolve(undefined); }));

    renderSection();
    fireEvent.click(await screen.findByText('Reset Now'));
    await screen.findByRole('dialog', { name: 'Reset All Data' });
    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset All Data' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset All Data' })).toHaveProperty('disabled', true));
    const resetButton = screen.getByRole('button', { name: 'Reset All Data' });
    expect(resetButton.querySelector('.animate-spin')).not.toBeNull();
    expect((resetButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Reset All Data' })).toBeTruthy(); // dialog is still up, mid-reset

    resolveClear();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Reset All Data' })).toBeNull());
  });
});

describe('SettingsSection — fmtDriveTimestamp (via the connected Drive state display)', () => {
  it('shows "Today at ..." for a timestamp from earlier today', async () => {
    const today = new Date();
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: today.toISOString(), pendingSync: false, error: null });
    renderSection();
    expect(await screen.findByText(/Last backed up: Today at/)).toBeTruthy();
  });

  it('shows "Not synced yet" when lastSynced is null', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });
    renderSection();
    expect(await screen.findByText(/No backup yet/)).toBeTruthy();
  });

  it('shows "Not synced yet" for an unparseable timestamp rather than crashing', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: 'not-a-date', pendingSync: false, error: null });
    renderSection();
    expect(await screen.findByText(/No backup yet/)).toBeTruthy();
  });
});

describe('SettingsSection — Google Drive connect/restore/conflict flow', () => {
  it('presents unavailable builds in a neutral information banner', async () => {
    const { isDriveConfigured } = await import('@/src/utils/driveSync');
    vi.mocked(isDriveConfigured).mockReturnValueOnce(false).mockReturnValueOnce(false);
    renderSection();
    const message = await screen.findByText('Google Drive backup is unavailable in this build.');
    const banner = message.closest('[role="status"]');
    expect(banner?.className).toContain('bg-gray-50');
    expect(banner?.querySelector('svg')).not.toBeNull();
  });

  it.each([
    ['token_expired', 'bg-amber-50', feedback.driveSessionExpired],
    ['sync_error', 'bg-amber-50', feedback.driveRetryPending],
    ['invalid_backup', 'bg-red-50', feedback.driveBackupInvalid],
    ['review_required', 'bg-amber-50', feedback.driveReviewRequired],
    ['delete_failed', 'bg-red-50', feedback.driveBackupDeleteFailed],
  ] as const)('presents %s in a status-appropriate alert banner', async (error, color, message) => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error });
    renderSection();
    const text = await screen.findByText(message);
    const banner = text.closest('[role="alert"], [role="status"]');
    expect(banner?.className).toContain(color);
    expect(banner?.querySelector('svg')).not.toBeNull();
  });

  it('shows a restore dialog when connecting with an empty local profile and a Drive backup exists', async () => {
    vi.mocked(getProfile).mockResolvedValue(null);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile(), lastModified: '2026-01-01T00:00:00.000Z' },
    });

    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));

    expect(await screen.findByText('Restore your profile and learned mappings from Drive.')).toBeTruthy();
  });

  it('restores the Drive backup on Restore, merges learned mappings, and completes the import', async () => {
    vi.mocked(getProfile).mockResolvedValue(null);
    const backupProfile = makeProfile();
    vi.mocked(applyChanges).mockReturnValueOnce(backupProfile);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: backupProfile, learnedMappings: { 'a.com': { sig: { path: 'personal.firstName', count: 2 } } }, lastModified: '2026-01-01T00:00:00.000Z' },
    });
    vi.mocked(getLearnedMappings).mockResolvedValue({ 'b.com': { sig2: { path: 'personal.email', count: 2 } } });

    const { onImportComplete } = renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));
    fireEvent.click(await screen.findByText('Restore All'));

    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith(
      { ...backupProfile, derived: calculateDerivedFields(backupProfile) }, {
        incoming: { 'a.com': { sig: { path: 'personal.firstName', count: 2 } } },
        base: { 'b.com': { sig2: { path: 'personal.email', count: 2 } } }, source: backupProfile,
      }));
    expect(saveLearnedMappings).not.toHaveBeenCalled();
    expect(onImportComplete).toHaveBeenCalled();
    // Wait for the final state update that closes the restore dialog.
    await waitFor(() => expect(screen.queryByText('Restore your profile and learned mappings from Drive.')).toBeNull());
  });

  it('shows a conflict summary dialog when connecting with a non-empty local profile', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile({ personal: { firstName: 'Other', lastName: 'Person' } } as Partial<Profile>), lastModified: '2026-01-01T00:00:00.000Z' },
    });

    vi.mocked(generateDiff).mockReturnValueOnce([makeFieldChange()]);
    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));

    expect(await screen.findByText('Restore Drive Backup')).toBeTruthy();
  });

  it('pushes the local profile to Drive as the initial snapshot when no backup exists yet', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(connectDrive).mockResolvedValue({ token: 't', fileId: null, backup: null });

    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));

    await waitFor(() => expect(vi.mocked(syncProfileToDrive)).toHaveBeenCalled());
  });

  it('shows an error toast when connectDrive rejects', async () => {
    vi.mocked(connectDrive).mockRejectedValue(new Error('oauth failed'));

    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));

    expect(await screen.findByText('Could not connect to Drive. Try again.')).toBeTruthy();
  });

  it('closes the restore dialog on Escape', async () => {
    vi.mocked(getProfile).mockResolvedValue(null);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile(), lastModified: '2026-01-01T00:00:00.000Z' },
    });

    renderSection();
    const connectButton = await screen.findByText('Connect Google Drive');
    await act(async () => { fireEvent.click(connectButton); });
    await screen.findByText('Restore your profile and learned mappings from Drive.');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Restore your profile and learned mappings from Drive.')).toBeNull();
  });

  it('ignores Escape on the restore dialog while a restore is actually in flight', async () => {
    vi.mocked(getProfile).mockResolvedValue(null);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile(), lastModified: '2026-01-01T00:00:00.000Z' },
    });
    let resolveSave!: () => void;
    vi.mocked(saveProfile).mockReturnValueOnce(new Promise((resolve) => { resolveSave = () => resolve(undefined); }));

    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));
    fireEvent.click(await screen.findByText('Restore All'));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Restore All' })).toHaveProperty('disabled', true));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Restore All' })).toHaveProperty('disabled', true); // dialog is still up, mid-restore

    resolveSave();
    await waitFor(() => expect(screen.queryByText('Restore your profile and learned mappings from Drive.')).toBeNull());
  });

  it('closes the disconnect dialog on Escape', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });

    renderSection();
    fireEvent.click(await screen.findByText('Disconnect'));
    await screen.findByText('Disconnect Google Drive');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Disconnect Google Drive')).toBeNull();
  });

  it('Keep Current on a conflict pushes the local profile to Drive instead of restoring the backup', async () => {
    const localProfile = makeProfile();
    vi.mocked(getProfile).mockResolvedValue(localProfile);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile({ personal: { firstName: 'Other', lastName: 'Person' } } as Partial<Profile>), lastModified: '2026-01-01T00:00:00.000Z' },
    });

    vi.mocked(generateDiff).mockReturnValue([makeFieldChange()]);
    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));
    await screen.findByText('Restore Drive Backup');
    fireEvent.click(screen.getByRole('radio', { name: /Update profile/ }));
    fireEvent.click(screen.getByText('Keep Current'));

    await waitFor(() => expect(vi.mocked(overwriteDriveWithLocal)).toHaveBeenCalledWith(localProfile, undefined));
    expect(vi.mocked(saveProfile)).not.toHaveBeenCalled(); // local wins — nothing pulled from the Drive backup
    expect(screen.queryByText('Restore Drive Backup')).toBeNull();
  });

  it('Review → Apply Selected on a conflict saves only the reviewed changes, not the raw Drive backup', async () => {
    const localProfile = makeProfile();
    vi.mocked(getProfile).mockResolvedValue(localProfile);
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: makeProfile({ personal: { firstName: 'Other', lastName: 'Person' } } as Partial<Profile>), lastModified: '2026-01-01T00:00:00.000Z' },
    });
    vi.mocked(generateDiff).mockReturnValue([makeFieldChange()]);
    const merged = { ...localProfile, personal: { ...localProfile.personal, firstName: 'Other' } };
    vi.mocked(applyChanges).mockReturnValueOnce(merged);

    const { onImportComplete } = renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));
    await screen.findByText('Restore Drive Backup');
    fireEvent.click(screen.getByRole('radio', { name: /Update profile/ }));
    fireEvent.click(screen.getByText('Review Changes'));
    await screen.findByText('Review Drive Backup');
    fireEvent.click(screen.getByText(/^Restore Selected/));

    await waitFor(() => expect(onImportComplete).toHaveBeenCalled());
    expect(vi.mocked(applyChanges)).toHaveBeenCalledWith(localProfile, [makeFieldChange()]);
    expect(vi.mocked(saveProfile)).toHaveBeenCalledWith({ ...merged, derived: calculateDerivedFields(merged) });
  });

  it('rejects an invalid Drive backup instead of saving an empty sanitized profile', async () => {
    vi.mocked(getProfile).mockResolvedValue(null); // empty local → takes the direct restore path, not conflict
    vi.mocked(connectDrive).mockResolvedValue({
      token: 't', fileId: 'f1',
      backup: { profile: { not: 'a real profile shape' } as unknown as Profile, lastModified: '2026-01-01T00:00:00.000Z' },
    });
    vi.mocked(validateImportedProfile).mockReturnValueOnce({
      valid: false, sanitized: {},
      invalidFields: [{ path: 'personal', reason: 'missing' }, { path: 'address', reason: 'missing' }],
    });

    renderSection();
    fireEvent.click(await screen.findByText('Connect Google Drive'));

    expect(await screen.findByText('The Drive backup contains no valid profile data. Your profile is unchanged.')).toBeTruthy();
    expect(vi.mocked(saveProfile)).not.toHaveBeenCalled();
    expect(screen.queryByText('Restore your profile and learned mappings from Drive.')).toBeNull();
  });

  it('shows the storage-full error with its recovery link embedded in the alert banner', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: 'storage_full' });

    renderSection();
    const link = await screen.findByRole('link', { name: 'Manage storage' });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(feedback.driveStorageFull);
    expect(link.closest('[role="alert"]')).toBe(alert);
    expect(link.getAttribute('href')).toBe('https://one.google.com/storage');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('Settings links open in new tabs.')).toBeNull();
    for (const footerLink of screen.getByRole('navigation', { name: 'Settings links' }).querySelectorAll('a')) {
      expect(footerLink.getAttribute('aria-describedby')).toBeNull();
      expect(footerLink.getAttribute('target')).toBe('_blank');
    }
    expect(link.querySelector('svg')).not.toBeNull();
  });

  it('Retry on a sync_error state calls syncProfileToDrive again', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: 'sync_error' });
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(syncProfileToDrive).mockResolvedValueOnce({ success: true, errorCode: null });

    renderSection();
    fireEvent.click(await screen.findByText('Retry Backup'));

    await waitFor(() => expect(vi.mocked(syncProfileToDrive)).toHaveBeenCalled());
    expect(await screen.findByText('Profile backed up to Google Drive.')).toBeTruthy();
  });

  it('Sync Now shows a storage-full toast when the retry itself hits the quota', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(syncProfileToDrive).mockResolvedValueOnce({ success: false, errorCode: 'storage_full' });

    renderSection();
    fireEvent.click(await screen.findByText('Back Up Now'));

    expect(await screen.findByText(feedback.driveStorageFull)).toBeTruthy();
  });

  it('Sync Now shows a reconnect-prompt toast when the token has expired', async () => {
    vi.mocked(getFullDriveState).mockResolvedValue({ connected: true, lastSynced: null, pendingSync: false, error: null });
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    vi.mocked(syncProfileToDrive).mockResolvedValueOnce({ success: false, errorCode: 'token_expired' });

    renderSection();
    fireEvent.click(await screen.findByText('Back Up Now'));

    expect(await screen.findByText('Reconnect Google Drive to continue backups.')).toBeTruthy();
  });
});

describe('SettingsSection — Export', () => {
  it.each([null, { id: 'empty-profile', personal: { firstName: '', email: '' }, workHistory: [] }])('does not download an empty backup for %j', async profile => {
    vi.mocked(getProfile).mockResolvedValue(profile as Profile | null);
    const download = vi.fn();
    URL.createObjectURL = download;
    renderSection();
    fireEvent.click(await screen.findByText('Download File'));
    expect(await screen.findByText('No saved data to export.')).toBeTruthy();
    expect(download).not.toHaveBeenCalled();
  });

  it('still backs up mappings when no profile has been saved', async () => {
    const mappings = { 'example.test': { sig: 'personal.firstName' } };
    vi.mocked(getLearnedMappings).mockResolvedValue(mappings);
    const createURL = vi.fn((_blob: Blob) => 'blob:metadata');
    URL.createObjectURL = createURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      renderSection();
      fireEvent.click(await screen.findByText('Download File'));
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      const data = JSON.parse(await createURL.mock.calls[0][0].text());
      expect(data.learnedMappings).toEqual(mappings);
      expect(data.profile.id).toBeTruthy();
    } finally { click.mockRestore(); }
  });

  it('builds the export JSON blob with profile and learned mappings and triggers a download', async () => {
    const profile = makeProfile({ id: 'abcdef1234567890' });
    vi.mocked(getProfile).mockResolvedValue(profile);
    vi.mocked(getLearnedMappings).mockResolvedValue({ 'a.com': { sig: { path: 'personal.firstName', count: 2 } } });

    const createObjectURL = vi.fn((_blob: Blob) => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const clickSpy = vi.fn();
    const realCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreateElement(tag);
      if (tag === 'a') el.click = clickSpy;
      return el;
    });

    renderSection();
    fireEvent.click(await screen.findByText('Download File'));

    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const parsed = JSON.parse(await blob.text());
    expect(parsed.profile).toEqual(profile);
    expect(parsed.learnedMappings).toEqual({ 'a.com': { sig: { path: 'personal.firstName', count: 2 } } });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(await screen.findByText('Profile exported.')).toBeTruthy();

    createElementSpy.mockRestore();
  });
});


it('retains the profile and reports failure if reset cannot remove the Gemini credential', async () => {
  vi.mocked(clearGeminiSettings).mockRejectedValueOnce(new Error('Removal failed'));
  renderSection();
  fireEvent.click(await screen.findByText('Reset Now'));
  fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset All Data' }));
  expect(await screen.findByText('Could not reset all data. Try again.')).toBeTruthy();
  expect(clearAllStorage).not.toHaveBeenCalled();
  expect(screen.queryByText('All data has been reset.')).toBeNull();
});

it('excludes credentials hidden in a stored profile from downloaded JSON', async () => {
  const profile = makeProfile();
  profile.professional.noticePeriod = { immediate: false, value: 1, unit: 'month' };
  Object.assign(profile.professional.noticePeriod, { geminiApiKey: 'nested-key-sentinel' });
  vi.mocked(getProfile).mockResolvedValue(profile);
  const create = vi.fn((_blob: Blob) => 'blob:synthetic');
  URL.createObjectURL = create;
  URL.revokeObjectURL = vi.fn();
  renderSection();
  fireEvent.click(await screen.findByText('Download File'));
  await waitFor(() => expect(create).toHaveBeenCalled());
  expect(await create.mock.calls[0][0].text()).not.toContain('nested-key-sentinel');
});


it.each(['not json', '{}', '{"profile":[]}'])('uses one sentence for an invalid import (%s)', async content => {
  renderSection();
  const file = new File([content], 'invalid.json', { type: 'application/json' });
  fireEvent.change(document.querySelector('input[type="file"][accept=".json"]')!, { target: { files: [file] } });
  expect(await screen.findByText('Select a valid Job Buddy export file.')).toBeTruthy();
  expect(saveProfile).not.toHaveBeenCalled();
});

describe('Settings loading presentation', () => {
  it.each([
    ['Connect Google Drive', false, null, false],
    ['Reconnect', true, 'token_expired', false],
    ['Review Backup', true, null, true],
    ['Retry Backup', true, 'sync_error', false],
    ['Back Up Now', true, null, false],
  ] as const)('keeps %s visible during its operation', async (label, connected, error, reviewRequired) => {
    vi.mocked(getFullDriveState).mockResolvedValue({
      connected, error, reviewRequired, lastSynced: null, pendingSync: false,
    });
    vi.mocked(connectDrive).mockImplementation(() => new Promise(() => {}));
    vi.mocked(inspectDriveBackup).mockImplementation(() => new Promise(() => {}));
    vi.mocked(syncProfileToDrive).mockImplementation(() => new Promise(() => {}));
    vi.mocked(getProfile).mockResolvedValue(makeProfile());
    renderSection();
    const button = await screen.findByRole('button', { name: label });
    fireEvent.click(button);
    const progress = label === 'Retry Backup' || label === 'Back Up Now'
      ? 'Backing up…' : 'Checking Drive backup…';
    await screen.findByText(progress, { selector: '[role="status"]' });
    expect(screen.getAllByText(progress)).toHaveLength(1);
    expect((screen.getByRole('button', { name: label }) as HTMLButtonElement).disabled).toBe(true);
    // Provider state can change before the pending action completes.
    vi.mocked(getFullDriveState).mockResolvedValue({
      connected: true, error: null, reviewRequired: false, lastSynced: null, pendingSync: false,
    });
    act(() => { window.dispatchEvent(new Event('jb:drive:state-changed')); });
    await waitFor(() => expect(screen.getByText('Google Drive')).toBeTruthy());
    expect((screen.getByRole('button', { name: label }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows export progress in the button and restores it after completion', async () => {
    let finish!: (profile: null) => void;
    vi.mocked(getProfile).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Download File' }));
    expect((screen.getByRole('button', { name: 'Download File' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Download File' }).querySelector('.animate-spin')).not.toBeNull();
    await act(async () => { finish(null); });
    expect((screen.getByRole('button', { name: 'Download File' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows JSON reading progress in Choose File without adding a second indicator', async () => {
    let finish!: (text: string) => void;
    const file = new File(['{}'], 'profile.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => new Promise(resolve => { finish = resolve; }) });
    renderSection();
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    expect((screen.getByRole('button', { name: 'Importing…' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { finish('{}'); });
    expect((screen.getByRole('button', { name: 'Choose File' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
