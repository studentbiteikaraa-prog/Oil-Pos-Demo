import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import prisma from '../utils/prisma';
import { AuthenticatedRequest, clearUserAuthCache } from '../middlewares/auth';
import { logAudit } from '../services/auditService';
import { Role } from '../types/enums';
import { getJwtSecret } from '../utils/security';
import { runWithTenant, getCurrentTenantId } from '../utils/tenantContext';
import {
  findPlatformAdminByUsername,
  findVendorsForIdentifier,
  listVendors,
  getVendorById,
  getTenantPrismaClient,
  indexVendorUserIdentifier,
  upsertPlatformAdmin,
  findPlatformAdminById,
  logVendorActivity,
} from '../services/platformRegistry';

const loginSchema = z.object({
  identifier: z.string().optional(),
  username: z.string().optional(),
  password: z.string().min(1, 'Password is required'),
});

const createUserSchema = z.object({
  username: z.string().min(3),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  password: z.string().min(6),
  role: z.enum([Role.ADMIN, Role.CASHIER, Role.OPERATOR, Role.SALESMAN]),
  permissions: z.array(z.string()).optional(),
});

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ success: false, errors: parseResult.error.flatten() });
      return;
    }

    const rawId =
      parseResult.data.identifier ||
      parseResult.data.username ||
      (req.body as any).identifier ||
      (req.body as any).username;

    if (!rawId) {
      res.status(400).json({ success: false, message: 'Username or phone is required' });
      return;
    }

    const identifier = String(rawId).trim();
    const { password } = parseResult.data;
    const secret = getJwtSecret();

    // 1. Check Nexura Super-Admin registry first
    // NOTE: If password does NOT match Super-Admin, continue checking vendor accounts
    // so a vendor whose username happens to be "Admin"/"admin" can still log in!
    const platformAdmin = await findPlatformAdminByUsername(identifier);
    if (platformAdmin && platformAdmin.isActive) {
      const match = await bcrypt.compare(password, platformAdmin.passwordHash);
      if (match) {
        const token = jwt.sign(
          {
            id: platformAdmin.id,
            username: platformAdmin.username,
            role: Role.SUPER_ADMIN,
            isSuperAdmin: true,
            vendorId: null,
            vendorSlug: null,
          },
          secret,
          { expiresIn: '7d' }
        );

        res.json({
          success: true,
          message: 'Super-admin login successful',
          token,
          user: {
            id: platformAdmin.id,
            username: platformAdmin.username,
            fullName: platformAdmin.fullName,
            role: Role.SUPER_ADMIN,
            isSuperAdmin: true,
            vendorId: null,
            vendorSlug: null,
            vendorName: 'Nexura Platform Admin',
            permissions: [],
          },
          vendor: null,
        });
        return;
      }
    }

    // 2. Vendor User login — look up indexed vendors (never trust vendorId from browser!)
    let candidateVendors = await findVendorsForIdentifier(identifier);
    if (candidateVendors.length === 0) {
      // Fallback: check active vendors' DBs in case an index row was missing
      candidateVendors = await listVendors();
    }

    const useInsensitive = process.env.USE_POSTGRES === 'true';

    for (const vendor of candidateVendors) {
      const client = await getTenantPrismaClient(vendor);
      const user = await client.user.findFirst({
        where: {
          OR: [
            useInsensitive
              ? { username: { equals: identifier, mode: 'insensitive' } }
              : { username: identifier },
            { phone: identifier },
          ],
        },
      });

      if (!user) continue;

      if (!vendor.isActive) {
        res.status(403).json({
          success: false,
          message: 'This vendor demo account has been disabled. Please contact Nexura.',
        });
        return;
      }

      if (!user.isActive) {
        res.status(403).json({
          success: false,
          message: 'Account has been disabled. Please contact your vendor admin.',
        });
        return;
      }

      const passwordMatch = await bcrypt.compare(password, user.passwordHash);
      if (!passwordMatch) {
        // Keep searching only if another vendor shares the same identifier
        continue;
      }

      // Ensure index is populated
      await indexVendorUserIdentifier(vendor.id, user.username);
      if (user.phone) await indexVendorUserIdentifier(vendor.id, user.phone);

      const token = jwt.sign(
        {
          id: user.id,
          username: user.username,
          role: user.role,
          isSuperAdmin: false,
          vendorId: vendor.id,
          vendorSlug: vendor.slug,
        },
        secret,
        { expiresIn: '7d' }
      );

      let setting: any = null;
      await runWithTenant(
        {
          vendorId: vendor.id,
          vendorSlug: vendor.slug,
          vendorName: vendor.name,
          prisma: client,
        },
        async () => {
          setting = await prisma.systemSetting.findFirst({
            select: {
              companyName: true,
              urduCompanyName: true,
              phone: true,
              address: true,
              email: true,
              invoicePrefix: true,
            },
          });
          await logAudit({
            userId: user.id,
            action: 'LOGIN',
            entityType: 'USER',
            entityId: user.id,
            details: { username: user.username, role: user.role, vendorSlug: vendor.slug },
            ipAddress: req.ip,
          });
        }
      );

      void logVendorActivity({
        vendorId: vendor.id,
        vendorName: setting?.companyName || vendor.name,
        username: user.username,
        userRole: user.role,
        action: 'LOGIN',
        method: 'POST',
        path: '/api/auth/login',
        summary: `Logged in as ${user.role}`,
        ipAddress: req.ip || '',
      });

      res.json({
        success: true,
        message: 'Login successful',
        token,
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          phone: user.phone,
          role: user.role,
          isSuperAdmin: false,
          vendorId: vendor.id,
          vendorSlug: vendor.slug,
          vendorName: setting?.companyName || vendor.name,
          permissions: (user as any).permissions ? JSON.parse((user as any).permissions) : null,
        },
        vendor: {
          id: vendor.id,
          slug: vendor.slug,
          name: setting?.companyName || vendor.name,
          urduName: setting?.urduCompanyName || vendor.urduName,
          phone: setting?.phone || vendor.phone,
          address: setting?.address || vendor.address,
          email: setting?.email || vendor.email,
          invoicePrefix: setting?.invoicePrefix || vendor.invoicePrefix,
        },
      });
      return;
    }

    res.status(401).json({ success: false, message: 'Invalid username/phone or password' });
  } catch (error: any) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Internal server error during login' });
  }
};

