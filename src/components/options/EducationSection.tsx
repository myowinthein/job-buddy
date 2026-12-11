import { feedback } from '@/src/ui/feedback';
import { profileTextLimit } from '@/src/profile/fieldPolicies';
import { ProfileFields } from './shared/ProfileFields';
import { SectionHeader } from './shared/SectionHeader';
import {
  FUTURE_END_YEARS,
  profileDateRangeErrors,
  yearRangeError,
} from '@/src/utils/profileInputValidation';
import { useSectionDraft } from './shared/useSectionDraft';
import { useToast } from '@/src/components/ui/useToast';
import { useState, useRef } from 'react';
import type { Profile, EducationEntry } from '@/src/types/profile';
import { FormField } from './shared/FormField';
import { ExpandableCard } from './shared/ExpandableCard';
import { MonthYearPicker } from './shared/MonthYearPicker';
import { saveSection } from './shared/saveSection';
import { SaveButton } from './shared/SaveButton';
import { EntryListHeader } from './shared/EntryListHeader';
import { fieldCls as cls } from './shared/fieldCls';
import { removeEntryErrors } from './shared/entryErrors';
import { useScrollToNewEntry } from './shared/useScrollToNewEntry';
import { useDateRangeValidation } from './shared/useDateRangeValidation';
import { useSavedEntryOrder } from './shared/useSavedEntryOrder';

interface Props {
  profile: Partial<Profile>;
  onSave: (updates: Partial<Profile>) => Promise<void>;
}

const CURRENT_YEAR = new Date().getFullYear();
// Match the same year bounds used for Date of Birth in Personal Information.
const EDU_MIN_YEAR = CURRENT_YEAR - 100;
const EDU_MAX_YEAR = CURRENT_YEAR;

type Row = EducationEntry & { rowId: string };

// Ensure all fields have sensible defaults when loading old profile data that
// may predate the isCurrent field.
function initRow(raw: EducationEntry): Row {
  return {
    ...raw,
    rowId: crypto.randomUUID(),
    isCurrent: raw.isCurrent ?? false,
    endDate: raw.endDate ?? '',
    grade: raw.grade ?? '',
    description: raw.description ?? '',
  };
}

const emptyRow = (): Row => ({
  rowId: crypto.randomUUID(),
  institution: '',
  degree: '',
  fieldOfStudy: '',
  startDate: '',
  isCurrent: false,
  endDate: '',
  grade: '',
  description: '',
});

const started = (row: Row) =>
  Object.entries(row).some(([key, value]) => key !== 'rowId' && !!value);

const entrySummary = (row: Row) => (
  <>
    {row.institution || row.degree || 'New entry'}
    {row.institution && row.degree && (
      <span className="font-normal text-gray-500 dark:text-gray-400">: {row.degree}</span>
    )}
  </>
);

