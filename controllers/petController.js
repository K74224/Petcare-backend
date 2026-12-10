const { db } = require('../db');

const petColumns = 'id, name, species, breed, age_years AS ageYears';

function readPetId(value) {
    if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
    if (!Number.isInteger(value) || value < 1 || value > 2147483647) return null;
    return value;
}

function validText(value, maxLength) {
    if (typeof value !== 'string') return false;
    const length = value.trim().length;
    return length > 0 && length <= maxLength;
}

function emptyValue(value) {
    return value === undefined || value === null || value === '';
}

function validAge(value) {
    return emptyValue(value) ||
        (Number.isFinite(value) && value >= 0 && value <= 100 && Math.round(value * 10) / 10 === value);
}

function isWriteConflict(error) {
    return error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT';
}

async function findPet(id, userId) {
    const query = 'SELECT ' + petColumns + ' FROM pets WHERE id = ? AND user_id = ? AND active = TRUE';
    const [rows] = await db.query(query, [id, userId]);
    return rows[0];
}

const retrieveAllPets = async (req, res) => {
    try {
        const query = 'SELECT ' + petColumns + ' FROM pets WHERE user_id = ? AND active = TRUE';
        const [pets] = await db.query(query, [req.user.id]);
        pets.sort((left, right) => left.name.localeCompare(right.name) || left.id - right.id);
        return res.status(200).json({
            status: 'success',
            results: pets.length,
            data: pets
        });
    } catch (error) {
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const createPet = async (req, res) => {
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }
    const { name, species, breed, ageYears } = req.body;
    if (!validText(name, 80)) return res.status(400).json({ message: 'Pet name must be between 1 and 80 characters.' });
    if (!validText(species, 40)) return res.status(400).json({ message: 'Species must be between 1 and 40 characters.' });
    if (!emptyValue(breed) && !validText(breed, 80)) {
        return res.status(400).json({ message: 'Breed must be between 1 and 80 characters.' });
    }
    if (!validAge(ageYears)) {
        return res.status(400).json({ message: 'Age must be between 0 and 100 years with up to one decimal place.' });
    }

    let cleanBreed = null;
    let cleanAge = null;
    if (!emptyValue(breed)) cleanBreed = breed.trim();
    if (!emptyValue(ageYears)) cleanAge = ageYears;
    try {
        const query = 'INSERT INTO pets (user_id, name, species, breed, age_years) VALUES (?, ?, ?, ?, ?)';
        const [result] = await db.query(query, [req.user.id, name.trim(), species.trim(), cleanBreed, cleanAge]);
        return res.status(201).json({
            message: 'Pet created successfully',
            data: { id: result.insertId, name: name.trim(), species: species.trim(), breed: cleanBreed, ageYears: cleanAge }
        });
    } catch (error) {
        if (isWriteConflict(error)) return res.status(409).json({ message: 'The pet profile is changing. Try again.' });
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const updatePetById = async (req, res) => {
    const id = readPetId(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid pet ID' });
    if (!req.is('application/json')) {
        return res.status(415).json({ message: 'Send a JSON request body.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ message: 'Send a JSON object.' });
    }

    const { name, species, breed, ageYears } = req.body;
    const fields = [];
    const values = [];
    if (name !== undefined) {
        if (!validText(name, 80)) return res.status(400).json({ message: 'Pet name must be between 1 and 80 characters.' });
        fields.push('name = ?');
        values.push(name.trim());
    }
    if (species !== undefined) {
        if (!validText(species, 40)) return res.status(400).json({ message: 'Species must be between 1 and 40 characters.' });
        fields.push('species = ?');
        values.push(species.trim());
    }
    if (breed !== undefined) {
        let cleanBreed = null;
        if (!emptyValue(breed)) {
            if (!validText(breed, 80)) {
                return res.status(400).json({ message: 'Breed must be between 1 and 80 characters.' });
            }
            cleanBreed = breed.trim();
        }
        fields.push('breed = ?');
        values.push(cleanBreed);
    }
    if (ageYears !== undefined) {
        if (!validAge(ageYears)) {
            return res.status(400).json({ message: 'Age must be between 0 and 100 years with up to one decimal place.' });
        }
        let cleanAge = null;
        if (!emptyValue(ageYears)) cleanAge = ageYears;
        fields.push('age_years = ?');
        values.push(cleanAge);
    }
    if (!fields.length) {
        return res.status(400).json({ message: 'Please provide at least one field to update.' });
    }

    const userId = req.user.id;
    try {
        const query = 'UPDATE pets SET ' + fields.join(', ') + ' WHERE id = ? AND user_id = ? AND active = TRUE';
        values.push(id, userId);
        await db.query(query, values);
        const pet = await findPet(id, userId);
        if (!pet) return res.status(404).json({ message: 'Pet not found' });
        return res.status(200).json({
            message: 'Pet updated successfully',
            data: pet
        });
    } catch (error) {
        if (isWriteConflict(error)) return res.status(409).json({ message: 'The pet profile is changing. Try again.' });
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

const deletePetById = async (req, res) => {
    const id = readPetId(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid pet ID' });
    const userId = req.user.id;
    try {
        const query = 'UPDATE pets p LEFT JOIN (appointments a JOIN slots s ON s.id = a.slot_id) ' +
            "ON a.pet_id = p.id AND a.user_id = p.user_id AND a.status IN ('pending', 'confirmed') " +
            'AND s.starts_at > UTC_TIMESTAMP() SET p.active = FALSE ' +
            'WHERE p.id = ? AND p.user_id = ? AND p.active = TRUE AND a.id IS NULL';
        const [result] = await db.query(query, [id, userId]);
        if (!result.affectedRows) {
            const pet = await findPet(id, userId);
            if (!pet) return res.status(404).json({ message: 'Pet not found' });
            return res.status(409).json({ message: 'Cancel this pet’s upcoming appointments before removing the profile.' });
        }
        return res.status(204).end();
    } catch (error) {
        if (isWriteConflict(error)) return res.status(409).json({ message: 'The pet profile or its appointments are changing. Try again.' });
        console.error('Database error:', error.code || error.name);
        return res.status(500).json({ message: 'Database error' });
    }
};

module.exports = {
    retrieveAllPets,
    createPet,
    updatePetById,
    deletePetById
};
