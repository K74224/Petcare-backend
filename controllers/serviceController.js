const { db } = require('../db');
const { calendarDateError, isJsonObject, parseId, trimmedText } = require('../utils/validators');

const serviceColumns = 'id, name, description, duration_minutes AS durationMinutes, price';
const publishedSlots = 's.active = TRUE AND v.active = TRUE AND s.starts_at > UTC_TIMESTAMP() ' +
    "AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.slot_id = s.id AND a.status <> 'cancelled')";

function serviceMeasureError(durationMinutes, price, requireBoth) {
    if ((requireBoth || durationMinutes !== undefined) &&
        (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 180)) {
        return 'Duration must be a whole number between 5 and 180 minutes.';
    }
    if ((requireBoth || price !== undefined) &&
        (!Number.isFinite(price) || price < 0 || price > 999999.99 || Math.round(price * 100) / 100 !== price)) {
        return 'Enter a valid service price with up to two decimal places.';
    }
    return null;
}

function parseSlotTime(value) {
    if (typeof value !== 'string' ||
        !/^[1-9]\d{3}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u.test(value)) {
        return null;
    }
    const time = new Date(value);
    time.setMilliseconds(0);
    return time;
}

function asService(row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        durationMinutes: row.durationMinutes,
        price: row.price,
        active: Boolean(row.active)
    };
}

