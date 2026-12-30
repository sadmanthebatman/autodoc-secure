import { invalid } from './errors';

/** Reads a text field from request data, trimmed. */
export function text(value: unknown, label: string, { max = 200, optional = false } = {}): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result && !optional) throw invalid(`${label} is required`);
  if (result.length > max) throw invalid(`${label} must be at most ${max} characters`);
  return result;
}

export function number(value: unknown, label: string, { min = 0, max = 10_000_000 } = {}): number {
  const result = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof result !== 'number' || !Number.isFinite(result) || result < min || result > max) {
    throw invalid(`${label} must be a number from ${min} to ${max}`);
  }
  return result;
}

export function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (!options.includes(value as T)) throw invalid(`${label} must be one of: ${options.join(', ')}`);
  return value as T;
}

/** Links are shown in the page, so only web addresses are accepted (never "javascript:"). */
export const isWebLink = (value: unknown): value is string => typeof value === 'string' && /^https:\/\/\S{1,500}$/.test(value);