export function EducationSection({ profile, onSave }: Props) {
  const [entries, setEntries] = useState<Row[]>(() =>
    profile.education?.length ? profile.education.map(initRow) : [emptyRow()],
  );
  const { orderedEntries, recordSavedOrder } = useSavedEntryOrder(entries);
  const [partialDates, setPartialDates] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  const entriesContainerRef = useRef<HTMLDivElement>(null);
  const { focusEntry, focusRequest } = useScrollToNewEntry(entriesContainerRef);

  // Shared by handleEntryBlur, update, and validate() — the one check each
  // required text field needs, regardless of when it fires.
  const textFieldError = (
    key: 'institution' | 'degree' | 'fieldOfStudy',
    value: string,
  ): string => {
    if (key === 'institution' && !value.trim()) return 'Enter an institution';
    if (key === 'degree' && !value.trim()) return 'Enter a degree';
    if (key === 'fieldOfStudy' && !value.trim()) return 'Enter a field of study';
    const limit = profileTextLimit(`education.$.${key}`);
    if (value.length > limit) return `Use ${limit} characters or fewer`;
    return '';
  };

  const handleEntryBlur = (idx: number, key: 'institution' | 'degree' | 'fieldOfStudy') => {
    const ek = `${idx}.${key}`;
    setErrors((e) => ({ ...e, [ek]: textFieldError(key, String(entries[idx][key])) }));
  };

  // Education dates accept either YYYY or YYYY-MM (allowYearOnlyEnd) — unlike
  // WorkHistorySection, which requires a month for both start and end.
  const { handleYearChange, handleDateBlur } = useDateRangeValidation(entries, setErrors, {
    minYear: EDU_MIN_YEAR,
    maxYear: EDU_MAX_YEAR,
    allowYearOnlyEnd: true,
    allowFutureEnd: true,
  });

  const update = (idx: number, key: keyof Row, value: string | boolean) => {
    setEntries((rows) => rows.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
    const ek = `${idx}.${key}`;
    let err = '';
    if (key === 'institution' || key === 'degree' || key === 'fieldOfStudy')
      err = textFieldError(key, String(value));
    else if (key === 'startDate') {
      if (!String(value).trim()) err = 'Enter a start date';
      else {
        const y = parseInt((value as string).split('-')[0] ?? '', 10);
        if (!isNaN(y)) err = yearRangeError(y, EDU_MIN_YEAR, EDU_MAX_YEAR);
      }
    } else if (key === 'endDate' && typeof value === 'string' && value) {
      const y = parseInt(value.split('-')[0] ?? '', 10);
      const maxEnd = entries[idx].isCurrent ? EDU_MAX_YEAR + FUTURE_END_YEARS : EDU_MAX_YEAR;
      if (!isNaN(y)) err = yearRangeError(y, EDU_MIN_YEAR, maxEnd);
    } else if (key === 'isCurrent' && value === true) {
      setErrors((e) => ({ ...e, [`${idx}.endDate`]: '' }));
    }
    setErrors((e) => ({ ...e, [ek]: err }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (entries.length === 0) e.general = 'Add at least one education entry';
    entries.forEach((row, idx) => {
      for (const key of ['institution', 'degree', 'fieldOfStudy'] as const) {
        const err = textFieldError(key, row[key]);
        if (err) e[`${idx}.${key}`] = err;
      }
      for (const [key, error] of Object.entries(profileDateRangeErrors(row, true)))
        e[`${idx}.${key}`] = error;
      for (const key of ['startDate', 'endDate'])
        if (partialDates[`${row.rowId}.${key}`])
          e[`${idx}.${key}`] = 'Enter a complete year';
      if ((row.grade?.length ?? 0) > profileTextLimit('education.$.grade'))
        e[`${idx}.grade`] = `Use ${profileTextLimit('education.$.grade')} characters or fewer`;
      if ((row.description?.length ?? 0) > profileTextLimit('education.$.description'))
        e[`${idx}.description`] =
          `Use ${profileTextLimit('education.$.description')} characters or fewer`;
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const saveDraft = useSectionDraft(
    entries.map(({ rowId: _rowId, ...row }) => row),
    onSave,
  );

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    await saveSection(
      async (patch) => {
        await saveDraft(patch);
        recordSavedOrder();
      },
      {
        education: entries.map((r) => ({
          institution: r.institution.trim(),
          degree: r.degree.trim(),
          fieldOfStudy: r.fieldOfStudy.trim(),
          startDate: r.startDate,
          isCurrent: r.isCurrent,
          endDate: r.endDate || undefined,
          // Optional details are editable and round-trip with JSON imports.
          grade: r.grade || undefined,
          description: r.description || undefined,
        })),
      },
      showToast,
      feedback.profileSaved,
    );
    setSaving(false);
  };

  return (
    <div>
      <SectionHeader sectionId="education" />

      <EntryListHeader
        id="add-education"
        onAdd={() => {
          const existing = entries.find(
            (row) =>
              !started(row) &&
              !partialDates[`${row.rowId}.startDate`] &&
              !partialDates[`${row.rowId}.endDate`],
          );
          const row = existing ?? emptyRow();
          if (!existing) setEntries((rows) => [...rows, row]);
          focusEntry(row.rowId);
        }}
        label="+ Add Education"
      />

      {errors.general && (
        <p className="text-sm text-red-700 dark:text-red-400 mb-4 p-3 bg-red-50 dark:bg-red-900/30 rounded-lg">
          {errors.general}
        </p>
      )}

      <div ref={entriesContainerRef}>
        {orderedEntries.map(({ row, index: idx }) => (
          <ExpandableCard
            id={`entry-education-${idx}`}
            key={row.rowId}
            entryId={row.rowId}
            expandRequest={focusRequest.rowId === row.rowId ? focusRequest.tick : 0}
            summary={entrySummary(row)}
            badge={
              row.isCurrent ? (
                <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/30 dark:text-green-400">
                  Current
                </span>
              ) : undefined
            }
            subtitle={row.fieldOfStudy || undefined}
            confirmDelete={
              started(row) ||
              !!partialDates[`${row.rowId}.startDate`] ||
              !!partialDates[`${row.rowId}.endDate`]
            }
            deleteLabel={entries.length === 1 ? 'Clear' : 'Delete'}
            onDelete={() => {
              setEntries((rows) =>
                rows.length === 1 ? [emptyRow()] : rows.filter((_, i) => i !== idx),
              );
              setErrors((errors) => removeEntryErrors(errors, idx));
              setPartialDates((dates) =>
                Object.fromEntries(
                  Object.entries(dates).filter(([key]) => !key.startsWith(`${row.rowId}.`)),
                ),
              );
            }}
            defaultExpanded={!row.institution}
            invalid={Object.entries(errors).some(
              ([key, value]) => key.startsWith(`${idx}.`) && !!value,
            )}
          >
            <ProfileFields
              index={idx}
              scope="education"
              values={{ ...row }}
              renderers={{
                institution: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.institution`]}
                  >
                    <input
                      className={cls(errors[`${idx}.institution`])}
                      id={field.inputId}
                      value={row.institution}
                      onChange={(e) => update(idx, 'institution', e.target.value)}
                      onBlur={() => handleEntryBlur(idx, 'institution')}
                      placeholder="University of California, Berkeley"

                    />
                  </FormField>
                ),
                degree: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.degree`]}
                  >
                    <input
                      className={cls(errors[`${idx}.degree`])}
                      id={field.inputId}
                      value={row.degree}
                      onChange={(e) => update(idx, 'degree', e.target.value)}
                      onBlur={() => handleEntryBlur(idx, 'degree')}
                      placeholder="Bachelor of Science"

                    />
                  </FormField>
                ),
                fieldOfStudy: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.fieldOfStudy`]}
                  >
                    <input
                      className={cls(errors[`${idx}.fieldOfStudy`])}
                      id={field.inputId}
                      value={row.fieldOfStudy}
                      onChange={(e) => update(idx, 'fieldOfStudy', e.target.value)}
                      onBlur={() => handleEntryBlur(idx, 'fieldOfStudy')}
                      placeholder="Computer Science"

                    />
                  </FormField>
                ),
                startDate: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.startDate`]}
                  >
                    <MonthYearPicker
                      id={field.inputId}
                      onPartialChange={(partial) =>
                        setPartialDates((previous) => ({
                          ...previous,
                          [`${row.rowId}.startDate`]: partial,
                        }))
                      }
                      value={row.startDate}
                      onChange={(v) => update(idx, 'startDate', v)}
                      onYearChange={(y) => handleYearChange(idx, 'startDate', y)}
                      onBlur={(m, y) => handleDateBlur(idx, 'startDate', m, y)}
                      error={errors[`${idx}.startDate`]}
                      monthOptional
                    />
                  </FormField>
                ),
                endDate: (field) => (
                  <FormField
                    label={row.isCurrent ? (field.activeLabel ?? field.label) : field.label}
                    required={!row.isCurrent}
                    error={errors[`${idx}.endDate`]}
                  >
                    <MonthYearPicker
                      id={field.inputId}
                      onPartialChange={(partial) =>
                        setPartialDates((previous) => ({
                          ...previous,
                          [`${row.rowId}.endDate`]: partial,
                        }))
                      }
                      value={row.endDate ?? ''}
                      onChange={(v) => update(idx, 'endDate', v)}
                      onYearChange={(y) => handleYearChange(idx, 'endDate', y)}
                      onBlur={(m, y) => handleDateBlur(idx, 'endDate', m, y)}
                      error={errors[`${idx}.endDate`]}
                      monthOptional
                    />
                  </FormField>
                ),
                isCurrent: (field) => (
                  <label className="flex items-center gap-2 mb-4 cursor-pointer">
                    <input
                      id={field.inputId}
                      type="checkbox"
                      checked={row.isCurrent}
                      onChange={(e) => update(idx, 'isCurrent', e.target.checked)}
                      className="rounded border-gray-300 dark:border-gray-600 text-blue-600 dark:text-blue-400"
                    />
                    <span className="text-sm text-gray-700 dark:text-gray-300">{field.label}</span>
                  </label>
                ),
                grade: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.grade`]}
                  >
                    <input
                      id={field.inputId}
                      className={cls()}
                      value={row.grade ?? ''}
                      onChange={(e) => update(idx, 'grade', e.target.value)}
                      placeholder="3.8 / 4.0"
                    />
                  </FormField>
                ),
                description: (field) => (
                  <FormField
                    label={field.label}
                    required={field.required}
                    error={errors[`${idx}.description`]}
                    characterLimit={field.maxLength}
                  >
                    <textarea
                      id={field.inputId}
                      className={`${cls()} min-h-24`}
                      value={row.description ?? ''}
                      onChange={(e) => update(idx, 'description', e.target.value)}
                      placeholder="Honors, thesis, relevant coursework…"
                    />
                  </FormField>
                ),
              }}
            />
          </ExpandableCard>
        ))}
      </div>
      {/* entriesContainerRef */}

      <SaveButton onClick={handleSave} saving={saving} label="Save" />
    </div>
  );
}
