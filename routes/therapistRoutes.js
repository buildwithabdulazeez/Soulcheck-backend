const express = require('express');
const multer = require('multer');
const {
  getAllTherapists,
  getTherapistProfile,
  getTherapistAvailability,
  applyAsTherapist,
} = require('../controllers/therapistController');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/', getAllTherapists);
router.get('/:id/availability', getTherapistAvailability);
router.get('/:idOrSlug', getTherapistProfile);
router.post('/apply', upload.single('profilePhoto'), applyAsTherapist);

module.exports = router;