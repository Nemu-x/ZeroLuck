import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const local = '.tools/wasm-bindgen.exe';
const bindgen = existsSync(local) ? local : 'wasm-bindgen';
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });

run('cargo', ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown', '-p', 'wasm-engine']);
run(bindgen, [
  '--target', 'web',
  '--out-dir', 'packages/engine/pkg',
  'target/wasm32-unknown-unknown/release/wasm_engine.wasm',
]);
