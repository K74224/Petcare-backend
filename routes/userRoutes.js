const express = require('express');
const { retrieveCurrentUser, checkUserUpdate, updateCurrentUser } = require('../controllers/userController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const userRouter = express.Router();

userRouter.route('/me')
    .get(verifyToken, retrieveCurrentUser)
    .put(verifyToken, checkUserUpdate, updateCurrentUser);

module.exports = userRouter;
