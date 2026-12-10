const express = require('express');
const {
    retrieveAllAppointments,
    createAppointment,
    updateAppointmentById
} = require('../controllers/appointmentController');
const { verifyToken, verifyOwner } = require('../middlewares/authMiddlewares');

const appointmentRouter = express.Router();

appointmentRouter.use(verifyToken, verifyOwner);
appointmentRouter.get('/', retrieveAllAppointments);
appointmentRouter.post('/', createAppointment);
appointmentRouter.put('/:id', updateAppointmentById);

module.exports = appointmentRouter;
