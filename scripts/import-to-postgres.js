'use strict';
/* Copy the data of this computer (data/db.json, photos and files) into the Postgres database used on Vercel.
   Run once, in this folder:
     PowerShell:  $env:DATABASE_URL="postgres://..."; npm install; node scripts/import-to-postgres.js
   It refuses to replace data that is already in the database unless you add --replace. */
const fs = require('fs'), path = require('path');
const URL_ = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!URL_) { console.error('Set DATABASE_URL to the Postgres connection string first.'); process.exit(1); }
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'data'), FILE = path.join(DATA, 'db.json'), BLOBS = path.join(DATA, 'blobs');
const { DDL } = require('../server.js'), { Pool } = require('pg');

(async () => {
  if (!fs.existsSync(FILE)) { console.error('No data found at ' + FILE); process.exit(1); }
  const db = JSON.parse(fs.readFileSync(FILE, 'utf8')); db.sessions = {}; /* everyone signs in again on the new site */
  const url = URL_.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, ''), local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new Pool({ connectionString: url, max: 1, ssl: local ? false : { rejectUnauthorized: false } });
  try {
    await pool.query(DDL);
    const cur = await pool.query("select rev, jsonb_array_length(data->'state'->'E') as n from wt_store where k = 'db'");
    if (cur.rows.length && !process.argv.includes('--replace')) {
      console.error('The database already has data (' + cur.rows[0].n + ' people). Run again with --replace to overwrite it with the data from this computer.');
      process.exit(1);
    }
    let nb = 0;
    if (fs.existsSync(BLOBS)) for (const f of fs.readdirSync(BLOBS)) {
      if (f.endsWith('.type')) continue; const m = /^(photo|file)-(.+)$/.exec(f); if (!m) continue;
      const ty = fs.readFileSync(path.join(BLOBS, f + '.type'), 'utf8');
      await pool.query('insert into wt_blobs (kind, k, ty, data) values ($1, $2, $3, $4) on conflict (kind, k) do update set ty = excluded.ty, data = excluded.data', [m[1], m[2], ty, fs.readFileSync(path.join(BLOBS, f))]); nb++;
    }
    /* photos and files still inside db.json are moved out by the server the first time it reads the data */
    await pool.query("insert into wt_store (k, rev, data) values ('db', 1, $1) on conflict (k) do update set data = excluded.data, rev = wt_store.rev + 1, at = now()", [JSON.stringify(db)]);
    await pool.query('delete from wt_seen');
    console.log('Copied ' + db.state.E.length + ' people, ' + db.state.T.length + ' tasks, ' + db.state.C.length + ' chats and ' + nb + ' stored photo/file(s) to the database.');
    console.log('Everyone will need to sign in again on the new site (passwords are unchanged).');
  } finally { await pool.end(); }
})().catch(e => { console.error('Import failed:', e.message); process.exit(1); });
