// Where things live: the working folder (.cache/live3d, or LIVE3D_WORK) and the files the site loads. See live_paths.py.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LIVE = path.join(path.resolve(process.env.LIVE3D_WORK || path.join(repo, '.cache', 'live3d')), '/');
export const WEB = path.join(repo, 'public', 'live3d', '/');
export const MODELS = path.join(repo, 'public', 'models', '/');
