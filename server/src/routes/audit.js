import { Router } from 'express';
import AuditLog from '../models/AuditLog.js';
import { requireAuth, requireOrganisation, permit } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireOrganisation, permit('audit.view'));

router.get('/', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const logs = await AuditLog.find({ organisation: req.user.organisation._id })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json({ logs });
});

export default router;
