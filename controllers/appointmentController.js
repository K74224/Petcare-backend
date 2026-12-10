const { db } = require('../db');
const { parseId } = require('../utils/validators');

const appointmentFields =
    'a.id, a.reference, a.pet_id AS petId, p.name AS petName, a.service_id AS serviceId, v.name AS serviceName, ' +
    'a.slot_id AS slotId, s.starts_at AS startsAt, a.status';
const appointmentTables =
    ' FROM appointments a JOIN pets p ON p.id = a.pet_id JOIN services v ON v.id = a.service_id JOIN slots s ON s.id = a.slot_id';
const adminTables = appointmentTables + ' JOIN users u ON u.id = a.user_id';

function compareAppointmentTimes(first, second) {
    const timeDifference = new Date(first.startsAt) - new Date(second.startsAt);
    if (timeDifference !== 0) return timeDifference;
    return first.id - second.id;
}

function isWriteConflict(error) {
    return error.code === 'ER_DUP_ENTRY' || error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT';
}

async function getAppointment(id, userId) {
    const query = 'SELECT ' + appointmentFields + appointmentTables + ' WHERE a.id = ? AND a.user_id = ?';
    const [rows] = await db.query(query, [id, userId]);
    return rows[0];
}

async function getClinicAppointment(id) {
    const query = 'SELECT ' + appointmentFields + ', u.name AS ownerName' + adminTables + ' WHERE a.id = ?';
    const [rows] = await db.query(query, [id]);
    return rows[0];
}

