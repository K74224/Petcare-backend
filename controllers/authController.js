const bcrypt = require('bcrypt');
const { db } = require('../db');
const {
    sanitizeInput,
    validateRequired,
    validateEmail,
    validatePassword,
    passwordAccepted
} = require('../utils/validators');
const { signToken, authCookieName, authCookieLifetime, secureCookie } = require('../utils/signToken');
const { logAuth } = require('../middlewares/authMiddlewares');

const fallbackHash = bcrypt.hashSync('Placeholder for unknown accounts', 12);

const setLoginCookie = (res, id) => {
    const token = signToken(id);
    res.cookie(authCookieName, token, {
        httpOnly: true,
        secure: secureCookie,
        sameSite: 'lax',
        path: '/',
        maxAge: authCookieLifetime
    });
};

const registerUser = async (req, res) => {
    try {
        if (!req.is('application/json')) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(415).json({ message: 'Send a JSON request body.' });
        }
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(400).json({ message: 'Send a JSON object.' });
        }
        const { username, name, email, password } = req.body;

        let displayName = name;
        if (name === undefined) {
            displayName = username;
        }
        let cleanUsername = '';
        if (typeof displayName === 'string') {
            cleanUsername = displayName.trim();
        }
        const cleanEmail = sanitizeInput(email);

        const cleanPassword = password;

        const requiredError = validateRequired(
            {
                username: cleanUsername,
                email: cleanEmail,
                password: cleanPassword
            },
            ['username', 'email', 'password']
        );
        if (requiredError) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(400).json({
                message: requiredError
            });
        }
        if (cleanUsername.length > 100) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(400).json({
                message: 'Name must be between 1 and 100 characters.'
            });
        }

        const emailError = validateEmail(cleanEmail);
        if (emailError) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(400).json({
                message: emailError
            });
        }

        const passwordError = validatePassword(cleanPassword);
        if (passwordError) {
            logAuth(req, 'auth.register', 'failure');
            return res.status(400).json({
                message: passwordError
            });
        }

        const hashedPassword = await bcrypt.hash(cleanPassword, 12);

        const query = `
            INSERT INTO users (name, email, password_hash)
            VALUES (?, ?, ?)
        `;
        const [result] = await db.query(query, [cleanUsername, cleanEmail, hashedPassword]);

        setLoginCookie(res, result.insertId);
        logAuth(req, 'auth.register', 'success');
        return res.status(201).json({
            user: { id: result.insertId, name: cleanUsername, email: cleanEmail, role: 'user' }
        });
    } catch (error) {
        logAuth(req, 'auth.register', 'failure');
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'Email already exists'
            });
        }
        console.error('Registration error:', error.code || error.name);
        return res.status(500).json({
            message: 'Registration error'
        });
    }
};

const loginUser = async (req, res) => {
    try {
        if (!req.is('application/json')) {
            logAuth(req, 'auth.login', 'failure');
            return res.status(415).json({ message: 'Send a JSON request body.' });
        }
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            logAuth(req, 'auth.login', 'failure');
            return res.status(400).json({ message: 'Send a JSON object.' });
        }
        const { email, password } = req.body;
        const cleanEmail = sanitizeInput(email);

        if (validateEmail(cleanEmail)) {
            logAuth(req, 'auth.login', 'failure');
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        const query = `
            SELECT id, name, email, role, password_hash AS passwordHash
            FROM users
            WHERE email = ?
        `;
        const [users] = await db.query(query, [cleanEmail]);
        const user = users[0];

        const validLength = passwordAccepted(password);
        let enteredPassword = '';
        if (validLength) {
            enteredPassword = password;
        }
        let storedHash = fallbackHash;
        if (user && user.passwordHash) {
            storedHash = user.passwordHash;
        }
        const isMatch = await bcrypt.compare(enteredPassword, storedHash);
        if (!user || !validLength || !isMatch) {
            logAuth(req, 'auth.login', 'failure');
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        setLoginCookie(res, user.id);
        logAuth(req, 'auth.login', 'success');
        return res.status(200).json({
            user: { id: user.id, name: user.name, email: user.email, role: user.role }
        });
    } catch (error) {
        logAuth(req, 'auth.login', 'failure');
        console.error('Login error:', error.code || error.name);
        return res.status(500).json({
            message: 'Login error'
        });
    }
};

const logoutUser = (req, res) => {
    res.clearCookie(authCookieName, {
        httpOnly: true,
        secure: secureCookie,
        sameSite: 'lax',
        path: '/'
    });
    logAuth(req, 'auth.logout', 'success');
    return res.status(204).end();
};

module.exports = {
    registerUser,
    loginUser,
    logoutUser
};
