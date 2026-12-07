"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const models_1 = require("../models");
const auth_1 = require("../middleware/auth");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(4),
});
router.post('/login', async (req, res, next) => {
    try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'Valid email and password are required' });
            return;
        }
        const user = await models_1.UserModel.findOne({
            email: parsed.data.email.toLowerCase().trim(),
        }).populate('roleId');
        if (!user || !user.isActive || !user.roleId) {
            res.status(401).json({ error: 'Invalid credentials or inactive account' });
            return;
        }
        const ok = await bcryptjs_1.default.compare(parsed.data.password, user.passwordHash);
        if (!ok) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }
        user.lastLoginAt = new Date();
        await user.save();
        const role = user.roleId;
        const token = (0, auth_1.signToken)(user._id.toString());
        await (0, audit_1.recordAudit)({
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
    }
    catch (err) {
        next(err);
    }
});
router.get('/me', auth_1.authenticate, async (req, res) => {
    res.json({ user: req.user });
});
router.get('/demo-accounts', async (_req, res, next) => {
    try {
        const users = await models_1.UserModel.find({ isActive: true })
            .populate('roleId')
            .sort({ createdAt: 1 });
        res.json({
            accounts: users.map((u) => {
                const role = u.roleId;
                return {
                    name: u.name,
                    email: u.email,
                    roleCode: role?.code,
                    roleName: role?.name,
                };
            }),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/change-password', auth_1.authenticate, async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            currentPassword: zod_1.z.string().min(4),
            newPassword: zod_1.z.string().min(6),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: 'New password must be at least 6 characters' });
            return;
        }
        const user = await models_1.UserModel.findById(req.user.id);
        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        const match = await bcryptjs_1.default.compare(parsed.data.currentPassword, user.passwordHash);
        if (!match) {
            res.status(400).json({ error: 'Current password is incorrect' });
            return;
        }
        user.passwordHash = await bcryptjs_1.default.hash(parsed.data.newPassword, 10);
        await user.save();
        res.json({ message: 'Password updated successfully' });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
