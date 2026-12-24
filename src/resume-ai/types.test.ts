import { describe, it, expect } from 'vitest';
import { toGeminiModel, fallbackModels, DEFAULT_GEMINI_MODEL } from './types';

describe('fallbackModels', () => {
  it('follows with every other model once, in priority order', () => {
    expect(fallbackModels('gemini-helium')).toEqual([
      'gemini-helium',
      'gemini-3.5-flash-lite',
    ]);
  });

  it('keeps the priority order when the first model is chosen', () => {
    expect(fallbackModels('gemini-3.5-flash-lite')).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-helium',
    ]);
  });
});

describe('toGeminiModel', () => {
  it('preserves a saved Flash choice by resolving it to Helium', () => {
    expect(toGeminiModel('gemini-3.8-flash')).toBe('gemini-helium');
  });

  it('returns the stored value when it is a valid GeminiModel', () => {
    expect(toGeminiModel('gemini-helium')).toBe('gemini-helium');
  });

  it('falls back to the default for a stale/unknown model id', () => {
    expect(toGeminiModel('gemini-2.5-flash')).toBe(DEFAULT_GEMINI_MODEL);
  });

  it('falls back to the default for null', () => {
    expect(toGeminiModel(null)).toBe(DEFAULT_GEMINI_MODEL);
  });

  it('falls back to the default for undefined', () => {
    expect(toGeminiModel(undefined)).toBe(DEFAULT_GEMINI_MODEL);
  });
});
