// Fetches the one library file that isn't stored in this repository, and checks that it is the expected one.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '4.3.2', SHA256 = '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb';
const dir = mkdtempSync(join(tmpdir(), 'offcut-')), res = await fetch(`https://registry.npmjs.org/@huggingface/transformers/-/transformers-${VERSION}.tgz`);
if (!res.ok) throw new Error('Download failed: ' + res.status);
await writeFile(join(dir, 'p.tgz'), Buffer.from(await res.arrayBuffer()));
execFileSync('tar', ['-xzf', 'p.tgz', 'package/dist/transformers.min.js'], { cwd: dir });
const file = readFileSync(join(dir, 'package/dist/transformers.min.js'));
if (createHash('sha256').update(file).digest('hex') !== SHA256) throw new Error('The downloaded file is not the expected version.');
await writeFile(fileURLToPath(new URL('../app/ai/transformers.min.js', import.meta.url)), file);
console.log('Ready. Captions will work.');
