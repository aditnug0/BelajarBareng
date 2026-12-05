require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
    const base = process.env.DATABASE_URL
        ? { uri: process.env.DATABASE_URL }
        : {
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'belajarbareng',
        };
    const conn = await mysql.createConnection({ ...base, multipleStatements: true });
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
        .replace(/^\s*CREATE DATABASE.*$/gim, '')
        .replace(/^\s*USE .*$/gim, '')
        .replace(/CREATE TABLE (?!IF NOT EXISTS)/g, 'CREATE TABLE IF NOT EXISTS ');
    await conn.query(sql);
    console.log('Migration OK');
    await conn.end();
})().catch((e) => { console.error('Migration failed:', e.code, e.message); process.exit(1); });