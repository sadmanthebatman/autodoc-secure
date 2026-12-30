import 'server-only';
import { randomBytes } from './security/crypto/bytes';

/** Random ids cannot be guessed or counted, unlike ids based on the clock. */
export const newId = (prefix: string) => `${prefix}-${randomBytes(9).toString('hex')}`;
