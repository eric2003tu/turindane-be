import { randomBytes } from 'node:crypto';

/** A password for an account an administrator creates, shown to them once. */
export const temporaryPassword = () => randomBytes(9).toString('base64url');
