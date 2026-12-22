// Creates an empty data/ folder so the dashboard switches from example data to your own.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = process.env.CREATOR_DATA_DIR
  ? path.resolve(process.env.CREATOR_DATA_DIR)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const collections = ['accounts', 'snapshots', 'posts', 'pillars', 'ideas', 'requests', 'creators', 'inspirations', 'formats'];

fs.mkdirSync(dataDir, { recursive: true });
for (const name of collections) {
  const file = path.join(dataDir, `${name}.json`);
  if (fs.existsSync(file)) {
    console.log(`kept    data/${name}.json`);
  } else {
    fs.writeFileSync(file, '[]\n');
    console.log(`created data/${name}.json`);
  }
}
