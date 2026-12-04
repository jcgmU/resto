import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureJwtSecret } from './ensure-jwt-secret.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV_TEMPLATE_PATH = path.join(REPO_ROOT, '.env.example');

const HEX_96_REGEX = /^[0-9a-f]{96}$/;

function extractJwtSecretFromContent(content) {
  const match = content.match(/^JWT_SECRET=(.*)$/m);
  return match ? match[1].trim() : null;
}

describe('ensureJwtSecret', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-jwt-secret-'));
  });

  afterEach(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('does not create or modify .env when JWT_SECRET is already set in env', () => {
    const envPath = path.join(tmpDir, '.env');
    const result = ensureJwtSecret({
      rootDir: tmpDir,
      env: { JWT_SECRET: 'already-set-in-environment' },
    });

    assert.equal(result.generated, false);
    assert.equal(result.source, 'env');
    assert.equal(fs.existsSync(envPath), false);
  });

  it('creates .env with a 96-char hex JWT_SECRET when .env is missing and never logs the secret', () => {
    const envPath = path.join(tmpDir, '.env');
    const loggedMessages = [];
    const origLog = console.log;
    const origInfo = console.info;
    const origWarn = console.warn;
    const origError = console.error;

    console.log = (...args) => loggedMessages.push(args.join(' '));
    console.info = (...args) => loggedMessages.push(args.join(' '));
    console.warn = (...args) => loggedMessages.push(args.join(' '));
    console.error = (...args) => loggedMessages.push(args.join(' '));

    let result;
    try {
      result = ensureJwtSecret({ rootDir: tmpDir, env: {} });
    } finally {
      console.log = origLog;
      console.info = origInfo;
      console.warn = origWarn;
      console.error = origError;
    }

    assert.equal(result.generated, true);
    assert.equal(result.source, 'generated');
    assert.equal(fs.existsSync(envPath), true);

    const content = fs.readFileSync(envPath, 'utf-8');
    const secret = extractJwtSecretFromContent(content);
    assert.ok(secret, 'JWT_SECRET line should exist in generated .env');
    assert.match(secret, HEX_96_REGEX);

    const serializedResult = JSON.stringify(result);
    assert.equal(serializedResult.includes(secret), false, 'Return value must not leak secret');
    for (const msg of loggedMessages) {
      assert.equal(msg.includes(secret), false, 'Console output must not leak secret');
    }
  });

  it('keeps an existing non-empty JWT_SECRET in .env untouched', () => {
    const envPath = path.join(tmpDir, '.env');
    const initialContent = 'POSTGRES_USER=postgres\nJWT_SECRET=my-existing-secret-value\nREDIS_PORT=6379\n';
    fs.writeFileSync(envPath, initialContent, 'utf-8');

    const result = ensureJwtSecret({ rootDir: tmpDir, env: {} });

    assert.equal(result.generated, false);
    assert.equal(result.source, 'file');
    assert.equal(fs.readFileSync(envPath, 'utf-8'), initialContent);
  });

  for (const [label, emptyLine] of [
    ['empty assignment (JWT_SECRET=)', 'JWT_SECRET='],
    ['whitespace only (JWT_SECRET=   )', 'JWT_SECRET=   '],
    ['empty double quotes (JWT_SECRET="")', 'JWT_SECRET=""'],
    ["empty single quotes (JWT_SECRET='')", "JWT_SECRET=''"],
  ]) {
    it(`replaces ${label} with a 96-char hex secret while preserving other lines`, () => {
      const envPath = path.join(tmpDir, '.env');
      const initialContent = [
        '# Database config',
        'POSTGRES_USER=postgres',
        emptyLine,
        'POSTGRES_PASSWORD=postgres',
        '',
      ].join('\n');
      fs.writeFileSync(envPath, initialContent, 'utf-8');

      const result = ensureJwtSecret({ rootDir: tmpDir, env: {} });

      assert.equal(result.generated, true);
      assert.equal(result.source, 'generated');

      const updatedContent = fs.readFileSync(envPath, 'utf-8');
      const lines = updatedContent.trimEnd().split('\n');
      assert.equal(lines.length, 4);
      assert.equal(lines[0], '# Database config');
      assert.equal(lines[1], 'POSTGRES_USER=postgres');
      assert.equal(lines[3], 'POSTGRES_PASSWORD=postgres');

      const secret = extractJwtSecretFromContent(lines[2]);
      assert.ok(secret, 'Replaced line should contain JWT_SECRET');
      assert.match(secret, HEX_96_REGEX);
    });
  }

  it('appends JWT_SECRET to an existing .env without JWT_SECRET and preserves existing lines', () => {
    const envPath = path.join(tmpDir, '.env');
    const initialContent = '# Existing vars\nPOSTGRES_USER=postgres\nREDIS_PORT=6379';
    fs.writeFileSync(envPath, initialContent, 'utf-8');

    const result = ensureJwtSecret({ rootDir: tmpDir, env: {} });

    assert.equal(result.generated, true);
    assert.equal(result.source, 'generated');

    const updatedContent = fs.readFileSync(envPath, 'utf-8');
    const lines = updatedContent.trimEnd().split('\n');
    assert.equal(lines[0], '# Existing vars');
    assert.equal(lines[1], 'POSTGRES_USER=postgres');
    assert.equal(lines[2], 'REDIS_PORT=6379');

    const secret = extractJwtSecretFromContent(lines[3]);
    assert.ok(secret, 'Appended line should contain JWT_SECRET');
    assert.match(secret, HEX_96_REGEX);
  });

  it('is idempotent on consecutive runs over the same directory', () => {
    const envPath = path.join(tmpDir, '.env');

    const first = ensureJwtSecret({ rootDir: tmpDir, env: {} });
    assert.equal(first.generated, true);
    assert.equal(first.source, 'generated');
    const contentAfterFirst = fs.readFileSync(envPath, 'utf-8');

    const second = ensureJwtSecret({ rootDir: tmpDir, env: {} });
    assert.equal(second.generated, false);
    assert.equal(second.source, 'file');
    const contentAfterSecond = fs.readFileSync(envPath, 'utf-8');

    assert.equal(contentAfterSecond, contentAfterFirst);
  });

  it('root .env.example template defines JWT_SECRET= with an empty value', () => {
    assert.equal(fs.existsSync(ENV_TEMPLATE_PATH), true);
    const templateContent = fs.readFileSync(ENV_TEMPLATE_PATH, 'utf-8');
    const match = templateContent.match(/^JWT_SECRET=(.*)$/m);
    assert.equal(Boolean(match), true, 'Root .env.example must contain a JWT_SECRET= line');
    const rawValueLength = match ? match[1].trim().length : -1;
    assert.equal(rawValueLength, 0, 'JWT_SECRET in root .env.example must be empty');
  });

  it('treats a copy of root .env.example in a temp dir as empty and generates a 96-char hex secret', () => {
    const envPath = path.join(tmpDir, '.env');
    fs.copyFileSync(ENV_TEMPLATE_PATH, envPath);

    const result = ensureJwtSecret({ rootDir: tmpDir, env: {} });

    assert.equal(result.generated, true);
    assert.equal(result.source, 'generated');

    const updatedContent = fs.readFileSync(envPath, 'utf-8');
    const secret = extractJwtSecretFromContent(updatedContent);
    assert.equal(Boolean(secret), true);
    assert.match(secret, HEX_96_REGEX);
    assert.equal(/^GATEWAY_PORT=4000\r?$/m.test(updatedContent), true);
  });
});
