const express = require('express');
const router = express.Router();
const urlController = require('../controllers/url.controller');
const logController = require('../controllers/log.controller')
const authenticateToken = require('../middlewares/auth.middleware');

router.use(authenticateToken);

router.post('/', urlController.createUrl);
router.get('/', urlController.getUrls);
router.patch('/:id', urlController.toggleUrlPause);
router.patch('/:id/pause', urlController.toggleUrlPause);
router.delete('/:id', urlController.deleteUrl);


router.get('/:id/logs', logController.getUrlLogs);
router.get('/:id/logs/:uuid', logController.getLogByUuid);

module.exports = router;