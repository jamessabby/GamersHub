const sql = require("mssql");

if (!process.env.DB_SERVER || !process.env.DB_USER || !process.env.DB_PASSWORD) {
  console.error(
    "DB config incomplete: set DB_SERVER, DB_USER and DB_PASSWORD (and optionally DB_NAME, DB_PORT) in backend/.env."
  );
}

const config = {
  server: process.env.DB_SERVER,
  port: Number(process.env.DB_PORT) || 1433,
  database: process.env.DB_NAME || "GAMERSHUB",
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  // Serverless Azure SQL auto-pauses; the first connection after a pause can take up to a minute.
  connectionTimeout: 60000,
  requestTimeout: 60000,
  options: {
    // Azure SQL rejects unencrypted connections; a local SQL Server with a self-signed cert needs the trust flag.
    encrypt: process.env.DB_ENCRYPT !== "false",
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERT === "true",
  },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
};

const pool = new sql.ConnectionPool(config);
const poolConnect = pool.connect();

poolConnect
  .then(() => console.log("DB Connected"))
  .catch((err) => console.error("DB Connection Failed:", err.message));

module.exports = { sql, pool, poolConnect };
