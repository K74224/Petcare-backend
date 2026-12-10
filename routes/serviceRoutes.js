const express = require('express');
const { retrieveAllServices, retrieveAvailableSlots } = require('../controllers/serviceController');

const serviceRouter = express.Router();

serviceRouter.get('/services', retrieveAllServices);
serviceRouter.get('/slots', retrieveAvailableSlots);

module.exports = serviceRouter;
