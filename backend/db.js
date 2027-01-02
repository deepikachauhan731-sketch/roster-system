require("dotenv").config();
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
  // MySQL 8 ka naya login tarika apne laptop par chalane ke liye
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
});

module.exports = pool;
