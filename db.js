// const mysql = require('mysql2/promise');
// module.exports = mysql.createPool({
//   host: process.env.DB_HOST || 'localhost',
//   user: process.env.DB_USER || 'root',
//   password: process.env.DB_PASSWORD || '',
//   database: process.env.DB_NAME || 'belajarbareng',
//   waitForConnections: true,
//   connectionLimit: 10,
// });

const mysql = require('mysql2/promise');
const base = process.env.DATABASE_URL
  ? { uri: process.env.DATABASE_URL }
  : {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'belajarbareng',
  };
module.exports = mysql.createPool({ ...base, waitForConnections: true, connectionLimit: 10 });