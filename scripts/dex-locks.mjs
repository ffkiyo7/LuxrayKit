/**
 * Shared reader for scripts/dex-manual-locks.json.
 *
 * A lock is `{ kind, id, field, value, reason, source, lockedAt }`: a value confirmed by hand that
 * no generator may overwrite. showdown-champions-diff.mjs reports against it; the catalog
 * generators (generate-champions-moves.mjs, generate-ability-effects.mjs) re-apply it so a full
 * re-scrape cannot silently undo a reviewed Champions value.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCKS_PATH = resolve(dirname(fileURLToPath(import.meta.url)), 'dex-manual-locks.json');

export async function loadDexLocks() {
  const parsed = JSON.parse(await readFile(LOCKS_PATH, 'utf8'));
  return { locks: parsed.locks ?? [], idAliases: parsed.idAliases ?? {} };
}

/** Returns `row` with every locked scalar field of that kind/id applied. */
export function applyLockedFields(row, kind, locks) {
  let out = row;
  for (const lock of locks) {
    if (lock.kind !== kind || lock.id !== row.id || !(lock.field in row)) continue;
    if (out === row) out = { ...row };
    out[lock.field] = lock.value;
  }
  return out;
}
