const mysql = require("mysql2/promise");
const dotenv = require("dotenv");
dotenv.config();

const db = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    timezone: process.env.DB_TIMEZONE || "Z", decimalNumbers: process.env.DB_DECIMAL_NUMBERS !== "false",
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
    ssl: process.env.DB_CA_FILE && { ca: require("node:fs").readFileSync(process.env.DB_CA_FILE), rejectUnauthorized: true, verifyIdentity: true },
    authPlugins: !process.env.DB_CA_FILE && localAuth(process.env)
});
const createUserTable = `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL, role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
const createServiceTable = `CREATE TABLE IF NOT EXISTS services (
    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(500) NOT NULL, duration_minutes INT NOT NULL,
    price DECIMAL(8, 2) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE)`;
const createSlotTable = `CREATE TABLE IF NOT EXISTS slots (
    id INT AUTO_INCREMENT PRIMARY KEY, service_id INT NOT NULL, starts_at DATETIME NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (id, service_id),
    FOREIGN KEY (service_id) REFERENCES services(id))`;
const createPetTable = `CREATE TABLE IF NOT EXISTS pets ( id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, name VARCHAR(80) NOT NULL,
    species VARCHAR(40) NOT NULL, breed VARCHAR(80), age_years DECIMAL(4, 1), active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (id, user_id), FOREIGN KEY (user_id) REFERENCES users(id))`;
const createAppointmentTable = `CREATE TABLE IF NOT EXISTS appointments ( id INT AUTO_INCREMENT PRIMARY KEY, reference CHAR(16) NOT NULL UNIQUE,
    user_id INT NOT NULL, pet_id INT NOT NULL, service_id INT NOT NULL, slot_id INT NOT NULL,
    status ENUM('pending', 'confirmed', 'completed', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (pet_id, user_id) REFERENCES pets(id, user_id), FOREIGN KEY (slot_id, service_id) REFERENCES slots(id, service_id))`;
function localAuth({ DB_HOST = "localhost", DB_SERVER_PUBLIC_KEY_FILE }) {
    if (!DB_SERVER_PUBLIC_KEY_FILE || !["localhost", "127.0.0.1", "::1"].includes(DB_HOST)) throw new Error("Set DB_CA_FILE or use a local MySQL public key.");
    const serverPublicKey = require("node:fs").readFileSync(DB_SERVER_PUBLIC_KEY_FILE, "utf8");
    const { authPlugins } = require("mysql2");
    return { caching_sha2_password: authPlugins.caching_sha2_password({ serverPublicKey }), sha256_password: authPlugins.sha256_password({ serverPublicKey }) };
}
module.exports = {
    db,
    tables: { users: createUserTable, services: createServiceTable, slots: createSlotTable,
        pets: createPetTable, appointments: createAppointmentTable }
}
