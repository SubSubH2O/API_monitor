const express = require('express');
const router = express.Router();
const urlController = require('../controllers/url.controller');
const authenticateToken = require('../middlewares/auth.middleware');

router.use(authenticateToken);

router.post('/', urlController.createUrl);
router.get('/', urlController.getUrls);
router.patch('/:id', urlController.toggleUrlPause);
router.delete('/:id', urlController.deleteUrl);

module.exports = router;