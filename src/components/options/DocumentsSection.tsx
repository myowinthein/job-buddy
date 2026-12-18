import { feedback } from '@/src/ui/feedback';
import { ProfileFields } from './shared/ProfileFields';
import { ProfileDisclosure } from './shared/ProfileDisclosure';
import type { CatalogField } from '@/src/profile/fieldCatalog';
import { stableDisclosureFocus } from './shared/stableControlFocus';
import { SectionHeader } from './shared/SectionHeader';
import { useState, useRef, useEffect, type DragEvent } from 'react';
import { DOCUMENT_FILE_SIZE_LABEL, documentFileSizeError } from '@/src/utils/documentLimits';
import type { Profile, DocumentEntry, DocumentFile } from '@/src/types/profile';
import { useToast } from '@/src/components/ui/useToast';
import { FormField } from './shared/FormField';
import { saveSection } from './shared/saveSection';
import { fieldCls } from './shared/fieldCls';
import { SaveButton } from './shared/SaveButton';
import { useSectionDraft } from './shared/useSectionDraft';
import { isValidProfileUrl, profileUrlLengthError } from '@/src/utils/profileInputValidation';
import { withScheme } from '@/src/utils/url';
import { downloadDocumentFile, viewDocumentPdf } from '@/src/utils/documentFiles';
import { Download, Eye } from 'lucide-react';
import { ConfirmRemoveButton } from './shared/ConfirmRemoveButton';

interface Props {
  profile: Partial<Profile>;
  onSave: (updates: Partial<Profile>) => Promise<void>;
}
interface DocState {
  url: string;
  file: DocumentFile | null;
  reading: boolean;
  dragOver: boolean;
  sizeError: string;
  typeError: string;
  readError: string;
  urlError: string;
}
function initDocState(entry?: DocumentEntry): DocState {
  return {
    url: entry?.url ?? '',
    file: entry?.file ?? null,
    reading: false,
    dragOver: false,
    sizeError: '',
    typeError: '',
    readError: '',
    urlError: '',
  };
}
const urlError = (value: string) =>
  profileUrlLengthError(value) || (value.trim() && !isValidProfileUrl(value) ? 'Enter a valid URL' : '');
