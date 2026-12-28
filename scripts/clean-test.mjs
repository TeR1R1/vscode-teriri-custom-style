import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outTestDir = path.resolve(__dirname, '..', 'out-test');

fs.rmSync(outTestDir, { recursive: true, force: true });
