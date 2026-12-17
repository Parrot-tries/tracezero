// Create local data directories that are git-ignored. Safe to run repeatedly.
// Used by database scripts so a fresh clone (or CI) works without manual mkdir.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

mkdirSync(resolve(process.cwd(), 'var'), { recursive: true });
mkdirSync(resolve(process.cwd(), 'var', 'evidence'), { recursive: true });
