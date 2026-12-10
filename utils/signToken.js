const jwt = require('jsonwebtoken');
require('dotenv').config({ quiet: true });

const secret = process.env.JWT_SECRET || '';
if (!/^[a-fA-F0-9]{64}$/u.test(secret)) {
    throw new Error('Set JWT_SECRET to 64 hexadecimal characters (32 random bytes).');
}
const jwtSecret = Buffer.from(secret, 'hex');

const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '30m';
if (!/^([1-9]|[12][0-9]|30)m$/.test(jwtExpiresIn)) {
    throw new Error('Set JWT_EXPIRES_IN to 1m through 30m.');
}

const appUrl = URL.parse(process.env.APP_ORIGIN || 'http://127.0.0.1');
let secureCookie = false;
let authCookieName = 'vet_auth';
if (appUrl && appUrl.protocol === 'https:') {
    secureCookie = true;
    authCookieName = '__Host-vet_auth';
}
const authCookieLifetime = Number.parseInt(jwtExpiresIn, 10) * 60 * 1000;

const signToken = (id) => {
    return jwt.sign({ id }, jwtSecret, {
        algorithm: 'HS256',
        expiresIn: jwtExpiresIn
    });
};

module.exports = { signToken, jwtSecret, jwtExpiresIn, authCookieName, authCookieLifetime, secureCookie };
