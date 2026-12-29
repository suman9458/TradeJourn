const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { getCompetitionLeaderboard } = require('../controllers/competitionController');

router.get('/leaderboard', protect, getCompetitionLeaderboard);

module.exports = router;
