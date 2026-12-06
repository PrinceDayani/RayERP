import { Request, Response } from 'express';
import Achievement from './Achievement';
import Employee from '../employees/Employee';

const ACHIEVEMENT_FIELDS = [
    'title', 'description', 'date', 'category', 'issuer',
    'credentialId', 'credentialUrl', 'expiryDate', 'tags'
] as const;

// Only user-editable fields; employee, verification, attachments and createdBy stay server-owned.
const pickAchievementFields = (body: any) => {
    const picked: Record<string, unknown> = {};
    for (const field of ACHIEVEMENT_FIELDS) {
        if (body?.[field] !== undefined) picked[field] = body[field];
    }
    // Rendered as a link, so only web URLs.
    if (picked.credentialUrl !== undefined && picked.credentialUrl !== '' &&
        !/^https?:\/\//i.test(String(picked.credentialUrl))) {
        delete picked.credentialUrl;
    }
    return picked;
};

// Get all achievements for an employee
export const getEmployeeAchievements = async (req: Request, res: Response) => {
    try {
        const { employeeId } = req.params;
        const { category, verified } = req.query;

        const filter: any = { employee: employeeId };

        if (category) {
            filter.category = category;
        }

        if (verified !== undefined) {
            filter.verified = verified === 'true';
        }

        const achievements = await Achievement.find(filter)
            .sort({ date: -1 })
            .populate('createdBy', 'name email')
            .populate('verifiedBy', 'name email');

        res.json({ success: true, data: achievements });
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// Get single achievement
export const getAchievement = async (req: Request, res: Response) => {
    try {
        const achievement = await Achievement.findById(req.params.id)
            .populate('employee', 'firstName lastName employeeId')
            .populate('createdBy', 'name email')
            .populate('verifiedBy', 'name email');

        if (!achievement) {
            return res.status(404).json({ message: 'Achievement not found' });
        }

        res.json(achievement);
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

// Create achievement
export const createAchievement = async (req: Request, res: Response) => {
    try {
        const { employeeId } = req.params;

        // Verify employee exists
        const employee = await Employee.findById(employeeId);
        if (!employee) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }

        const achievement = new Achievement({
            ...pickAchievementFields(req.body),
            employee: employeeId,
            createdBy: (req as any).user._id
        });

        await achievement.save();

        const populated = await achievement.populate('createdBy', 'name email');

        res.status(201).json({ success: true, data: populated });
    } catch (error: any) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// Update achievement
export const updateAchievement = async (req: Request, res: Response) => {
    try {
        const achievement = await Achievement.findByIdAndUpdate(
            req.params.id,
            pickAchievementFields(req.body),
            { new: true, runValidators: true }
        )
            .populate('createdBy', 'name email')
            .populate('verifiedBy', 'name email');

        if (!achievement) {
            return res.status(404).json({ success: false, message: 'Achievement not found' });
        }

        res.json({ success: true, data: achievement });
    } catch (error: any) {
        res.status(400).json({ success: false, message: error.message });
    }
};

// Delete achievement
export const deleteAchievement = async (req: Request, res: Response) => {
    try {
        const achievement = await Achievement.findByIdAndDelete(req.params.id);

        if (!achievement) {
            return res.status(404).json({ message: 'Achievement not found' });
        }

        res.json({ message: 'Achievement deleted successfully' });
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

// Verify achievement
export const verifyAchievement = async (req: Request, res: Response) => {
    try {
        const achievement = await Achievement.findById(req.params.id);

        if (!achievement) {
            return res.status(404).json({ success: false, message: 'Achievement not found' });
        }

        await achievement.verify((req as any).user._id);

        const updated = await Achievement.findById(req.params.id)
            .populate('createdBy', 'name email')
            .populate('verifiedBy', 'name email');

        res.json({ success: true, data: updated });
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// Unverify achievement
export const unverifyAchievement = async (req: Request, res: Response) => {
    try {
        const achievement = await Achievement.findById(req.params.id);

        if (!achievement) {
            return res.status(404).json({ message: 'Achievement not found' });
        }

        await achievement.unverify();

        const updated = await Achievement.findById(req.params.id)
            .populate('createdBy', 'name email');

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

// Get expiring certifications
export const getExpiringCertifications = async (req: Request, res: Response) => {
    try {
        const { employeeId } = req.params;

        const expiring = await (Achievement as any).getExpiring(employeeId);
        res.json({ success: true, data: expiring });
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// Get achievements by category
export const getAchievementsByCategory = async (req: Request, res: Response) => {
    try {
        const { employeeId } = req.params;

        const achievements = await Achievement.find({ employee: employeeId });

        const grouped = achievements.reduce((acc: any, achievement) => {
            if (!acc[achievement.category]) {
                acc[achievement.category] = [];
            }
            acc[achievement.category].push(achievement);
            return acc;
        }, {});

        res.json(grouped);
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

// Get achievement statistics
export const getAchievementStats = async (req: Request, res: Response) => {
    try {
        const { employeeId } = req.params;

        const achievements = await Achievement.find({ employee: employeeId });

        const stats = {
            total: achievements.length,
            byCategory: {} as any,
            verified: achievements.filter(a => a.verified).length,
            expiringSoon: achievements.filter(a => (a as any).isExpiringSoon).length,
            expired: achievements.filter(a => (a as any).isExpired).length
        };

        achievements.forEach(achievement => {
            if (!stats.byCategory[achievement.category]) {
                stats.byCategory[achievement.category] = 0;
            }
            stats.byCategory[achievement.category]++;
        });

        res.json({ success: true, data: stats });
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
};