export const getProfile = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.isSuperAdmin) {
      const admin = await findPlatformAdminById(req.user.id);
      if (!admin) {
        res.status(404).json({ success: false, message: 'Super-admin not found' });
        return;
      }
      res.json({
        success: true,
        user: {
          id: admin.id,
          username: admin.username,
          fullName: admin.fullName,
          role: Role.SUPER_ADMIN,
          isSuperAdmin: true,
          vendorId: null,
          vendorSlug: null,
          vendorName: 'Nexura Platform Admin',
          permissions: [],
        },
        vendor: null,
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
        createdAt: true,
      },
    });

    const vendor = req.user.vendorId ? await getVendorById(req.user.vendorId) : null;
    const setting = await prisma.systemSetting.findFirst({
      select: {
        companyName: true,
        urduCompanyName: true,
        phone: true,
        address: true,
        email: true,
        invoicePrefix: true,
      },
    });

    const parsedUser = user
      ? {
          ...user,
          isSuperAdmin: false,
          vendorId: req.user.vendorId,
          vendorSlug: req.user.vendorSlug,
          vendorName: setting?.companyName || vendor?.name || req.user.vendorName,
          permissions: (user as any).permissions ? JSON.parse((user as any).permissions) : null,
        }
      : null;

    res.json({
      success: true,
      user: parsedUser,
      vendor: vendor
        ? {
            id: vendor.id,
            slug: vendor.slug,
            name: setting?.companyName || vendor.name,
            urduName: setting?.urduCompanyName || vendor.urduName,
            phone: setting?.phone || vendor.phone,
            address: setting?.address || vendor.address,
            email: setting?.email || vendor.email,
            invoicePrefix: setting?.invoicePrefix || vendor.invoicePrefix,
          }
        : null,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve profile' });
  }
};

export const getUsers = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const parsedUsers = users.map((u) => ({
      ...u,
      permissions: (u as any).permissions ? JSON.parse((u as any).permissions) : null,
    }));

    res.json({ success: true, users: parsedUsers });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve users' });
  }
};

export const createUser = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parseResult = createUserSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ success: false, errors: parseResult.error.flatten() });
      return;
    }

    const { username, fullName, phone, password, role, permissions } = parseResult.data;

    if (req.user?.role === Role.OPERATOR && role === Role.ADMIN) {
      res.status(403).json({
        success: false,
        message: 'Computer Operators cannot create Administrator accounts.',
      });
      return;
    }

    if (role === Role.ADMIN) {
      const existingAdmin = await prisma.user.findFirst({
        where: { role: Role.ADMIN },
      });
      if (existingAdmin) {
        res.status(400).json({
          success: false,
          message: 'Only ONE Vendor Admin account is permitted per vendor.',
        });
        return;
      }
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ username }, ...(phone ? [{ phone }] : [])],
      },
    });

    if (existingUser) {
      res.status(400).json({ success: false, message: 'Username or phone number is already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newUser = await prisma.user.create({
      data: {
        username,
        fullName,
        phone,
        passwordHash,
        role,
        permissions: permissions ? JSON.stringify(permissions) : null,
        isActive: true,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
        createdAt: true,
      },
    });

    const vendorId = getCurrentTenantId();
    await indexVendorUserIdentifier(vendorId, newUser.username);
    if (newUser.phone) await indexVendorUserIdentifier(vendorId, newUser.phone);

    await logAudit({
      userId: req.user?.id,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: newUser.id,
      details: { username: newUser.username, role: newUser.role },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      user: {
        ...newUser,
        permissions: (newUser as any).permissions ? JSON.parse((newUser as any).permissions) : null,
      },
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ success: false, message: 'Failed to create user' });
  }
};

