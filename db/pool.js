const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL || 'postgres://battle:battle@localhost:5432/battle';
const pool = new Pool({ connectionString, max: 10 });
pool.on('error', (e) => console.error('pg pool error:', e.message));

module.exports = { pool };
