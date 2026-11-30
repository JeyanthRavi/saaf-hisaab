import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: false });
  if (result.error || result.status !== 0) {
    process.stderr.write('Voice setup could not finish. Install uv from https://docs.astral.sh/uv/ and retry npm run setup:voice.\n');
    process.exit(1);
  }
}
run('uv', ['venv', '.venv', '--python', '3.12', '--allow-existing']);
const python = path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
run('uv', ['pip', 'install', '--python', python, '-r', 'server/requirements.txt']);
run(python, ['server/prefetch_model.py']);
