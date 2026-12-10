const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const { db } = require('../db');
const { jwtSecret, authCookieName, secureCookie } = require('../utils/signToken');

const checkRequestOrigin = (req, res, next) => {
    res.set({
        'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
        'Cache-Control': 'no-store'
    });
    if (secureCookie) res.set('Strict-Transport-Security', 'max-age=31536000');
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

    const origin = req.get('origin');
    const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5500';
    const appOrigin = process.env.APP_ORIGIN || 'http://127.0.0.1:' + (process.env.PORT || 5000);
    if (origin && origin !== frontendOrigin && origin !== appOrigin) {
        return res.status(403).json({ message: 'The request must come from this application.' });
    }
    if (!origin && ['cross-site', 'same-site'].includes(req.get('sec-fetch-site'))) {
        return res.status(403).json({ message: 'The request must come from this application.' });
    }
    next();
};

const verifyToken = async (req, res, next) => {
    let token;
    if (req.cookies) {
        token = req.cookies[authCookieName];
    }
    if (!token) {
        return res.status(401).json({
            message: 'Authentication required: No token provided'
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    } catch (error) {
        return res.status(401).json({
            message: 'Invalid or expired token'
        });
    }

    if (!decoded || !Number.isSafeInteger(decoded.id) || decoded.id < 1 || decoded.id > 4294967295 ||
        !Number.isSafeInteger(decoded.exp)) {
        return res.status(401).json({
            message: 'Invalid or expired token'
        });
    }

    try {
        const query = 'SELECT id, name, role, email FROM users WHERE id = ?';
        const [users] = await db.query(query, [decoded.id]);
        if (!users.length) {
            return res.status(401).json({
                message: 'Invalid or expired token'
            });
        }

        req.user = users[0];
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({
            message: 'Database error'
        });
    }

    next();
};

const verifyAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({
            message: 'Access denied: admin only'
        });
    }
    next();
};

const verifyOwner = (req, res, next) => {
    if (req.user.role !== 'user') {
        return res.status(403).json({
            message: 'Access denied: pet owners only'
        });
    }
    next();
};

const logAuth = (req, action, outcome) => {
    console.info(JSON.stringify({ event: action, outcome, ip: req.ip, timestamp: new Date().toISOString() }));
};

const authLimiter = (action) => rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message(req) {
        logAuth(req, action, 'failure');
        return { message: 'Too many requests from this IP, please try again later.' };
    }
});

const registerLimiter = authLimiter('auth.register');
const loginLimiter = authLimiter('auth.login');
const emailChangeLimiter = authLimiter('auth.reauthenticate');

module.exports = {
    checkRequestOrigin,
    verifyToken,
    verifyAdmin,
    verifyOwner,
    logAuth,
    registerLimiter,
    loginLimiter,
    emailChangeLimiter
};
