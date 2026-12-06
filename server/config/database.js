const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const config = require('./index');

// SSL stays fully verified. Supabase signs its database certificates with its own root CA,
// so DB_SSL_CA points to that certificate (path relative to the /server folder, or absolute).
function sslOptions() {
  if (!config.db.ssl) return {};
  const ssl = { rejectUnauthorized: true };
  if (config.db.sslCa) ssl.ca = fs.readFileSync(path.resolve(__dirname, '..', config.db.sslCa), 'utf8');
  return { ssl };
}

// Timestamps are stored as timestamptz (UTC) in PostgreSQL.
const sequelize = new Sequelize(config.db.name, config.db.user, config.db.password, {
  host: config.db.host,
  port: config.db.port,
  dialect: 'postgres',
  // Give up on an unreachable database after 15 seconds, so users get a clear
  // "temporarily unavailable" message instead of a page that loads forever.
  dialectOptions: { ...sslOptions(), connectionTimeoutMillis: 15000 },
  pool: { max: 5, min: 0, acquire: 20000, idle: 10000 },
  logging: false,
});

module.exports = sequelize;
