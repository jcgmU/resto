import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const JWT_SECRET_LINE_REGEX = /^\s*JWT_SECRET\s*=(.*)$/;

function extractNormalizedValue(rawValue) {
  let value = rawValue.trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

/**
 * Ensures JWT_SECRET is defined either in the provided env object or in `<rootDir>/.env`.
 * Never logs or returns the secret value.
 *
 * @param {{ rootDir: string, env?: Record<string, string | undefined> }} options
 * @returns {{ generated: boolean, source: 'env' | 'file' | 'generated' }}
 */
export function ensureJwtSecret({ rootDir, env = process.env } = {}) {
  if (!rootDir) {
    throw new Error('ensureJwtSecret requires rootDir');
  }

  if (typeof env?.JWT_SECRET === 'string' && env.JWT_SECRET.trim().length > 0) {
    return { generated: false, source: 'env' };
  }

  const envPath = path.join(rootDir, '.env');
  const fileExists = fs.existsSync(envPath);

  if (!fileExists) {
    const secret = crypto.randomBytes(48).toString('hex');
    fs.mkdirSync(path.dirname(envPath), { recursive: true });
    fs.writeFileSync(envPath, `JWT_SECRET=${secret}\n`, 'utf-8');
    return { generated: true, source: 'generated' };
  }

  const content = fs.readFileSync(envPath, 'utf-8');
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);

  let jwtLineIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(JWT_SECRET_LINE_REGEX);
    if (match) {
      jwtLineIndex = i;
      const value = extractNormalizedValue(match[1]);
      if (value.length > 0) {
        return { generated: false, source: 'file' };
      }
    }
  }

  const secret = crypto.randomBytes(48).toString('hex');
  const newLine = `JWT_SECRET=${secret}`;

  let updatedContent;
  if (jwtLineIndex !== -1) {
    lines[jwtLineIndex] = newLine;
    updatedContent = lines.join(eol);
  } else if (content.length === 0) {
    updatedContent = `${newLine}${eol}`;
  } else if (content.endsWith('\n')) {
    updatedContent = `${content}${newLine}${eol}`;
  } else {
    updatedContent = `${content}${eol}${newLine}${eol}`;
  }

  fs.writeFileSync(envPath, updatedContent, 'utf-8');
  return { generated: true, source: 'generated' };
}
