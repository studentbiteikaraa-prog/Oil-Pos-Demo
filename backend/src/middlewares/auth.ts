import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../utils/prisma';
import { Role } from '../types/enums';
import { getJwtSecret } from '../utils/security';
import { runWithTenant } from '../utils/tenantContext';
import {
  findPlatformAdminById,
  getVendorById,
  getTenantPrismaClient,
} from '../services/platformRegistry';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    fullName: string;
    role: Role;
    permissions?: string[];
    isSuperAdmin?: boolean;
    vendorId?: string | null;
    vendorSlug?: string | null;
    vendorName?: string | null;
  };
}

export const userAuthCache = new Map<string, {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  permissions: string[];
  isActive: boolean;
  expiry: number;
}>();

export const clearUserAuthCache = (userId?: string, vendorId?: string) => {
  if (vendorId && userId) {
    userAuthCache.delete(`${vendorId}:${userId}`);
    return;
  }
  if (vendorId) {
    const prefix = `${vendorId}:`;
    for (const key of userAuthCache.keys()) {
      if (key.startsWith(prefix)) userAuthCache.delete(key);
    }
    return;
  }
  if (userId) {
    for (const key of userAuthCache.keys()) {
      if (key.endsWith(`:${userId}`)) userAuthCache.delete(key);
    }
    return;
  }
  userAuthCache.clear();
};

export const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ success: false, message: 'Authentication token required' });
      return;
    }

    const token = authHeader.split(' ')[1];
    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret) as {
      id: string;
      username: string;
      role: Role;
      isSuperAdmin?: boolean;
      vendorId?: string | null;
      vendorSlug?: string | null;
    };

    // 1. Nexura Super-Admin token (no vendor DB attached)
    if (decoded.isSuperAdmin && decoded.role === Role.SUPER_ADMIN) {
      const admin = await findPlatformAdminById(decoded.id);
      if (!admin || !admin.isActive) {
        res.status(401).json({ success: false, message: 'Super-admin account is inactive or not found' });
        return;
      }
      req.user = {
        id: admin.id,
        username: admin.username,
        fullName: admin.fullName,
        role: Role.SUPER_ADMIN,
        permissions: [],
        isSuperAdmin: true,
        vendorId: null,
        vendorSlug: null,
        vendorName: 'Nexura Platform Admin',
      };
      next();
      return;
    }

    // 2. Vendor User token — vendorId MUST come from verified JWT, never from request body/query/headers
    if (!decoded.vendorId) {
      res.status(401).json({ success: false, message: 'Invalid session token: missing vendor scope' });
      return;
    }

    const vendor = await getVendorById(decoded.vendorId);
    if (!vendor) {
      res.status(401).json({ success: false, message: 'Vendor account not found' });
      return;
    }
    if (!vendor.isActive) {
      res.status(403).json({ success: false, message: 'This vendor demo account has been disabled by administrator.' });
      return;
    }

    const tenantClient = await getTenantPrismaClient(vendor);

    // Run the rest of the request inside this vendor's isolated AsyncLocalStorage DB context
    runWithTenant(
      {
        vendorId: vendor.id,
        vendorSlug: vendor.slug,
        vendorName: vendor.name,
        prisma: tenantClient,
      },
      async () => {
        try {
          const cacheKey = `${vendor.id}:${decoded.id}`;
          const cached = userAuthCache.get(cacheKey);
          if (cached && Date.now() < cached.expiry) {
            if (!cached.isActive) {
              res.status(401).json({ success: false, message: 'User account is inactive or not found' });
              return;
            }
            req.user = {
              id: cached.id,
              username: cached.username,
              fullName: cached.fullName,
              role: cached.role,
              permissions: cached.permissions,
              isSuperAdmin: false,
              vendorId: vendor.id,
              vendorSlug: vendor.slug,
              vendorName: vendor.name,
            };
            next();
            return;
          }

          const user = await prisma.user.findUnique({
            where: { id: decoded.id },
            select: {
              id: true,
              username: true,
              fullName: true,
              role: true,
              permissions: true,
              isActive: true,
            },
          });

          if (!user || !user.isActive) {
            res.status(401).json({ success: false, message: 'User account is inactive or not found' });
            return;
          }

          let parsedPerms: string[] = [];
          if (user.permissions) {
            try {
              parsedPerms = JSON.parse(user.permissions);
            } catch {
              parsedPerms = [];
            }
          }

          userAuthCache.set(cacheKey, {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role as Role,
            permissions: parsedPerms,
            isActive: user.isActive,
            expiry: Date.now() + 3 * 60 * 1000,
          });

          req.user = {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role as Role,
            permissions: parsedPerms,
            isSuperAdmin: false,
            vendorId: vendor.id,
            vendorSlug: vendor.slug,
            vendorName: vendor.name,
          };
          next();
        } catch (innerErr) {
          console.error('Tenant authentication error:', innerErr);
          res.status(401).json({ success: false, message: 'Failed to authenticate vendor user' });
        }
      }
    );
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid or expired authentication token' });
  }
};

export const requireSuperAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user || !req.user.isSuperAdmin || req.user.role !== Role.SUPER_ADMIN) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Nexura super-admin access required.',
    });
    return;
  }
  next();
};

export const authorize = (allowedRoles: Role[], requiredPerm?: string | string[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    // Super-admin tokens are strictly for /api/platform, never for browsing a vendor's business data unless explicitly allowed
    if (req.user.isSuperAdmin && !allowedRoles.includes(Role.SUPER_ADMIN)) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: use a vendor login to access vendor POS data.',
      });
      return;
    }

    if (req.user.role === Role.ADMIN) {
      return next();
    }

    // Granular permission check: if user has custom permissions assigned by Vendor Admin
    if (req.user.permissions && Array.isArray(req.user.permissions) && req.user.permissions.length > 0) {
      if (requiredPerm) {
        const perms = Array.isArray(requiredPerm) ? requiredPerm : [requiredPerm];
        if (perms.some((p) => req.user!.permissions!.includes(p))) {
          return next();
        }
        res.status(403).json({
          success: false,
          message: `Forbidden: permission '${perms.join(' or ')}' required`,
        });
        return;
      }
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: `Forbidden: role '${req.user.role}' does not have access to this resource`,
      });
      return;
    }

    next();
  };
};
