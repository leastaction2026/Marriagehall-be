"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signToken = signToken;
exports.authenticate = authenticate;
exports.requirePermission = requirePermission;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const models_1 = require("../models");
const JWT_SECRET = process.env.JWT_SECRET || 'utsav-grand-crm-super-secret-jwt-key-2026';
function signToken(userId) {
    return jsonwebtoken_1.default.sign({ sub: userId }, JWT_SECRET, {
        expiresIn: (process.env.JWT_EXPIRES_IN || '7d'),
    });
}
async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
        const rawToken = authHeader?.startsWith('Bearer ')
            ? authHeader.slice(7)
            : queryToken;
        if (!rawToken) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        const decoded = jsonwebtoken_1.default.verify(rawToken, JWT_SECRET);
        const user = await models_1.UserModel.findById(decoded.sub).populate('roleId');
        if (!user || !user.isActive || !user.roleId) {
            res.status(401).json({ error: 'Invalid or deactivated account' });
            return;
        }
        const role = user.roleId;
        req.user = {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            roleCode: role.code,
            roleName: role.name,
            permissions: role.permissions || [],
        };
        next();
    }
    catch {
        res.status(401).json({ error: 'Invalid or expired session token' });
    }
}
function requirePermission(...required) {
    return (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        if (req.user.roleCode === 'SUPER_ADMIN') {
            next();
            return;
        }
        const hasAll = required.every((perm) => req.user.permissions.includes(perm));
        if (!hasAll) {
            res.status(403).json({
                error: 'Insufficient permissions for this action',
                required,
            });
            return;
        }
        next();
    };
}
