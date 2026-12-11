import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const manifestPath = path.join(rootDir, 'crates', 'ballistics-core', 'Cargo.toml');
const wasmArtifact = path.join(
  rootDir,
  'crates',
  'ballistics-core',
  'target',
  'wasm32-unknown-unknown',
  'release',
  'ballistics_core.wasm'
);
const outDir = path.join(rootDir, 'src', 'lib', 'wasm', 'pkg');

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: rootDir, stdio: 'inherit' });
}

run('cargo', ['test', '--manifest-path', manifestPath, '--', '--test-threads=1']);
run('cargo', [
  'build',
  '--manifest-path',
  manifestPath,
  '--target',
  'wasm32-unknown-unknown',
  '--release'
]);
run('wasm-bindgen', ['--target', 'web', '--out-dir', outDir, wasmArtifact]);
