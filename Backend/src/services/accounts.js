import { HttpError } from '../errors.js';

/** Rules for account details, shared by signup and the admin panel. */
export function text(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} is required`);
  return value;
}

export function checkName(value) {
  const name = text(value, 'Name').trim();
  if (name.length > 40) throw new HttpError(400, 'Name must be 40 characters or less');
  return name;
}

export function checkNewPassword(value) {
  const password = text(value, 'Password');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  // bcrypt ignores everything after 72 bytes.
  if (Buffer.byteLength(password) > 72) throw new HttpError(400, 'Password is too long');
  return password;
}
