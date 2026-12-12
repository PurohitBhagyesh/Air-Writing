import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceWasmDir = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const targetWasmDir = path.join(rootDir, 'public', 'mediapipe', 'wasm');

if (fs.existsSync(sourceWasmDir)) {
  fs.mkdirSync(targetWasmDir, { recursive: true });
  fs.cpSync(sourceWasmDir, targetWasmDir, { recursive: true });
}

if (fs.existsSync(path.join(rootDir, '.git')) && fs.existsSync(path.join(rootDir, '.githooks'))) {
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
      cwd: rootDir,
      stdio: 'ignore',
    });
  } catch {
    // Ignore if git binary is unavailable in minimal build environments.
  }
}