export const updateUser = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { fullName, phone, role, isActive, password, permissions } = req.body;

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    if (req.user?.role === Role.OPERATOR) {
      if (existing.role === Role.ADMIN) {
        res.status(403).json({ success: false, message: 'Operators cannot modify Administrator accounts.' });
        return;
      }
      if (role === Role.ADMIN) {
        res.status(403).json({ success: false, message: 'Operators cannot promote users to Administrator.' });
        return;
      }
      if (permissions !== undefined) {
        res.status(403).json({ success: false, message: 'Operators cannot assign or modify user permissions.' });
        return;
      }
    }

    if (role === Role.ADMIN && existing.role !== Role.ADMIN) {
      const adminCount = await prisma.user.count({ where: { role: Role.ADMIN } });
      if (adminCount >= 1) {
        res.status(400).json({ success: false, message: 'Only ONE Vendor Admin account is permitted.' });
        return;
      }
    }

    const updateData: any = {};
    if (fullName) updateData.fullName = fullName;
    if (phone !== undefined) updateData.phone = phone;
    if (role) updateData.role = role;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (permissions !== undefined) {
      updateData.permissions = permissions ? JSON.stringify(permissions) : null;
    }
    if (password && password.trim().length >= 6) {
      updateData.passwordHash = await bcrypt.hash(password, 10);
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
      },
    });

    const vendorId = getCurrentTenantId();
    await indexVendorUserIdentifier(vendorId, updatedUser.username);
    if (updatedUser.phone) await indexVendorUserIdentifier(vendorId, updatedUser.phone);

    clearUserAuthCache(id, vendorId);

    await logAudit({
      userId: req.user?.id,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: id,
      details: { updatedFields: Object.keys(updateData) },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      user: {
        ...updatedUser,
        permissions: (updatedUser as any).permissions ? JSON.parse((updatedUser as any).permissions) : null,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update user' });
  }
};

export const changePassword = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { currentPassword, newPassword, targetUserId } = req.body;

    if (!newPassword || newPassword.trim().length < 6) {
      res.status(400).json({ success: false, message: 'New password must be at least 6 characters long.' });
      return;
    }

    // Super-admin changing their own password
    if (req.user?.isSuperAdmin) {
      const admin = await findPlatformAdminById(req.user.id);
      if (!admin) {
        res.status(404).json({ success: false, message: 'Account not found' });
        return;
      }
      if (!currentPassword) {
        res.status(400).json({ success: false, message: 'Current password is required.' });
        return;
      }
      const match = await bcrypt.compare(currentPassword, admin.passwordHash);
      if (!match) {
        res.status(400).json({ success: false, message: 'Current password does not match.' });
        return;
      }
      await upsertPlatformAdmin({
        username: admin.username,
        fullName: admin.fullName,
        password: newPassword.trim(),
      });
      res.json({ success: true, message: 'Super-admin password updated successfully!' });
      return;
    }

    let userIdToUpdate = req.user?.id;
    if (targetUserId && targetUserId !== req.user?.id) {
      if (req.user?.role !== Role.ADMIN) {
        res.status(403).json({ success: false, message: 'Only Vendor Administrators can reset credentials for other users.' });
        return;
      }
      userIdToUpdate = targetUserId;
    }

    if (!userIdToUpdate) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userIdToUpdate } });
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const isResettingOtherStaff = req.user?.role === Role.ADMIN && userIdToUpdate !== req.user?.id;
    if (!isResettingOtherStaff) {
      if (!currentPassword) {
        res.status(400).json({ success: false, message: 'Current password is required.' });
        return;
      }
      const match = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!match) {
        res.status(400).json({ success: false, message: 'Current password does not match.' });
        return;
      }
    }

    const newHash = await bcrypt.hash(newPassword.trim(), 10);
    await prisma.user.update({
      where: { id: userIdToUpdate },
      data: { passwordHash: newHash },
    });

    clearUserAuthCache(userIdToUpdate, getCurrentTenantId());

    await logAudit({
      userId: req.user?.id,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: userIdToUpdate,
      details: { changedFor: user.username },
      ipAddress: req.ip,
    });

    res.json({ success: true, message: `Password for "${user.username}" updated successfully!` });
  } catch (error) {
    console.error('changePassword error:', error);
    res.status(500).json({ success: false, message: 'Failed to change password' });
  }
};
