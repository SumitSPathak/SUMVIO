import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
for (const name of ['.env.local', '.env']) {
  dotenv.config({ path: fileURLToPath(new URL('../../' + name, import.meta.url)) });
}
