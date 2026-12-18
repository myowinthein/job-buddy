import { describe, it, expect, vi } from 'vitest';
import { mapField, getFuzzyCacheSize } from './mapper';
import { CONF_FUZZY_THRESHOLD, CONF_FUZZY_STRONG_MULT, CONF_FUZZY_WEAK_MULT } from './constants';
import type { Profile } from '../types/profile';
import type { LearnedMappings } from '../types/storage';

// Avoids importing signals.ts (DOM-dependent); mapField never reads the element field.
function sig(overrides: Partial<{
  name: string; id: string; placeholder: string; autocomplete: string;
  ariaLabel: string; label: string; nearbyText: string; type: string;
}> = {}) {
  return {
    element: null,
    name: '', id: '', placeholder: '', autocomplete: '',
    ariaLabel: '', label: '', nearbyText: '', type: 'text',
    ...overrides,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

const PROFILE: Profile = {
  id: 'test-id',
  personal: {
    firstName: 'Jane',
    lastName: 'Doe',
    nickname: 'Janey',
    email: 'jane@example.com',
    phone: { countryCode: 'TH', callingCode: '+66', number: '812345678' },
    gender: 'male',
    ethnicity: 'East Asian',
    veteranStatus: 'no',
    disabilityStatus: 'prefer_not_to_say',
  },
  address: { city: 'Bangkok', country: 'TH' },
  professional: {},
  salary: { current: { amount: 80000, currency: 'THB', period: 'monthly' }, expected: [] },
  workAuthorization: [],
  workHistory: [{ company: 'Acme', title: 'Senior Engineer', startDate: '2020-01', isCurrent: true }],
  education: [],
  languages: [],
  links: { linkedin: 'https://linkedin.com/in/jane' },
  documents: { cv: {} },
  derived: {
    fullName: 'Jane Doe',
    currentTitle: 'Senior Engineer',
    currentCompany: 'Acme',
    totalExperience: { totalMonths: 50, years: 4, months: 2, label: '4 years 2 months' },
  },
};

const NO_MAPPINGS: LearnedMappings = {};
const DOMAIN = 'example.com';

describe('mapField — Layer 0: Learned mappings', () => {
  it('returns a legacy string mapping with 0.97 confidence (trusted unconditionally)', () => {
    const mappings: LearnedMappings = { 'example.com': { 'customlabel': 'personal.firstName' } };
    const result = mapField(sig({ name: 'customlabel' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).toBe('learned');
    expect(result.confidence).toBe(0.97);
    expect(result.fieldPath).toBe('personal.firstName');
    expect(result.value).toBe('Jane');
  });

  it('does not apply learned mappings from a different domain', () => {
    const mappings: LearnedMappings = { 'other.com': { 'firstname': 'personal.lastName' } };
    const result = mapField(sig({ name: 'firstname' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).not.toBe('learned');
  });

  it('learned mapping takes priority over autocomplete', () => {
    const mappings: LearnedMappings = { 'example.com': { 'givenname': 'personal.lastName' } };
    const result = mapField(sig({ name: 'givenname', autocomplete: 'given-name' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).toBe('learned');
    expect(result.fieldPath).toBe('personal.lastName');
  });

  // ── Confidence / threshold tests ─────────────────────────────────────────

  it('does NOT promote a count:1 entry to Layer 0 (below threshold)', () => {
    const mappings: LearnedMappings = {
      'example.com': { 'customlabel': { path: 'personal.firstName', count: 1 } },
    };
    const result = mapField(sig({ name: 'customlabel' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).not.toBe('learned');
  });

  it('DOES promote a count:2 entry to Layer 0 (meets threshold)', () => {
    const mappings: LearnedMappings = {
      'example.com': { 'customlabel': { path: 'personal.firstName', count: 2 } },
    };
    const result = mapField(sig({ name: 'customlabel' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).toBe('learned');
    expect(result.fieldPath).toBe('personal.firstName');
    expect(result.confidence).toBe(0.97);
  });

  it('promotes a count well above threshold', () => {
    const mappings: LearnedMappings = {
      'example.com': { 'customlabel': { path: 'personal.email', count: 10 } },
    };
    const result = mapField(sig({ name: 'customlabel' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).toBe('learned');
    expect(result.fieldPath).toBe('personal.email');
  });

  it('falls through to dictionary when the only learned entry is below threshold', () => {
    const mappings: LearnedMappings = {
      'example.com': { 'email': { path: 'personal.firstName', count: 1 } }, // below threshold
    };
    // 'email' signal would hit dictionary (personal.email) if Layer 0 is skipped
    const result = mapField(sig({ name: 'email' }), PROFILE, mappings, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.email');
  });
});

describe('mapField — Layer 1: Autocomplete attribute', () => {
  it('maps given-name → personal.firstName at 0.95', () => {
    const result = mapField(sig({ autocomplete: 'given-name' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.firstName');
    expect(result.confidence).toBe(0.95);
    expect(result.value).toBe('Jane');
  });

  it('maps family-name → personal.lastName', () => {
    const result = mapField(sig({ autocomplete: 'family-name' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.lastName');
  });

  it('maps nickname → personal.nickname', () => {
    const result = mapField(sig({ autocomplete: 'nickname' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.nickname');
    expect(result.value).toBe('Janey');
  });

  it('maps email → personal.email', () => {
    const result = mapField(sig({ autocomplete: 'email' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.value).toBe('jane@example.com');
  });

  it('maps tel → personal.phone.full (full number including calling code)', () => {
    const result = mapField(sig({ autocomplete: 'tel' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.phone.full');
  });

  it('maps tel-national → personal.phone.number (local number only)', () => {
    const result = mapField(sig({ autocomplete: 'tel-national' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.phone.number');
  });

  it('maps tel-country-code → personal.phone.callingCode', () => {
    const result = mapField(sig({ autocomplete: 'tel-country-code' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('personal.phone.callingCode');
  });

  it('maps country → address.country', () => {
    const result = mapField(sig({ autocomplete: 'country' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('address.country');
  });

  it('maps postal-code → address.postalCode', () => {
    const result = mapField(sig({ autocomplete: 'postal-code' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('autocomplete');
    expect(result.fieldPath).toBe('address.postalCode');
  });
});

describe('mapField — Layer 2: Dictionary exact match', () => {
  it('matches "firstname" name signal → personal.firstName at 0.85', () => {
    const result = mapField(sig({ name: 'firstname' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.firstName');
    expect(result.confidence).toBe(0.85);
    expect(result.value).toBe('Jane');
  });

  it('matches "email" label signal → personal.email', () => {
    const result = mapField(sig({ label: 'Email' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.email');
  });

  it('matches "preferred name" label signal → personal.nickname', () => {
    const result = mapField(sig({ label: 'Preferred Name' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.nickname');
    expect(result.value).toBe('Janey');
  });

  it('matches "language" label signal → the unindexed languages.language marker', () => {
    // Left unindexed here — adjustLanguageMatches (languageResolution.ts)
    // assigns the real languages.N.language path once every field on the
    // page is scanned; mapField() alone has no page-wide visibility.
    const result = mapField(sig({ label: 'Language' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('languages.language');
  });

  it('matches "proficiency" label signal → the unindexed languages.proficiency marker', () => {
    const result = mapField(sig({ label: 'Proficiency' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('languages.proficiency');
  });

  it('matches "institution" label signal → the unindexed education.institution marker', () => {
    // Left unindexed here too — adjustEducationMatches (educationResolution.ts)
    // assigns the real education.N.institution path afterward.
    const result = mapField(sig({ label: 'Institution' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('education.institution');
  });

  it('matches "degree" label signal → the unindexed education.degree marker', () => {
    const result = mapField(sig({ label: 'Degree' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('education.degree');
  });

  it('matches "field of study" label signal → the unindexed education.fieldOfStudy marker', () => {
    const result = mapField(sig({ label: 'Field of Study' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('education.fieldOfStudy');
  });

  it('matches "school start date" label signal → the unindexed education.startDate.formatted marker', () => {
    // Deliberately not a bare "Start Date" — that's ambiguous with work
    // history's identical wording and isn't given a deterministic exact-match
    // outcome by design; see the dictionary.ts comment on both date entries.
    const result = mapField(sig({ label: 'School Start Date' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('education.startDate.formatted');
  });

  it('matches "graduation date" label signal → the unindexed education.endDate.formatted marker', () => {
    const result = mapField(sig({ label: 'Graduation Date' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('education.endDate.formatted');
  });

  it('matches "currently enrolled" label signal → the unindexed education.isCurrent marker', () => {
    const result = mapField(sig({ label: 'Currently Enrolled' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('education.isCurrent');
  });

  it('matches "job title" label signal → the unindexed workHistory.title marker', () => {
    // Left unindexed here too — adjustWorkHistoryMatches
    // (workHistoryResolution.ts) assigns the real workHistory.N.title path.
    const result = mapField(sig({ label: 'Job Title' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('workHistory.title');
  });

  it('matches "employer" label signal → the unindexed workHistory.company marker', () => {
    const result = mapField(sig({ label: 'Employer' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.company');
  });

  it('matches "work city" label signal → the unindexed workHistory.location.city marker', () => {
    const result = mapField(sig({ label: 'Work City' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.location.city');
  });

  it('matches "work country" label signal → the unindexed workHistory.location.countryName marker', () => {
    const result = mapField(sig({ label: 'Work Country' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.location.countryName');
  });

  it('matches "job start date" label signal → the unindexed workHistory.startDate.formatted marker', () => {
    const result = mapField(sig({ label: 'Job Start Date' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.startDate.formatted');
  });

  it('matches "last day of work" label signal → the unindexed workHistory.endDate.formatted marker', () => {
    const result = mapField(sig({ label: 'Last Day of Work' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.endDate.formatted');
  });

  it('matches "currently employed" label signal → the unindexed workHistory.isCurrent marker', () => {
    const result = mapField(sig({ label: 'Currently Employed' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.isCurrent');
  });

  it('matches "job description" label signal → the unindexed workHistory.description marker', () => {
    const result = mapField(sig({ label: 'Job Description' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.description');
  });

  it('matches "work arrangement" label signal → the unindexed workHistory.arrangement marker', () => {
    const result = mapField(sig({ label: 'Work Arrangement' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('workHistory.arrangement');
  });

  it('lets an explicitly "current"-qualified label keep the strict derived.currentCompany semantics', () => {
    const result = mapField(sig({ label: 'Current Employer' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('derived.currentCompany');
  });

  it('matches "city" placeholder signal → address.city', () => {
    const result = mapField(sig({ placeholder: 'City' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('address.city');
    expect(result.value).toBe('Bangkok');
  });

  it('matches "linkedin" aria-label → links.linkedin', () => {
    const result = mapField(sig({ ariaLabel: 'LinkedIn' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('links.linkedin');
  });

  it('matches "phone" → personal.phone.full (combined, for single-field forms)', () => {
    const result = mapField(sig({ name: 'phone' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.phone.full');
  });

  it('matches "phonenumber" → personal.phone.number (local number for two-field forms)', () => {
    const result = mapField(sig({ name: 'phonenumber' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.phone.number');
  });

  it('matches "countrycode" → personal.phone.callingCode', () => {
    const result = mapField(sig({ name: 'countrycode' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.phone.callingCode');
  });

  it('matches "callingcode" → personal.phone.callingCode', () => {
    const result = mapField(sig({ name: 'callingcode' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.phone.callingCode');
  });

  it('matches "dateavailable" → professional.noticePeriod.availableDate', () => {
    const result = mapField(sig({ name: 'dateavailable' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('professional.noticePeriod.availableDate');
  });

  it('matches "availablefrom" → professional.noticePeriod.availableDate', () => {
    const result = mapField(sig({ label: 'Available From' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('professional.noticePeriod.availableDate');
  });

  it('matches "notice period" label signal → professional.noticePeriod.formatted, distinct from availableDate', () => {
    const result = mapField(sig({ label: 'Notice Period' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('professional.noticePeriod.formatted');
  });

  it('matches "portfoliowebsite" → documents.portfolio.url', () => {
    const result = mapField(sig({ label: 'Portfolio Website' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('matches "websiteblogorportfolio" → documents.portfolio.url', () => {
    const result = mapField(sig({ label: 'Website, Blog or Portfolio' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('matches "websiteblogportfolio" → documents.portfolio.url', () => {
    const result = mapField(sig({ label: 'Website / Blog / Portfolio' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('matches "gender" → personal.gender', () => {
    const result = mapField(sig({ label: 'Gender' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.gender');
    expect(result.value).toBe('male');
  });

  it('matches "sex" → personal.gender', () => {
    const result = mapField(sig({ label: 'Sex' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.gender');
  });

  it('matches "ethnicity" → personal.ethnicity', () => {
    const result = mapField(sig({ label: 'Ethnicity' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.ethnicity');
    expect(result.value).toBe('East Asian');
  });

  it('matches "race" → personal.ethnicity', () => {
    const result = mapField(sig({ label: 'Race' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.ethnicity');
  });

  it('matches "veteranstatus" → personal.veteranStatus', () => {
    const result = mapField(sig({ label: 'Veteran Status' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.veteranStatus');
    expect(result.value).toBe('no');
  });

  it('matches "disabilitystatus" → personal.disabilityStatus', () => {
    const result = mapField(sig({ label: 'Disability Status' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.disabilityStatus');
    expect(result.value).toBe('prefer_not_to_say');
  });
});

describe('mapField — documents.cv.file vs documents.cv.url disambiguation', () => {
  const withUrl = {
    ...PROFILE,
    documents: { cv: { url: 'https://drive.google.com/jane-cv', file: { name: 'jane-cv.pdf', size: 1024, base64: 'abc' } } },
  };

  it('keeps documents.cv.file for an actual file input', () => {
    const result = mapField(sig({ label: 'Resume', type: 'file' }), withUrl, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.cv.file');
    expect(result.value).toBe('jane-cv.pdf');
  });

  it('redirects to documents.cv.url for a text input sharing the same label', () => {
    const result = mapField(sig({ label: 'Resume', type: 'text' }), withUrl, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.cv.url');
    expect(result.value).toBe('https://drive.google.com/jane-cv');
  });

  it('redirects for a url-type input too', () => {
    const result = mapField(sig({ label: 'CV', type: 'url' }), withUrl, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('documents.cv.url');
  });

  it('never fills a text field with the raw filename, even with no url stored', () => {
    const fileOnly = { ...PROFILE, documents: { cv: { file: { name: 'jane-cv.pdf', size: 1024, base64: 'abc' } } } };
    const result = mapField(sig({ label: 'Resume', type: 'text' }), fileOnly, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('documents.cv.url');
    expect(result.value).toBeNull();
  });
});

describe('mapField — portfolio destinations', () => {
  const url = 'https://jane.dev';
  const fileUrl = 'https://files.example/Portfolio.pdf';
  const file = { name: 'Portfolio.pdf', size: 3, base64: 'YWJj' };
  const profile = { ...PROFILE, documents: { cv: {}, portfolio: { url, fileUrl, file } } };

  it.each([
    ['Portfolio Website', 'url', 'documents.portfolio.url', url],
    ['Portfolio', 'url', 'documents.portfolio.url', url],
    ['Link to your portfolio PDF', 'url', 'documents.portfolio.fileUrl', fileUrl],
    ['Portfolio Document URL', 'text', 'documents.portfolio.fileUrl', fileUrl],
    ['Upload your Portfolio PDF', 'file', 'documents.portfolio.file', file.name],
  ])('uses the correct value for %s (%s)', (label, type, fieldPath, value) => {
    expect(mapField(sig({ label, type }), profile, NO_MAPPINGS, DOMAIN)).toMatchObject({ fieldPath, value });
  });

  it('does not apply a legacy website mapping or fall back to the website for a PDF link', () => {
    const withoutFileUrl = { ...profile, documents: { cv: {}, portfolio: { url, file } } };
    const mappings = { [DOMAIN]: { portfoliopdfurl: 'documents.portfolio.url' } };
    expect(mapField(sig({ label: 'Portfolio PDF URL' }), withoutFileUrl, mappings, DOMAIN))
      .toMatchObject({ fieldPath: 'documents.portfolio.fileUrl', value: null });
  });
});

describe('mapField — signal priority: label beats name/id', () => {
  it('prefers label over name when they point to different fields', () => {
    // Real-world case: name="linkedin" on a "Website, Blog or Portfolio" field
    const result = mapField(
      sig({ name: 'linkedin', label: 'Website, Blog or Portfolio' }),
      PROFILE, NO_MAPPINGS, DOMAIN,
    );
    expect(result.fieldPath).toBe('documents.portfolio.url');
    expect(result.matchLayer).toBe('dictionary_exact');
  });

  it('prefers label over id when they conflict', () => {
    const result = mapField(
      sig({ id: 'linkedin', label: 'Portfolio Website' }),
      PROFILE, NO_MAPPINGS, DOMAIN,
    );
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('still matches name when label is absent', () => {
    const result = mapField(sig({ name: 'linkedin' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('links.linkedin');
  });
});

describe('mapField — autocomplete: url is not mapped to linkedin', () => {
  it('does not match autocomplete="url" to any field (falls through to dictionary)', () => {
    // url autocomplete is too generic — the label/name should decide the field.
    const result = mapField(sig({ autocomplete: 'url' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).not.toBe('autocomplete');
  });

  it('still maps autocomplete="url" field to portfolio when label says so', () => {
    const result = mapField(
      sig({ autocomplete: 'url', label: 'Portfolio Website' }),
      PROFILE, NO_MAPPINGS, DOMAIN,
    );
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('still maps autocomplete="url" field to linkedin when label says so', () => {
    const result = mapField(
      sig({ autocomplete: 'url', label: 'LinkedIn URL' }),
      PROFILE, NO_MAPPINGS, DOMAIN,
    );
    expect(result.fieldPath).toBe('links.linkedin');
  });
});

describe('mapField — Layer 3: Fuzzy match', () => {
  it('fuzzy-matches a near-miss signal to the correct profile field', () => {
    // "firstnam" is close to "firstname" in the dictionary
    const result = mapField(sig({ name: 'firstnam' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('personal.firstName');
    expect(result.matchLayer).toBe('fuzzy');
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('applies the STRONG multiplier when the fuzzy score exceeds the threshold', () => {
    // "firstnam" vs "firstname" → similarity 8/9 ≈ 0.8889 (> CONF_FUZZY_THRESHOLD).
    const result = mapField(sig({ name: 'firstnam' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('fuzzy');
    const score = 8 / 9; // 1 - levenshtein(1) / maxLen(9)
    expect(score).toBeGreaterThan(CONF_FUZZY_THRESHOLD);
    // confidence === score * CONF_FUZZY_STRONG_MULT
    expect(result.confidence).toBeCloseTo(score * CONF_FUZZY_STRONG_MULT, 6);
    // Sanity: strong tier stays below the green tint boundary.
    expect(result.confidence).toBeLessThan(0.85);
  });

  it('applies the WEAK multiplier when CONF_FILL <= score <= threshold', () => {
    // "compayn" vs dictionary "company" → similarity 5/7 ≈ 0.7143
    // (>= CONF_FILL and <= CONF_FUZZY_THRESHOLD → weak tier).
    const result = mapField(sig({ name: 'compayn' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('fuzzy');
    expect(result.fieldPath).toBe('workHistory.company');
    const score = 5 / 7; // 1 - levenshtein(2) / maxLen(7)
    expect(score).toBeGreaterThanOrEqual(0.60);           // CONF_FILL
    expect(score).toBeLessThanOrEqual(CONF_FUZZY_THRESHOLD);
    // confidence === score * CONF_FUZZY_WEAK_MULT
    expect(result.confidence).toBeCloseTo(score * CONF_FUZZY_WEAK_MULT, 6);
  });
});

describe('mapField — fuzzy cache is capped, not unbounded', () => {
  it('never grows past FUZZY_CACHE_MAX_ENTRIES (500) even after many unique fuzzy lookups', () => {
    for (let i = 0; i < 600; i++) {
      mapField(sig({ name: `unrecognizable-garbage-field-name-${i}` }), PROFILE, NO_MAPPINGS, DOMAIN);
    }
    expect(getFuzzyCacheSize()).toBeLessThanOrEqual(500);
  });
});

describe('mapField — Layer 3.5: Custom link labels', () => {
  const withCustomLinks = {
    ...PROFILE,
    links: {
      ...PROFILE.links,
      custom: [
        { label: 'GitHub', url: 'https://github.com/janedoe' },
        { label: 'Behance', url: 'https://behance.net/janedoe' },
      ],
    },
  };

  it('matches an exact label signal at CONF_DICT_EXACT', () => {
    const result = mapField(sig({ label: 'GitHub' }), withCustomLinks, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('custom_link');
    expect(result.fieldPath).toBe('links.custom.0.url');
    expect(result.confidence).toBe(0.85);
    expect(result.value).toBe('https://github.com/janedoe');
  });

  it('matches the correct entry among multiple custom links', () => {
    const result = mapField(sig({ label: 'Behance' }), withCustomLinks, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('links.custom.1.url');
    expect(result.value).toBe('https://behance.net/janedoe');
  });

  it('fuzzy-matches a close-but-not-exact label at a lower confidence', () => {
    // "guthub" vs "github" → similarity 5/6 ≈ 0.833 (single-char typo).
    const result = mapField(sig({ label: 'Guthub' }), withCustomLinks, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('custom_link');
    expect(result.fieldPath).toBe('links.custom.0.url');
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThan(0.85);
  });

  it('lets the static dictionary win over a same-named custom link', () => {
    const p = {
      ...PROFILE,
      links: { ...PROFILE.links, custom: [{ label: 'Portfolio', url: 'https://custom-portfolio.example' }] },
    };
    const result = mapField(sig({ label: 'Portfolio' }), p, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('documents.portfolio.url');
  });

  it('ignores a custom link entry with a blank label or url', () => {
    const p = {
      ...PROFILE,
      links: { ...PROFILE.links, custom: [{ label: '', url: 'https://x.example' }, { label: 'Medium', url: '' }] },
    };
    const result = mapField(sig({ label: 'Medium' }), p, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).not.toBe('custom_link');
  });

  it('does not affect fields unrelated to any custom link', () => {
    const result = mapField(sig({ name: 'firstname' }), withCustomLinks, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('dictionary_exact');
    expect(result.fieldPath).toBe('personal.firstName');
  });

  it('applies the WEAK multiplier when the custom-link fuzzy score is between CONF_FILL and the strong threshold', () => {
    // "beharse" vs "behance" → similarity 5/7 ≈ 0.7143 (>= CONF_FILL, < CONF_FUZZY_THRESHOLD).
    const result = mapField(sig({ label: 'Beharse' }), withCustomLinks, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('custom_link');
    expect(result.fieldPath).toBe('links.custom.1.url');
    const score = 5 / 7;
    expect(score).toBeGreaterThanOrEqual(0.60);
    expect(score).toBeLessThan(0.75);
    expect(result.confidence).toBeCloseTo(score * CONF_FUZZY_WEAK_MULT, 6);
  });
});

describe('mapField — Layer 4: Context (nearbyText)', () => {
  it('matches via nearbyText when primary signals produce no match', () => {
    const result = mapField(sig({ name: 'field1', nearbyText: 'city' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('context');
    expect(result.fieldPath).toBe('address.city');
    expect(result.confidence).toBe(0.70);
  });

  it('fuzzy-matches nearbyText when it does not exactly match a dictionary term', () => {
    // "citty" vs "city" → similarity 4/5 = 0.8 (>= CONF_FUZZY_THRESHOLD),
    // so this exercises the fuzzy branch, not the exact one above.
    const result = mapField(sig({ name: 'field1', nearbyText: 'citty' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('context');
    expect(result.fieldPath).toBe('address.city');
    // Layer 4 always reports CONF_CONTEXT regardless of exact vs fuzzy match.
    expect(result.confidence).toBe(0.70);
  });
});

describe('mapField — no match', () => {
  it('returns confidence 0 and null path when no signal matches', () => {
    const result = mapField(sig({ name: 'xyzcompletely123random' }), PROFILE, NO_MAPPINGS, DOMAIN);
    expect(result.matchLayer).toBe('none');
    expect(result.confidence).toBe(0);
    expect(result.fieldPath).toBeNull();
    expect(result.value).toBeNull();
  });

  it('returns null value when profile value is empty for a matched path', () => {
    const p = { ...PROFILE, links: { ...PROFILE.links, linkedin: '' } };
    const result = mapField(sig({ name: 'linkedin' }), p, NO_MAPPINGS, DOMAIN);
    expect(result.fieldPath).toBe('links.linkedin');
    expect(result.value).toBeNull();
  });
});

describe('recorded learned-mapping checks', () => {
  it.each([
    [undefined, 'no_match', 'dictionary_exact'],
    [{ path: 'personal.firstName', count: 1 }, 'unconfirmed', 'dictionary_exact'],
    [{ path: 'personal.firstName', count: 2 }, 'trusted', 'learned'],
    [{ path: 'personal.firstName', count: 2, inactive: true }, 'inactive', 'dictionary_exact'],
    [
      { path: 'personal.firstName', count: 2, question: 'Another question' },
      'incompatible',
      'dictionary_exact',
    ],
    ['personal.firstName', 'trusted', 'learned'],
  ] as const)('records %s without changing the selected match', (mapping, status, layer) => {
    const mappings: LearnedMappings = mapping ? { [DOMAIN]: { firstname: mapping } } : {};
    const observer = vi.fn();
    const signals = sig({ label: 'First name' });
    const match = mapField(signals, PROFILE, mappings, DOMAIN, observer);
    expect(match).toEqual(mapField(signals, PROFILE, mappings, DOMAIN));
    expect(match.matchLayer).toBe(layer);
    expect(observer).toHaveBeenCalledOnce();
    expect(observer.mock.calls[0][0].status).toBe(status);
    expect(JSON.stringify(observer.mock.calls)).not.toContain('Jane');
    if (typeof mapping === 'object' && status !== 'incompatible')
      expect(observer.mock.calls[0][0].confirmations).toBe(mapping.count);
  });
  it('records skipped checks for unsupported questions', () => {
    const observer = vi.fn();
    mapField(sig({ label: 'Emergency contact name' }), PROFILE, {}, DOMAIN, observer);
    expect(observer).toHaveBeenCalledWith({ status: 'not_checked' });
  });
  it('keeps a trusted empty match instead of claiming that Rules ran', () => {
    const observer = vi.fn();
    const profile = { ...PROFILE, personal: { ...PROFILE.personal, nickname: '' } };
    const match = mapField(
      sig({ label: 'Preferred name' }),
      profile,
      { [DOMAIN]: { preferredname: { path: 'personal.nickname', count: 2 } } },
      DOMAIN,
      observer,
    );
    expect(match.matchLayer).toBe('learned');
    expect(match.value).toBeNull();
    expect(observer).toHaveBeenCalledWith({
      status: 'trusted',
      profilePath: 'personal.nickname',
      confirmations: 2,
    });
  });
});