const retrieveAllServices = async (req, res) => {
    try {
        let query = 'SELECT ' + serviceColumns + ' FROM services WHERE active = TRUE';
        const values = [];
        if (req.query.q !== undefined && req.query.q !== '') {
            const search = trimmedText(req.query.q, 100);
            if (!search) {
                return res.status(400).json({ message: 'Search must be between 1 and 100 characters.' });
            }
            query += " AND LOCATE(?, CONCAT(name, ' ', description)) > 0";
            values.push(search);
        }

        const [services] = await db.query(query, values);
        services.sort((first, second) => first.id - second.id);
        return res.status(200).json({
            status: 'success',
            results: services.length,
            data: services
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const retrieveAvailableSlots = async (req, res) => {
    try {
        const serviceId = parseId(req.query.serviceId);
        if (!serviceId) {
            return res.status(400).json({ message: 'Invalid service ID' });
        }
        const query = 'SELECT s.id, s.service_id AS serviceId, s.starts_at AS startsAt FROM slots s JOIN services v ON v.id = s.service_id ' +
            'WHERE s.service_id = ? AND ' + publishedSlots;
        const [slots] = await db.query(query, [serviceId]);
        slots.sort((first, second) => new Date(first.startsAt) - new Date(second.startsAt));
        return res.status(200).json({
            status: 'success',
            results: slots.length,
            data: slots
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const retrieveAllClinicServices = async (req, res) => {
    try {
        const query = 'SELECT ' + serviceColumns + ', active FROM services';
        const [rows] = await db.query(query);
        rows.sort((first, second) => second.active - first.active || first.id - second.id);
        const services = [];
        for (const row of rows) {
            services.push(asService(row));
        }
        return res.status(200).json({
            status: 'success',
            results: services.length,
            data: services
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const createService = async (req, res) => {
    try {
        if (!req.is('application/json')) {
            return res.status(415).json({ message: 'Send a JSON request body.' });
        }
        const body = req.body;
        if (!isJsonObject(body)) {
            return res.status(400).json({ message: 'Send a JSON object.' });
        }
        const name = trimmedText(body.name, 100);
        if (!name) {
            return res.status(400).json({ message: 'Service name must be between 1 and 100 characters.' });
        }
        const description = trimmedText(body.description, 500);
        if (!description) {
            return res.status(400).json({ message: 'Description must be between 1 and 500 characters.' });
        }
        const { durationMinutes, price } = body;
        const measureError = serviceMeasureError(durationMinutes, price, true);
        if (measureError) {
            return res.status(400).json({ message: measureError });
        }

        const query = 'INSERT INTO services (name, description, duration_minutes, price) VALUES (?, ?, ?, ?)';
        const [result] = await db.query(query, [name, description, durationMinutes, price]);
        return res.status(201).json({
            message: 'Service created successfully',
            data: { id: result.insertId, name, description, durationMinutes, price, active: true }
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'A service with that name already exists.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const updateServiceById = async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) {
            return res.status(400).json({ message: 'Invalid service ID' });
        }
        if (!req.is('application/json')) {
            return res.status(415).json({ message: 'Send a JSON request body.' });
        }
        const body = req.body;
        if (!isJsonObject(body)) {
            return res.status(400).json({ message: 'Send a JSON object.' });
        }
        if (body.name === undefined && body.description === undefined && body.durationMinutes === undefined &&
            body.price === undefined && body.active === undefined) {
            return res.status(400).json({ message: 'Please provide at least one field to update.' });
        }
        if (body.active !== undefined && typeof body.active !== 'boolean') {
            return res.status(400).json({ message: 'Active must be true or false.' });
        }
        const measureError = serviceMeasureError(body.durationMinutes, body.price, false);
        if (measureError) {
            return res.status(400).json({ message: measureError });
        }

        const fields = [];
        const values = [];
        if (body.name !== undefined) {
            const name = trimmedText(body.name, 100);
            if (!name) {
                return res.status(400).json({ message: 'Service name must be between 1 and 100 characters.' });
            }
            fields.push('name = ?');
            values.push(name);
        }
        if (body.description !== undefined) {
            const description = trimmedText(body.description, 500);
            if (!description) {
                return res.status(400).json({ message: 'Description must be between 1 and 500 characters.' });
            }
            fields.push('description = ?');
            values.push(description);
        }
        if (body.durationMinutes !== undefined) {
            fields.push('duration_minutes = ?');
            values.push(body.durationMinutes);
        }
        if (body.price !== undefined) {
            fields.push('price = ?');
            values.push(body.price);
        }
        if (body.active !== undefined) {
            fields.push('active = ?');
            values.push(body.active);
        }

        const updateQuery = 'UPDATE services SET ' + fields.join(', ') + ' WHERE id = ?';
        values.push(id);
        await db.query(updateQuery, values);

        const selectQuery = 'SELECT ' + serviceColumns + ', active FROM services WHERE id = ?';
        const [services] = await db.query(selectQuery, [id]);
        if (!services.length) {
            return res.status(404).json({ message: 'Service not found' });
        }
        return res.status(200).json({
            message: 'Service updated successfully',
            data: asService(services[0])
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'A service with that name already exists.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const deleteServiceById = async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) {
            return res.status(400).json({ message: 'Invalid service ID' });
        }
        const query = 'UPDATE services SET active = FALSE WHERE id = ? AND active = TRUE';
        const [result] = await db.query(query, [id]);
        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Active service not found' });
        }
        return res.status(204).end();
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const retrieveAllSlots = async (req, res) => {
    try {
        let query = 'SELECT s.id, s.service_id AS serviceId, s.starts_at AS startsAt, v.name AS serviceName, ' +
            "EXISTS (SELECT 1 FROM appointments a WHERE a.slot_id = s.id AND a.status <> 'cancelled') AS isBooked " +
            'FROM slots s JOIN services v ON v.id = s.service_id WHERE s.active = TRUE';
        const values = [];
        if (req.query.serviceId !== undefined) {
            const serviceId = parseId(req.query.serviceId);
            if (!serviceId) {
                return res.status(400).json({ message: 'Invalid service ID' });
            }
            query += ' AND s.service_id = ?';
            values.push(serviceId);
        }
        if (req.query.date !== undefined) {
            const dateError = calendarDateError(req.query.date);
            if (dateError) {
                return res.status(400).json({ message: dateError });
            }
            query += ' AND DATE(s.starts_at) = ?';
            values.push(req.query.date);
        } else {
            query += ' AND s.starts_at > UTC_TIMESTAMP()';
        }

        const [rows] = await db.query(query, values);
        rows.sort((first, second) => new Date(first.startsAt) - new Date(second.startsAt));
        const slots = [];
        for (const row of rows) {
            slots.push({
                id: row.id,
                serviceId: row.serviceId,
                startsAt: row.startsAt,
                serviceName: row.serviceName,
                isBooked: Boolean(row.isBooked)
            });
        }
        return res.status(200).json({
            status: 'success',
            results: slots.length,
            data: slots
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const createSlot = async (req, res) => {
    try {
        if (!req.is('application/json')) {
            return res.status(415).json({ message: 'Send a JSON request body.' });
        }
        const body = req.body;
        if (!isJsonObject(body)) {
            return res.status(400).json({ message: 'Send a JSON object.' });
        }
        const serviceId = parseId(body.serviceId);
        if (!serviceId) {
            return res.status(400).json({ message: 'Invalid service ID' });
        }
        const startsAt = parseSlotTime(body.startsAt);
        if (!startsAt) {
            return res.status(400).json({ message: 'Send the start time as an ISO date and time with a timezone.' });
        }
        const dateError = calendarDateError(body.startsAt.slice(0, 10));
        if (dateError) {
            return res.status(400).json({ message: dateError });
        }
        if (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date() || startsAt.getUTCFullYear() > 9999) {
            return res.status(400).json({ message: 'Choose a start time in the future.' });
        }
        const slotTime = startsAt.toISOString().slice(0, 19).replace('T', ' ');

        const insertQuery = 'INSERT INTO slots (service_id, starts_at) ' +
            'SELECT v.id, ? FROM services v ' +
            'LEFT JOIN slots s ON s.starts_at = ? AND s.active = TRUE ' +
            'WHERE v.id = ? AND v.active = TRUE AND ? > UTC_TIMESTAMP() AND s.id IS NULL';
        const [result] = await db.query(insertQuery, [slotTime, slotTime, serviceId, slotTime]);

        const selectQuery = 'SELECT name, active FROM services WHERE id = ?';
        const [services] = await db.query(selectQuery, [serviceId]);
        if (!services.length) {
            return res.status(404).json({ message: 'Service not found' });
        }
        const service = services[0];
        if (!result.affectedRows) {
            if (!service.active) {
                return res.status(409).json({ message: 'Select an active service.' });
            }
            if (startsAt <= new Date()) {
                return res.status(400).json({ message: 'Choose a start time in the future.' });
            }
            return res.status(409).json({ message: 'There is already a slot at this start time.' });
        }
        return res.status(201).json({
            message: 'Slot created successfully',
            data: { id: result.insertId, serviceId, startsAt, serviceName: service.name, isBooked: false }
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: 'There is already a slot at this start time.' });
        }
        if (error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT') {
            return res.status(409).json({ message: 'The schedule changed. Refresh and try again.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const deleteSlotById = async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) {
            return res.status(400).json({ message: 'Invalid slot ID' });
        }
        const updateQuery = 'UPDATE slots s ' +
            "LEFT JOIN appointments a ON a.slot_id = s.id AND a.status <> 'cancelled' " +
            'SET s.active = FALSE WHERE s.id = ? AND s.active = TRUE AND a.id IS NULL';
        const [result] = await db.query(updateQuery, [id]);
        if (!result.affectedRows) {
            const slotQuery = 'SELECT id FROM slots WHERE id = ? AND active = TRUE';
            const [slots] = await db.query(slotQuery, [id]);
            if (!slots.length) {
                return res.status(404).json({ message: 'Slot not found' });
            }
            return res.status(409).json({ message: 'Cancel the appointment before removing this slot.' });
        }
        return res.status(204).end();
    } catch (error) {
        if (error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT') {
            return res.status(409).json({ message: 'The schedule changed. Refresh and try again.' });
        }
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

module.exports = {
    retrieveAllServices,
    retrieveAvailableSlots,
    retrieveAllClinicServices,
    createService,
    updateServiceById,
    deleteServiceById,
    retrieveAllSlots,
    createSlot,
    deleteSlotById
};
