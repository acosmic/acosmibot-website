// Locates the immutable server engines in the sibling acosmibot-api checkout.
// Order: $EH_API_DIR, then the main layout (acosmibot-dev/acosmibot-website next to
// acosmibot-api), then the worktree layout (acosmibot-dev/worktrees/<name>).
import { existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const candidates = [process.env.EH_API_DIR, join(websiteRoot, '../acosmibot-api'), join(websiteRoot, '../../acosmibot-api')].filter(Boolean);
export const API_DIR = candidates.find(dir => existsSync(join(dir, 'api/game_engines'))) ?? null;
export const SKIP_NO_API = 'acosmibot-api checkout not found (set EH_API_DIR to run this test)';
export const enginePath = version => API_DIR ? join(API_DIR, `api/game_engines/event_horizon_v${version}.mjs`) : null;
export const hasEngine = version => !!API_DIR && existsSync(enginePath(version));
export async function loadEngine(version) { return hasEngine(version) ? import(pathToFileURL(enginePath(version)).href) : null; }
