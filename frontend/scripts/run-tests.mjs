import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const projects = ['shared-models', 'www', 'admin', 'owner', 'ops'];
const ngBin = join(import.meta.dirname, '..', 'node_modules', '@angular', 'cli', 'bin', 'ng.js');

for (const project of projects) {
  console.log(`\n=== Running unit tests for ${project} ===`);
  execFileSync(process.execPath, [ngBin, 'test', project, '--watch=false'], { stdio: 'inherit' });
}
