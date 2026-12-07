import { Router } from 'express';
import { z } from 'zod';
import { AdditionalServiceModel, PricingType } from '../models';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';
import { toDecimal128 } from '../lib/money';
import { recordAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

const serviceSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  pricingType: z.enum(['FIXED', 'PER_GUEST', 'PER_HOUR', 'CUSTOM']).default('FIXED'),
  defaultPrice: z.coerce.number().min(0),
  isActive: z.boolean().default(true),
});

router.get(
  '/',
  requirePermission(PERMISSIONS.SERVICES_VIEW),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const services = await AdditionalServiceModel.find(
        activeOnly ? { isActive: true } : {}
      ).sort({ name: 1 });
      res.json({
        services: services.map((s) => s.toJSON()),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = serviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid service payload', details: parsed.error.flatten() });
        return;
      }

      const service = await AdditionalServiceModel.create({
        name: parsed.data.name,
        description: parsed.data.description,
        pricingType: parsed.data.pricingType as PricingType,
        defaultPrice: toDecimal128(parsed.data.defaultPrice),
        isActive: parsed.data.isActive,
      });

      await recordAudit({
        userId: req.user?.id,
        userName: req.user?.name,
        userRole: req.user?.roleCode,
        action: 'SERVICE_CREATED',
        entityType: 'AdditionalService',
        entityId: service._id.toString(),
        summary: `Created service ${service.name}`,
      });

      res.status(201).json({ service: service.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  async (req, res, next) => {
    try {
      const parsed = serviceSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid service update', details: parsed.error.flatten() });
        return;
      }

      const service = await AdditionalServiceModel.findById(String(req.params.id));
      if (!service) {
        res.status(404).json({ error: 'Service not found' });
        return;
      }

      if (parsed.data.name !== undefined) service.name = parsed.data.name;
      if (parsed.data.description !== undefined)
        service.description = parsed.data.description;
      if (parsed.data.pricingType !== undefined)
        service.pricingType = parsed.data.pricingType;
      if (parsed.data.defaultPrice !== undefined)
        service.defaultPrice = toDecimal128(parsed.data.defaultPrice);
      if (parsed.data.isActive !== undefined) service.isActive = parsed.data.isActive;

      await service.save();
      res.json({ service: service.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.SERVICES_MANAGE),
  async (req, res, next) => {
    try {
      await AdditionalServiceModel.findByIdAndUpdate(String(req.params.id), {
        isActive: false,
      });
      res.json({ message: 'Service deactivated' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
