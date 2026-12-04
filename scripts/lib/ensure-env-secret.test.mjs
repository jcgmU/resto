import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureEnvSecret } from './ensure-env-secret.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HEX_96_REGEX = /^[0-9a-f]{96}$/;

function extractEnvValue(content, varName) {
  const regex = new RegExp(`^\\s*${varName}\\s*=(.*)$`, 'm');
  const match = content.match(regex);
  return match ? match[1].trim() : null;
}

function normalizeAssignedValue(rawValue) {
  let value = rawValue.trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

describe('ensureEnvSecret', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-env-secret-'));
  });

  afterEach(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  for (const invalidName of ['lowercase', '123BAD', 'A-B', '', '  ', 'FOO BAR']) {
    it(`rejects invalid secret name ${JSON.stringify(invalidName)}`, () => {
      assert.throws(() => {
        ensureEnvSecret({ name: invalidName, rootDir: tmpDir, env: {} });
      }, /Error|name/i);
    });
  }

  it('generates INTERNAL_SHARED_SECRET (96 hex chars) without touching existing JWT_SECRET or leaking the value', () => {
    const envPath = path.join(tmpDir, '.env');
    const existingJwt = 'a'.repeat(96);
    const initialContent = `POSTGRES_USER=postgres\nJWT_SECRET=${existingJwt}\n`;
    fs.writeFileSync(envPath, initialContent, 'utf-8');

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
      result = ensureEnvSecret({
        name: 'INTERNAL_SHARED_SECRET',
        rootDir: tmpDir,
        env: {},
      });
    } finally {
      console.log = origLog;
      console.info = origInfo;
      console.warn = origWarn;
      console.error = origError;
    }

    assert.equal(result.generated, true);
    assert.equal(result.source, 'generated');

    const updatedContent = fs.readFileSync(envPath, 'utf-8');
    assert.equal(extractEnvValue(updatedContent, 'JWT_SECRET'), existingJwt);

    const internalSecret = extractEnvValue(updatedContent, 'INTERNAL_SHARED_SECRET');
    assert.equal(Boolean(internalSecret), true, 'INTERNAL_SHARED_SECRET should be written to .env');
    assert.match(internalSecret, HEX_96_REGEX);
    assert.notEqual(internalSecret, existingJwt);

    const serializedResult = JSON.stringify(result);
    assert.equal(serializedResult.includes(internalSecret), false, 'Return value must not leak secret');
    for (const msg of loggedMessages) {
      assert.equal(msg.includes(internalSecret), false, 'Console output must not leak secret');
    }
  });

  it('respects an existing INTERNAL_SHARED_SECRET in env without creating or modifying .env', () => {
    const envPath = path.join(tmpDir, '.env');
    const result = ensureEnvSecret({
      name: 'INTERNAL_SHARED_SECRET',
      rootDir: tmpDir,
      env: { INTERNAL_SHARED_SECRET: 'already-set-in-env' },
    });

    assert.equal(result.generated, false);
    assert.equal(result.source, 'env');
    assert.equal(fs.existsSync(envPath), false);
  });

  it('respects an existing non-empty INTERNAL_SHARED_SECRET in .env without modifying the file', () => {
    const envPath = path.join(tmpDir, '.env');
    const initialContent =
      'JWT_SECRET=existing-jwt\nINTERNAL_SHARED_SECRET=existing-internal-secret\nREDIS_PORT=6379\n';
    fs.writeFileSync(envPath, initialContent, 'utf-8');

    const result = ensureEnvSecret({
      name: 'INTERNAL_SHARED_SECRET',
      rootDir: tmpDir,
      env: {},
    });

    assert.equal(result.generated, false);
    assert.equal(result.source, 'file');
    assert.equal(fs.readFileSync(envPath, 'utf-8'), initialContent);
  });

  for (const [label, emptyLine] of [
    ['empty assignment (INTERNAL_SHARED_SECRET=)', 'INTERNAL_SHARED_SECRET='],
    ['whitespace only (INTERNAL_SHARED_SECRET=   )', 'INTERNAL_SHARED_SECRET=   '],
    ['empty double quotes (INTERNAL_SHARED_SECRET="")', 'INTERNAL_SHARED_SECRET=""'],
    ["empty single quotes (INTERNAL_SHARED_SECRET='')", "INTERNAL_SHARED_SECRET=''"],
  ]) {
    it(`replaces ${label} with a 96-char hex secret while preserving other lines`, () => {
      const envPath = path.join(tmpDir, '.env');
      const initialContent = [
        'JWT_SECRET=existing-jwt',
        emptyLine,
        'POSTGRES_USER=postgres',
        '',
      ].join('\n');
      fs.writeFileSync(envPath, initialContent, 'utf-8');

      const result = ensureEnvSecret({
        name: 'INTERNAL_SHARED_SECRET',
        rootDir: tmpDir,
        env: {},
      });

      assert.equal(result.generated, true);
      assert.equal(result.source, 'generated');

      const updatedContent = fs.readFileSync(envPath, 'utf-8');
      const lines = updatedContent.trimEnd().split('\n');
      assert.equal(lines.length, 3);
      assert.equal(lines[0], 'JWT_SECRET=existing-jwt');
      assert.equal(lines[2], 'POSTGRES_USER=postgres');

      const secret = extractEnvValue(lines[1], 'INTERNAL_SHARED_SECRET');
      assert.equal(Boolean(secret), true);
      assert.match(secret, HEX_96_REGEX);
    });
  }

  it('is idempotent on consecutive runs over the same directory', () => {
    const envPath = path.join(tmpDir, '.env');

    const first = ensureEnvSecret({
      name: 'INTERNAL_SHARED_SECRET',
      rootDir: tmpDir,
      env: {},
    });
    assert.equal(first.generated, true);
    assert.equal(first.source, 'generated');
    const contentAfterFirst = fs.readFileSync(envPath, 'utf-8');

    const second = ensureEnvSecret({
      name: 'INTERNAL_SHARED_SECRET',
      rootDir: tmpDir,
      env: {},
    });
    assert.equal(second.generated, false);
    assert.equal(second.source, 'file');
    const contentAfterSecond = fs.readFileSync(envPath, 'utf-8');

    assert.equal(contentAfterSecond, contentAfterFirst);
  });

  it('versioned .env templates do not assign values to INTERNAL_SHARED_SECRET or JWT_SECRET', () => {
    const trackedFiles = execFileSync('git', ['ls-files'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const templateFiles = trackedFiles.filter((relPath) => {
      const baseName = path.basename(relPath);
      return baseName.includes('.env') && /\.(example|sample|template)$/.test(baseName);
    });

    assert.equal(
      templateFiles.includes('.env.example'),
      true,
      'Expected root .env.example to be tracked in git'
    );

    for (const relPath of templateFiles) {
      const fullPath = path.join(REPO_ROOT, relPath);
      const content = fs.readFileSync(fullPath, 'utf-8');
      const lines = content.split(/\r?\n/);

      for (const line of lines) {
        const match = line.match(/^\s*(INTERNAL_SHARED_SECRET|JWT_SECRET)\s*=(.*)$/);
        if (!match) continue;
        const varName = match[1];
        const hasAssignedValue = normalizeAssignedValue(match[2]).length > 0;
        assert.equal(
          hasAssignedValue,
          false,
          `${relPath} must not assign a non-empty value to ${varName}`
        );
      }
    }
  });
});
