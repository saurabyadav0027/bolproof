// A small SQLite wrapper built on sql.js (SQLite compiled to WebAssembly).
// It needs no native compilation, so `npm install` works on any OS / Node version.
// The API mirrors the parts of better-sqlite3 we use: prepare().get/all/run,
// exec, pragma and transaction. The database is saved to disk after every write.
import fs from 'node:fs';
import initSqlJs from 'sql.js';

const SQL = await initSqlJs();

export function openDatabase(file) {
  const load = () => (fs.existsSync(file) && fs.statSync(file).size > 0
    ? new SQL.Database(fs.readFileSync(file))
    : new SQL.Database());
  const mtime = () => (fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0);
  let raw = load();
  let lastMtime = mtime();
  let depth = 0;
  const pragmas = [];

  // If another process (e.g. `npm run seed`) changed the file, reload it first.
  function refresh() {
    if (depth > 0) return;
    const m = mtime();
    if (m !== lastMtime) {
      raw.close();
      raw = load();
      lastMtime = m;
      for (const p of pragmas) raw.exec(`PRAGMA ${p}`);
    }
  }

  function persist() {
    if (depth > 0) return;
    const data = raw.export(); // note: export() resets connection-level pragmas
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, file);
    lastMtime = mtime();
    for (const p of pragmas) raw.exec(`PRAGMA ${p}`);
  }

  function bindParams(args) {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      return Object.fromEntries(Object.entries(args[0]).map(([k, v]) => [`@${k}`, clean(v)]));
    }
    return args.map(clean);
  }
  const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);

  function rows(sql, args) {
    refresh();
    const stmt = raw.prepare(sql);
    try {
      stmt.bind(bindParams(args));
      const out = [];
      while (stmt.step()) out.push(stmt.getAsObject());
      return out;
    } finally {
      stmt.free();
    }
  }

  return {
    prepare(sql) {
      return {
        all: (...args) => rows(sql, args),
        get: (...args) => rows(sql, args)[0],
        run: (...args) => {
          refresh();
          raw.run(sql, bindParams(args));
          const changes = raw.getRowsModified();
          const lastInsertRowid = raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
          persist();
          return { changes, lastInsertRowid };
        },
      };
    },
    exec(sql) {
      refresh();
      raw.exec(sql);
      persist();
    },
    pragma(p) {
      if (/^journal_mode/i.test(p)) return; // not applicable to sql.js
      pragmas.push(p);
      raw.exec(`PRAGMA ${p}`);
    },
    transaction(fn) {
      return (...args) => {
        refresh();
        raw.exec('BEGIN');
        depth++;
        try {
          const result = fn(...args);
          depth--;
          raw.exec('COMMIT');
          persist();
          return result;
        } catch (e) {
          depth--;
          try { raw.exec('ROLLBACK'); } catch { /* already rolled back */ }
          throw e;
        }
      };
    },
  };
}
