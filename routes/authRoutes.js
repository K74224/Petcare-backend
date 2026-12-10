const express = require('express');
const {
    registerUser,
    loginUser,
    logoutUser
} = require('../controllers/authController');
const { retrieveCurrentUser } = require('../controllers/userController');
const { verifyToken, registerLimiter, loginLimiter } = require('../middlewares/authMiddlewares');

const authRouter = express.Router();

authRouter.post('/register', registerLimiter, registerUser);

authRouter.post('/login', loginLimiter, loginUser);

authRouter.post('/logout', logoutUser);

authRouter.get('/me', verifyToken, retrieveCurrentUser);

module.exports = authRouter;