const retrieveAllAppointments = async (req, res) => {
    try {
        const query = 'SELECT ' + appointmentFields + appointmentTables + ' WHERE a.user_id = ?';
        const [appointments] = await db.query(query, [req.user.id]);
        appointments.sort((first, second) => compareAppointmentTimes(second, first));
        return res.status(200).json({
            status: 'success',
            results: appointments.length,
            data: appointments
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const createAppointment = async (req, res) => {
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }

    const userId = req.user.id;
    const petId = parseId(req.body.petId);
    const serviceId = parseId(req.body.serviceId);
    const slotId = parseId(req.body.slotId);
    if (petId === null) return res.status(400).json({ message: 'Invalid pet ID' });
    if (serviceId === null) return res.status(400).json({ message: 'Invalid service ID' });
    if (slotId === null) return res.status(400).json({ message: 'Invalid slot ID' });

    try {
        const query = 'INSERT INTO appointments (reference, user_id, pet_id, service_id, slot_id) ' +
            "SELECT CONCAT('VET-', LEFT(REPLACE(UPPER(UUID()), '-', ''), 12)), p.user_id, p.id, s.service_id, s.id " +
            'FROM pets p JOIN slots s ON s.id = ? AND s.service_id = ? ' +
            'JOIN services v ON v.id = s.service_id ' +
            "LEFT JOIN appointments booked ON booked.slot_id = s.id AND booked.status <> 'cancelled' " +
            'WHERE p.id = ? AND p.user_id = ? AND p.active = TRUE AND s.active = TRUE ' +
            'AND v.active = TRUE AND s.starts_at > UTC_TIMESTAMP() AND booked.id IS NULL';
        const [result] = await db.query(query, [slotId, serviceId, petId, userId]);
        if (!result.affectedRows) {
            const [pets] = await db.query('SELECT id FROM pets WHERE id = ? AND user_id = ? AND active = TRUE', [petId, userId]);
            if (!pets.length) return res.status(404).json({ message: 'Pet not found' });
            return res.status(409).json({ message: 'This time is unavailable. Choose another time.' });
        }

        const appointment = await getAppointment(result.insertId, userId);
        return res.status(201).json({
            message: 'Appointment created successfully',
            data: appointment
        });
    } catch (error) {
        if (isWriteConflict(error)) {
            return res.status(409).json({ message: 'This time is unavailable. Choose another time.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const updateAppointmentById = async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || String(id) !== req.params.id) {
        return res.status(400).json({ message: 'Invalid appointment ID' });
    }
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }

    const userId = req.user.id;
    const hasSlot = req.body.slotId !== undefined;
    const cancelling = req.body.status === 'cancelled';
    if ((!hasSlot && !cancelling) || (hasSlot && req.body.status !== undefined)) {
        return res.status(400).json({ message: 'Send a new slot ID or a cancelled status.' });
    }
    let slotId = null;
    if (hasSlot) {
        slotId = parseId(req.body.slotId);
        if (slotId === null) return res.status(400).json({ message: 'Invalid slot ID' });
    }

    try {
        const current = await getAppointment(id, userId);
        if (!current) return res.status(404).json({ message: 'Appointment not found' });
        if (cancelling && current.status === 'cancelled') {
            return res.status(200).json({ message: 'Appointment updated successfully', data: current });
        }
        if (!['pending', 'confirmed'].includes(current.status) || new Date(current.startsAt) <= new Date()) {
            return res.status(409).json({ message: 'Only upcoming appointments can be changed.' });
        }
        if (hasSlot && slotId === current.slotId) {
            return res.status(200).json({ message: 'Appointment updated successfully', data: current });
        }

        let result;
        if (cancelling) {
            const query = 'UPDATE appointments a JOIN slots s ON s.id = a.slot_id ' +
                "SET a.status = 'cancelled' WHERE a.id = ? AND a.user_id = ? AND a.slot_id = ? " +
                "AND a.status IN ('pending', 'confirmed') AND s.starts_at > UTC_TIMESTAMP()";
            [result] = await db.query(query, [id, userId, current.slotId]);
        } else {
            const query = 'UPDATE appointments a JOIN slots currentSlot ON currentSlot.id = a.slot_id ' +
                'JOIN slots newSlot ON newSlot.id = ? AND newSlot.service_id = a.service_id ' +
                'JOIN services v ON v.id = a.service_id ' +
                "LEFT JOIN appointments booked ON booked.slot_id = newSlot.id AND booked.status <> 'cancelled' " +
                "SET a.slot_id = newSlot.id, a.status = 'pending' WHERE a.id = ? AND a.user_id = ? AND a.slot_id = ? " +
                "AND a.status IN ('pending', 'confirmed') AND currentSlot.starts_at > UTC_TIMESTAMP() " +
                'AND newSlot.active = TRUE AND v.active = TRUE AND newSlot.starts_at > UTC_TIMESTAMP() AND booked.id IS NULL';
            [result] = await db.query(query, [slotId, id, userId, current.slotId]);
        }

        const appointment = await getAppointment(id, userId);
        if (!appointment) return res.status(404).json({ message: 'Appointment not found' });
        if (!result.affectedRows) {
            if (cancelling && appointment.status !== 'cancelled') {
                return res.status(409).json({ message: 'The appointment changed. Refresh it and try again.' });
            }
            if (hasSlot && (appointment.slotId !== slotId || !['pending', 'confirmed'].includes(appointment.status))) {
                return res.status(409).json({ message: 'This time is unavailable. Choose another time.' });
            }
        }
        return res.status(200).json({
            message: 'Appointment updated successfully',
            data: appointment
        });
    } catch (error) {
        if (isWriteConflict(error)) {
            return res.status(409).json({ message: 'The appointment or time changed. Refresh and try again.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const retrieveAllClinicAppointments = async (req, res) => {
    let query = 'SELECT ' + appointmentFields + ', u.name AS ownerName' + adminTables;
    const values = [];
    if (req.query.date !== undefined) {
        const date = req.query.date;
        if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ message: 'Enter a date in YYYY-MM-DD format.' });
        }
        const timestamp = new Date(date + 'T00:00:00Z');
        if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== date) {
            return res.status(400).json({ message: 'Enter a valid calendar date.' });
        }
        query += ' WHERE DATE(s.starts_at) = ?';
        values.push(date);
    }

    try {
        const [appointments] = await db.query(query, values);
        appointments.sort(compareAppointmentTimes);
        return res.status(200).json({
            status: 'success',
            results: appointments.length,
            data: appointments
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const updateAppointmentStatusById = async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || String(id) !== req.params.id) {
        return res.status(400).json({ message: 'Invalid appointment ID' });
    }
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }

    const status = req.body.status;
    if (!['confirmed', 'completed', 'cancelled'].includes(status)) {
        return res.status(400).json({ message: 'Choose confirmed, completed, or cancelled.' });
    }

    try {
        const current = await getClinicAppointment(id);
        if (!current) return res.status(404).json({ message: 'Appointment not found' });
        if (current.status === status) {
            return res.status(200).json({ message: 'Appointment updated successfully', data: current });
        }

        let rule;
        if (status === 'confirmed') {
            rule = "a.status = 'pending' AND s.starts_at > UTC_TIMESTAMP()";
        } else if (status === 'completed') {
            rule = "a.status = 'confirmed' AND s.starts_at <= UTC_TIMESTAMP()";
        } else {
            rule = "a.status IN ('pending', 'confirmed')";
        }
        const query = 'UPDATE appointments a JOIN slots s ON s.id = a.slot_id ' +
            'SET a.status = ? WHERE a.id = ? AND a.slot_id = ? AND ' + rule;
        const [result] = await db.query(query, [status, id, current.slotId]);

        const appointment = await getClinicAppointment(id);
        if (!appointment) return res.status(404).json({ message: 'Appointment not found' });
        if (!result.affectedRows && appointment.status !== status) {
            return res.status(409).json({ message: 'This status change is unavailable for the appointment.' });
        }
        return res.status(200).json({
            message: 'Appointment updated successfully',
            data: appointment
        });
    } catch (error) {
        if (isWriteConflict(error)) {
            return res.status(409).json({ message: 'The appointment changed. Refresh it and try again.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

module.exports = {
    retrieveAllAppointments,
    createAppointment,
    updateAppointmentById,
    retrieveAllClinicAppointments,
    updateAppointmentStatusById
};
