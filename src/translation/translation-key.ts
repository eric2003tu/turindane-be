import { createHash } from 'node:crypto';
import type { Language } from './mymemory.client.js';

/** The Translation table's id for a text in a language: SHA-256 of "<language>:<text>". */
export const translationKey = (to: Language, text: string) => createHash('sha256').update(`${to}:${text}`).digest('hex');
