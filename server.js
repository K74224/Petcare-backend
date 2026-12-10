const { app } = require('./index.js');
const { db, tables } = require('./db.js');
const { sanitizeInput, validateEmail, validatePassword } = require('./utils/validators');
const { HOST = '127.0.0.1', PORT = '5000', APP_ORIGIN = '', FRONTEND_ORIGIN = '', NODE_ENV, TRUST_LOCAL_PROXY } = process.env;
async function startServer(command) {
    if (command !== undefined && !['init', 'admin'].includes(command)) throw new Error('Choose init or admin.');
    const [[{ engine, isolation, mode }]] = await db.query('SELECT @@default_storage_engine AS engine, @@transaction_isolation AS isolation, @@sql_mode AS mode');
    if (engine !== 'InnoDB' || isolation !== 'REPEATABLE-READ' || mode.includes('NO_BACKSLASH_ESCAPES')) throw new Error('Check MySQL engine, isolation and escaping.');
    const [rows] = await db.query('SELECT TABLE_NAME AS name FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE()');
    for (const [name, statement] of Object.entries(tables))
        if (!rows.some(row => row.name.toLowerCase() === name)) await db.query(statement);
    if (command === 'admin') {
        const name = (process.env.ADMIN_NAME || '').trim(), email = sanitizeInput(process.env.ADMIN_EMAIL);
        const password = process.env.ADMIN_PASSWORD;
        if (!name || name.length > 100 || validateEmail(email) || validatePassword(password)) throw new Error('Check the staff account settings.');
        const hash = await require('bcrypt').hash(password, 12);
        await db.query("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')", [name, email, hash]);
    }
    if (command) return db.end();
    if (NODE_ENV === 'production' && (!APP_ORIGIN.startsWith('https://') || !FRONTEND_ORIGIN.startsWith('https://'))) throw new Error('Use HTTPS in production.');
    if (APP_ORIGIN.startsWith('https://') && (TRUST_LOCAL_PROXY !== 'true' || !['127.0.0.1', 'localhost', '::1'].includes(HOST))) throw new Error('Use a trusted HTTPS proxy on loopback.');
    if (TRUST_LOCAL_PROXY === 'true') app.set('trust proxy', 'loopback');
    app.listen(Number(PORT), HOST).once('error', startError)
        .once('listening', () => console.log('Server is running at ' + (APP_ORIGIN || 'http://' + HOST + ':' + PORT)));
}
async function startError(error) {
    console.error('Error starting the server:', error.code || error.message);
    process.exitCode = 1;
    await db.end();
}
startServer(process.argv[2]).catch(startError);
