import type { GeminiModel } from './types';

export function generationConfigForModel(model: GeminiModel, thinkingLevel: 'low' | 'medium') {
  // Helium uses its default sampling settings. Flash-Lite defaults to minimal thinking.
  return model === 'gemini-helium' ? { thinkingConfig: { thinkingLevel } } : { temperature: 0 };
}
