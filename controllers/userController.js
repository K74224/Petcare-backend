const bcrypt = require('bcrypt');
const { db } = require('../db');
const { emailChangeLimiter, logAuth } = require('../middlewares/authMiddlewares');
const { passwordAccepted, sanitizeInput, validateEmail } = require('../utils/validators');

const retrieveCurrentUser = (req, res) => {
    if (req.baseUrl === '/auth') {
        const { id, name, email, role } = req.user;
        return res.status(200).json({ user: { ID: id, USERNAME: name, EMAIL: email, ROLE: role } });
    }
    return res.status(200).json({ user: req.user });
};

const checkUserUpdate = (req, res, next) => {
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }
    if (body.name === undefined && body.email === undefined) {
        return res.status(400).json({ message: 'Please provide at least one field to update.' });
    }

    let name = null;
    if (body.name !== undefined) {
        if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
            return res.status(400).json({ message: 'Name must be between 1 and 100 characters.' });
        }
        name = body.name.trim();
    }

    let email;
    if (body.email !== undefined) {
        email = sanitizeInput(body.email);
        const emailError = validateEmail(email);
        if (emailError) {
            return res.status(400).json({ message: emailError });
        }
    }

    req.profileUpdate = { name, email, currentPassword: body.currentPassword };
    if (email !== undefined && email !== req.user.email) {
        return emailChangeLimiter(req, res, next);
    }
    next();
};

const updateCurrentUser = async (req, res) => {
    const { name, email, currentPassword } = req.profileUpdate;
    try {
        if (email === undefined) {
            const query = 'UPDATE users SET name = ? WHERE id = ?';
            await db.query(query, [name, req.user.id]);
        } else {
            const selectQuery = 'SELECT email, password_hash AS passwordHash FROM users WHERE id = ?';
            const [users] = await db.query(selectQuery, [req.user.id]);
            if (!users.length) {
                return res.status(401).json({ message: 'Invalid or expired token' });
            }

            const current = users[0];
            if (current.email !== req.user.email) {
                return res.status(409).json({ message: 'Your email changed. Refresh your profile and try again.' });
            }
            if (email !== current.email) {
                const isMatch = passwordAccepted(currentPassword) && await bcrypt.compare(currentPassword, current.passwordHash);
                if (!isMatch) {
                    logAuth(req, 'auth.reauthenticate', 'failure');
                    return res.status(403).json({ message: 'Confirm your current password to change your email.' });
                }
                logAuth(req, 'auth.reauthenticate', 'success');
            }

            let updateQuery = 'UPDATE users SET email = ?';
            const values = [email];
            if (name !== null) {
                updateQuery += ', name = ?';
                values.push(name);
            }
            updateQuery += ' WHERE id = ? AND BINARY email = ? AND BINARY password_hash = ?';
            values.push(req.user.id, current.email, current.passwordHash);
            const [result] = await db.query(updateQuery, values);
            if (!result.affectedRows) {
                return res.status(409).json({ message: 'Your email changed. Refresh your profile and try again.' });
            }
        }

        const query = 'SELECT id, name, email, role FROM users WHERE id = ?';
        const [users] = await db.query(query, [req.user.id]);
        if (!users.length) {
            return res.status(401).json({ message: 'Invalid or expired token' });
        }
        return res.status(200).json({ user: users[0] });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'Email already exists'
            });
        }
        console.error('Update error:', error.code || error.name);
        return res.status(500).json({
            message: 'Update error'
        });
    }
};

module.exports = {
    retrieveCurrentUser,
    checkUserUpdate,
    updateCurrentUser
};
