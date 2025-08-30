import express from 'express';
import { logController } from '../controller/logController';

const router = express.Router();

// Serve log viewer HTML page
router.get('/viewer', logController.getLogViewer);

// Health check endpoint
router.get('/health', logController.getHealth);

// Server statistics endpoint
router.get('/stats', logController.getStats);

export default router;
