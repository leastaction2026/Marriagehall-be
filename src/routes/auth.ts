import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { RoleCode, UserModel } from '../models';
import { authenticate, signToken } from '../middleware/auth';
import { recordAudit } from '../lib/audit';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }

    const user = await UserModel.findOne({
      email: parsed.data.email.toLowerCase().trim(),
    }).populate('roleId');

    if (!user || !user.isActive || !user.roleId) {
      res.status(401).json({ error: 'Invalid credentials or inactive account' });
      return;
    }

    const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    user.lastLoginAt = new Date();
    await user.save();

    const role = user.roleId as unknown as {
      code: RoleCode;
      name: string;
      permissions: string[];
    };

    const token = signToken(user._id.toString());
    await recordAudit({
      userId: user._id.toString(),
      userName: user.name,
      userRole: role.code,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user._id.toString(),
      summary: `${user.name} signed in as ${role.name}`,
    });

    res.json({
      token,
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        phone: user.phone,
        roleCode: role.code,
        roleName: role.name,
        permissions: role.permissions || [],
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

router.get('/demo-accounts', async (_req, res, next) => {
  try {
    const users = await UserModel.find({ isActive: true })
      .populate('roleId')
      .sort({ createdAt: 1 });
    res.json({
      accounts: users.map((u) => {
        const role = u.roleId as unknown as { code: string; name: string };
        return {
          name: u.name,
          email: u.email,
          roleCode: role?.code,
          roleName: role?.name,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(4),
      newPassword: z.string().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters' });
      return;
    }

    const user = await UserModel.findById(req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const match = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!match) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