function toEntry(state: DocState): DocumentEntry {
  return {
    ...(state.url.trim() ? { url: withScheme(state.url.trim()) } : {}),
    ...(state.file ? { file: state.file } : {}),
  };
}
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function DocUploader({
  definition,
  state,
  onChange,
  fileButtonId,
}: {
  definition: CatalogField;
  state: DocState;
  onChange: (updates: Partial<DocState>) => void;
  fileButtonId?: string;
}) {
  const label = definition.label;
  const urlLabel = definition.inputLabel;
  const inputRef = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [fileActionError, setFileActionError] = useState('');
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const handleFile = async (file: File) => {
    setFileActionError('');
    const current = ++generation.current;
    if (
      !['.pdf', '.doc', '.docx'].some((extension) => file.name.toLowerCase().endsWith(extension))
    ) {
      onChange({
        typeError: 'Choose a PDF or Word file.',
        reading: false,
      });
      return;
    }
    const sizeError = documentFileSizeError(file.size);
    if (sizeError) {
      onChange({ sizeError, typeError: '', reading: false });
      return;
    }
    onChange({ reading: true, typeError: '', sizeError: '', readError: '' });
    try {
      const base64 = await fileToBase64(file);
      if (current === generation.current)
        onChange({ file: { name: file.name, size: file.size, base64 }, reading: false });
    } catch {
      if (current === generation.current)
        onChange({ readError: 'Could not read this file. Choose it again.', reading: false });
    }
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    onChange({ dragOver: false });
    const file = event.dataTransfer.files[0];
    if (file) void handleFile(file);
  };
  const handleFileAction = (action: 'view' | 'download') => {
    if (!state.file) return;
    try {
      if (action === 'view') viewDocumentPdf(state.file);
      else downloadDocumentFile(state.file);
      setFileActionError('');
    } catch {
      setFileActionError('Could not read this file. Try uploading it again.');
    }
  };
  const fileActionCls =
    'inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 text-action';
  return (
    <section
      aria-label={label}
      className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg mb-4"
    >
      {urlLabel && (
        <>
          {definition.key !== 'portfolio' && (
            <h3 className="font-semibold text-sm text-gray-800 dark:text-gray-200 mb-3">{label}</h3>
          )}
          <FormField label={urlLabel} required={definition.required} error={state.urlError}>
            <input
              id={definition.inputId}
              type="url"
              className={fieldCls(state.urlError)}
              value={state.url}
              onChange={(event) => onChange({ url: event.target.value, urlError: '' })}
              onBlur={() => onChange({ urlError: urlError(state.url) })}
              placeholder="https://drive.google.com/file/..."
            />
          </FormField>
        </>
      )}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          onChange({ dragOver: true });
        }}
        onDragLeave={() => onChange({ dragOver: false })}
        onDrop={drop}
        className={`border-2 border-dashed rounded-lg p-4 ${state.dragOver ? 'border-blue-400 bg-blue-50 dark:bg-blue-900/30' : 'border-gray-300 dark:border-gray-600'}`}
      >
        {state.file && (
          <div className="mb-3">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200 break-all">
              {state.file.name}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {(state.file.size / 1024).toFixed(1)} KB
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              {state.file.name.toLowerCase().endsWith('.pdf') && (
                <button
                  type="button"
                  className={fileActionCls}
                  onClick={() => handleFileAction('view')}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  View PDF
                </button>
              )}
              <button
                type="button"
                className={fileActionCls}
                onClick={() => handleFileAction('download')}
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Download
              </button>
              <ConfirmRemoveButton
                text
                title="Remove file"
                action="Remove"
                onConfirm={() => {
                  generation.current++;
                  setFileActionError('');
                  onChange({ file: null, reading: false, readError: '' });
                }}
              />
            </div>
          </div>
        )}
        <button
          id={fileButtonId}
          type="button"
          disabled={state.reading}
          onClick={() => inputRef.current?.click()}
          className="px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          {state.reading ? 'Reading file…' : state.file ? 'Replace file' : 'Upload file'}
        </button>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          PDF or Word · max {DOCUMENT_FILE_SIZE_LABEL}
        </p>
        <input
          ref={inputRef}
          aria-label={`Upload ${label}`}
          type="file"
          tabIndex={-1}
          accept=".pdf,.doc,.docx"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void handleFile(file);
          }}
        />
      </div>
      {[state.sizeError, state.typeError, state.readError, fileActionError]
        .filter(Boolean)
        .map((error) => (
          <p key={error} role="alert" className="text-xs text-red-700 dark:text-red-400 mt-2">
            {error}
          </p>
        ))}
    </section>
  );
}
export function DocumentsSection({ profile, onSave }: Props) {
  const [cv, setCv] = useState(() => initDocState(profile.documents?.cv));
  const [coverLetter, setCoverLetter] = useState(() =>
    initDocState(profile.documents?.coverLetter),
  );
  const [portfolio, setPortfolio] = useState(() =>
    initDocState({ url: profile.documents?.portfolio?.fileUrl, file: profile.documents?.portfolio?.file }),
  );
  const coverRef = useRef<HTMLDetailsElement>(null);
  const portfolioRef = useRef<HTMLDetailsElement>(null);
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const saveDraft = useSectionDraft(
    { cv: toEntry(cv), coverLetter: toEntry(coverLetter), portfolio: toEntry(portfolio) },
    onSave,
  );
  const handleSave = async () => {
    const cvError = urlError(cv.url);
    const coverError = urlError(coverLetter.url);
    const portfolioError = urlError(portfolio.url);
    setCv((value) => ({ ...value, urlError: cvError }));
    setCoverLetter((value) => ({ ...value, urlError: coverError }));
    setPortfolio((value) => ({ ...value, urlError: portfolioError }));
    if (coverError && coverRef.current) coverRef.current.open = true;
    if (portfolioError && portfolioRef.current) portfolioRef.current.open = true;
    if (cvError || coverError || portfolioError || cv.reading || coverLetter.reading || portfolio.reading) return;
    setSaving(true);
    const cover = toEntry(coverLetter);
    const portfolioUrl = profile.documents?.portfolio?.url;
    const { file, url: fileUrl } = toEntry(portfolio);
    await saveSection(
      saveDraft,
      {
        documents: {
          cv: toEntry(cv),
          coverLetter: Object.keys(cover).length ? cover : undefined,
          portfolio: portfolioUrl || fileUrl || file
            ? { url: portfolioUrl, fileUrl, file }
            : undefined,
        },
      },
      showToast,
      feedback.profileSaved,
    );
    setSaving(false);
  };
  return (
    <div>
      <SectionHeader sectionId="documents" />
      <ProfileFields
        scope="documents"
        renderers={{
          cv: (field) => (
            <DocUploader
              definition={field}
              state={cv}
              onChange={(updates) => setCv((value) => ({ ...value, ...updates }))}
            />
          ),
          coverLetter: (field) => (
            <ProfileDisclosure
              ref={coverRef}
              open={!!(coverLetter.file || coverLetter.url.trim())}
              className="mb-4"
            >
              <summary
                {...stableDisclosureFocus}
                className="cursor-pointer text-sm font-medium text-gray-800 dark:text-gray-200"
              >
                <span className="ml-2">{field.label}</span>
              </summary>
              <div className="mt-3">
                <DocUploader
                  definition={field}
                  state={coverLetter}
                  onChange={(updates) => setCoverLetter((value) => ({ ...value, ...updates }))}
                />
              </div>
            </ProfileDisclosure>
          ),
          portfolio: (field) => (
            <ProfileDisclosure
              ref={portfolioRef}
              open={!!(portfolio.file || portfolio.url.trim())}
              className="mb-4"
            >
              <summary {...stableDisclosureFocus} className="cursor-pointer text-sm font-medium text-gray-800 dark:text-gray-200">
                <span className="ml-2">{field.label}</span>
              </summary>
              <div className="mt-3">
                <DocUploader
                  definition={field}
                  state={portfolio}
                  fileButtonId="field-portfolio-file"
                  onChange={(updates) => setPortfolio((value) => ({ ...value, ...updates }))}
                />
              </div>
            </ProfileDisclosure>
          ),
        }}
      />
      <SaveButton
        onClick={handleSave}
        saving={saving || cv.reading || coverLetter.reading || portfolio.reading}
        label="Save"
      />
    </div>
  );
}
