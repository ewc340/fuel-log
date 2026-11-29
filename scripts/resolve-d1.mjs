// Find (or create on first deploy) the D1 database named in wrangler.toml and write its id into wrangler.toml.
// Runs in CI with CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID set.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const toml = readFileSync('wrangler.toml', 'utf8');
const name = toml.match(/database_name\s*=\s*"([^"]+)"/)?.[1];
if (!name) throw new Error('database_name missing from wrangler.toml');

const list = () => {
  const out = execSync('npx wrangler d1 list --json', { encoding: 'utf8' });
  return JSON.parse(out.slice(out.indexOf('[')));
};
let db = list().find((d) => d.name === name);
if (!db) {
  console.log(`Creating D1 database "${name}"…`);
  execSync(`npx wrangler d1 create ${name}`, { stdio: 'inherit' });
  db = list().find((d) => d.name === name);
}
const id = db?.uuid ?? db?.database_id;
if (!id) throw new Error(`Could not find the id of D1 database "${name}"`);
writeFileSync('wrangler.toml', toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${id}"`));
console.log(`Using D1 database ${name} (${id})`);
