// Tiny database helper (node-postgres). Same idea as the old db.py.
const { Pool, types } = require("pg");

// Return DATE / TIMESTAMP as plain strings (no timezone shifting) and COUNT/SUM as numbers.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1114, (v) => v);
types.setTypeParser(20, (v) => parseInt(v, 10));

const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.DB_HOST || "127.0.0.1",
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "",
        database: process.env.DB_NAME || "bloodbridge2",
      }
);

// Run any SQL, return the rows. Database errors (trigger / constraint messages) get a readable message.
async function run(sql, params = []) {
  try {
    const result = await pool.query(sql, params);
    return result.rows;
  } catch (err) {
    if (err && err.code && String(err.code).length === 5) {
      const e = new Error(err.message + (err.detail ? " (" + err.detail + ")" : ""));
      e.isDb = true;
      throw e;
    }
    throw err;
  }
}

const q = run; // many rows
async function q1(sql, params) { // one row or null
  const rows = await run(sql, params);
  return rows[0] || null;
}

module.exports = { run, q, q1 };
