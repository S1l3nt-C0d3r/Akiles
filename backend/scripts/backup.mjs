import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.env.DATA_DIR || './data');
const source = path.join(dataDir, 'akiles.sqlite');
if (!fs.existsSync(source)) {
  console.error(`Database not found: ${source}`);
  process.exit(1);
}
const destination = path.resolve(process.argv[2] || `./akiles-backup-${new Date().toISOString().replaceAll(':', '-')}.sqlite`);
fs.mkdirSync(path.dirname(destination), { recursive: true });
const db = new Database(source, { readonly: false, fileMustExist: true });
try {
  db.pragma('wal_checkpoint(FULL)');
  await db.backup(destination);
  console.log(`SQLite backup written to ${destination}`);
} finally {
  db.close();
}
