const express = require('express');
const {
    retrieveAllPets,
    createPet,
    updatePetById,
    deletePetById
} = require('../controllers/petController');
const { verifyToken, verifyOwner } = require('../middlewares/authMiddlewares');

const petRouter = express.Router();

petRouter.use(verifyToken, verifyOwner);
petRouter.get('/', retrieveAllPets);
petRouter.post('/', createPet);
petRouter.put('/:id', updatePetById);
petRouter.delete('/:id', deletePetById);

module.exports = petRouter;
