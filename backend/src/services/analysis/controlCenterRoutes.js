import express from 'express';
import { bebelControlCenterService } from '../services/bebelControlCenterService.js';

const router = express.Router();

router.get('/dashboard', async (req, res) => {
    try {
        const data = await bebelControlCenterService.getDashboardState();
        res.json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Falha ao carregar Bebel Control Center', details: error.message });
    }
});

export default router;