// `npm run doc` : régénère docs/valeurs.md depuis CONFIG (voir valeurs.ts).
import { writeFileSync } from 'node:fs';
import { buildValeurs, VALEURS_PATH } from './valeurs';

writeFileSync(VALEURS_PATH, buildValeurs());
console.log(VALEURS_PATH);
