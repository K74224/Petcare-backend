const express = require('express');
const {
    retrieveAllClinicAppointments,
    updateAppointmentStatusById
} = require('../controllers/appointmentController');
const {
    retrieveAllClinicServices,
    createService,
    updateServiceById,
    deleteServiceById,
    retrieveAllSlots,
    createSlot,
    deleteSlotById
} = require('../controllers/serviceController');
const { verifyToken, verifyAdmin } = require('../middlewares/authMiddlewares');

const adminRouter = express.Router();

adminRouter.use(verifyToken, verifyAdmin);
adminRouter.get('/appointments', retrieveAllClinicAppointments);
adminRouter.put('/appointments/:id', updateAppointmentStatusById);
adminRouter.get('/services', retrieveAllClinicServices);
adminRouter.post('/services', createService);
adminRouter.put('/services/:id', updateServiceById);
adminRouter.delete('/services/:id', deleteServiceById);
adminRouter.get('/slots', retrieveAllSlots);
adminRouter.post('/slots', createSlot);
adminRouter.delete('/slots/:id', deleteSlotById);

module.exports = adminRouter;
