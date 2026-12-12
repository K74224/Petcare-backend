const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const { db } = require('./db');
const { checkRequestOrigin } = require('./middlewares/authMiddlewares');
const authRouter = require('./routes/authRoutes');
const userRouter = require('./routes/userRoutes');
const petRouter = require('./routes/petRoutes');
const serviceRouter = require('./routes/serviceRoutes');
const appointmentRouter = require('./routes/appointmentRoutes');
const adminRouter = require('./routes/adminRoutes');

const countdownReleaseAt = new Date('2026-12-16T00:00:00+02:00');

const app = express();
app.disable('x-powered-by');

app.use(express.json());
app.use(cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5500',
    credentials: true
}));
app.use(cookieParser());
app.use(checkRequestOrigin);

app.get('/api/health', async (req, res) => {
    try {
        await db.query('SELECT 1');
        return res.status(200).json({ status: 'ok' });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
});

app.get('/api/countdown', (req, res) => {
    const serverTime = new Date(Date.now());
    const secondsUntilRelease = (countdownReleaseAt.getTime() - serverTime.getTime()) / 1000;
    const remainingSeconds = Math.max(0, Math.ceil(secondsUntilRelease));

    return res.status(200).json({
        releaseAt: countdownReleaseAt.toISOString(),
        serverTime: serverTime.toISOString(),
        remainingSeconds
    });
});

app.use(['/auth', '/api/auth'], authRouter);
app.use(['/user', '/api/auth'], userRouter);
app.use(['/pets', '/api/pets'], petRouter);
app.use(['/appointments', '/api/appointments'], appointmentRouter);
app.use(['/admin', '/api/admin'], adminRouter);
app.use(['/service', '/api'], serviceRouter);

app.use((req, res) => {
    return res.status(404).json({ message: 'API endpoint not found.' });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 400) {
        return res.status(400).json({ message: 'The request contains invalid JSON.' });
    }
    if (error.status === 413) {
        return res.status(413).json({ message: 'The request body is too large.' });
    }
    if (error.status === 415) {
        return res.status(415).json({ message: 'This request encoding is unsupported.' });
    }
    console.error('Server error:', error.code || error.name);
    return res.status(500).json({ message: 'Unable to complete the request.' });
});

module.exports = { app };
