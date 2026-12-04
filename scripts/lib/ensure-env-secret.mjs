import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ENV_VAR_NAME_REGEX = /^[A-Z][A-Z0-9_]*$/;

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
 * Ensures the given environment secret is defined either in the provided env object
 * or in `<rootDir>/.env`. Never logs or returns the secret value.
 *
 * @param {{ name: string, rootDir: string, env?: Record<string, string | undefined> }} options
 * @returns {{ generated: boolean, source: 'env' | 'file' | 'generated' }}
 */
export function ensureEnvSecret({ name, rootDir, env = process.env } = {}) {
  if (typeof name !== 'string' || !ENV_VAR_NAME_REGEX.test(name)) {
    throw new Error('ensureEnvSecret requires a valid uppercase env var name');
  }

  if (!rootDir) {
    throw new Error('ensureEnvSecret requires rootDir');
  }

  if (typeof env?.[name] === 'string' && env[name].trim().length > 0) {
    return { generated: false, source: 'env' };
  }

  const envPath = path.join(rootDir, '.env');
  const fileExists = fs.existsSync(envPath);

  if (!fileExists) {
    const secret = crypto.randomBytes(48).toString('hex');
    fs.mkdirSync(path.dirname(envPath), { recursive: true });
    fs.writeFileSync(envPath, `${name}=${secret}\n`, 'utf-8');
    return { generated: true, source: 'generated' };
  }

  const content = fs.readFileSync(envPath, 'utf-8');
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const lineRegex = new RegExp(`^\\s*${name}\\s*=(.*)$`);

  let secretLineIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(lineRegex);
    if (match) {
      secretLineIndex = i;
      const value = extractNormalizedValue(match[1]);
      if (value.length > 0) {
        return { generated: false, source: 'file' };
      }
    }
  }

  const secret = crypto.randomBytes(48).toString('hex');
  const newLine = `${name}=${secret}`;

  let updatedContent;
  if (secretLineIndex !== -1) {
    lines[secretLineIndex] = newLine;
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
