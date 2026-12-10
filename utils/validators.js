const sanitizeInput = (value) => {
    if (typeof value !== 'string') return '';
    return value.trim().toLowerCase();
};

const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return typeof email === 'string' && emailRegex.test(email);
};

const validateRequired = (fields, requiredKeys) => {
    for (const key of requiredKeys) {
        if (typeof fields[key] !== 'string' || !fields[key].trim()) {
            return `${key} is required`;
        }
    }
    return null;
};

const validateEmail = (email) => {
    if (!email) return 'Email is required';
    if (email.length > 254 || !isValidEmail(email)) return 'Invalid email format';
    return null;
};

const validatePassword = (password) => {
    if (!password) return 'Password is required';
    if (typeof password !== 'string' || password.length < 8 ||
        !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) ||
        !/[\W_]/.test(password)) {
        return 'Password must have 8+ chars, upper, lower, number, and special char.';
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        return 'Password must be at most 72 bytes.';
    }
    return null;
};

function passwordAccepted(value) {
    return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72;
}

function isJsonObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function trimmedText(value, maxLength) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength) return null;
    return trimmed;
}

function parseId(value) {
    if (typeof value === 'string' && /^[1-9]\d*$/u.test(value)) value = Number(value);
    if (!Number.isInteger(value) || value < 1 || value > 2147483647) return null;
    return value;
}

function calendarDateError(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value)) {
        return 'Enter a date in YYYY-MM-DD format.';
    }
    const timestamp = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== value) {
        return 'Enter a valid calendar date.';
    }
    return null;
}

module.exports = {
    sanitizeInput,
    validateRequired,
    validateEmail,
    validatePassword,
    passwordAccepted,
    isJsonObject,
    trimmedText,
    parseId,
    calendarDateError
};
