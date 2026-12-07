import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { RoleCode, UserModel } from '../models';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleCode: RoleCode;
  roleName: string;
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET =
  process.env.JWT_SECRET || 'utsav-grand-crm-super-secret-jwt-key-2026';

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, JWT_SECRET, {
    expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'],
  });
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const queryToken =
      typeof req.query.token === 'string' ? req.query.token : undefined;
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : queryToken;

    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(rawToken, JWT_SECRET) as { sub: string };
    const user = await UserModel.findById(decoded.sub).populate('roleId');

    if (!user || !user.isActive || !user.roleId) {
      res.status(401).json({ error: 'Invalid or deactivated account' });
      return;
    }

    const role = user.roleId as unknown as {
      code: RoleCode;
      name: string;
      permissions: string[];
    };

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      roleCode: role.code,
      roleName: role.name,
      permissions: role.permissions || [],
    };

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requirePermission(...required: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (req.user.roleCode === 'SUPER_ADMIN') {
      next();
      return;
    }

    const hasAll = required.every((perm) => req.user!.permissions.includes(perm));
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
