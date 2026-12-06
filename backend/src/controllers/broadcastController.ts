import { Request, Response } from 'express';
import Broadcast from '../models/Broadcast';
import Employee from '../modules/hr/employees/Employee';
import Department from '../modules/hr/departments/Department';
import { io } from '../server';
import { hasPermission, isAdmin, isRoot } from '../utils/effectivePermissions';
import { ADMIN_ROOM } from '../socket/auth.socket';

export const broadcastController = {
  // Send broadcast message
  sendBroadcast: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { content, type, departmentId } = req.body;

      if (type === 'webapp' && !isRoot(req.user)) {
        return res.status(403).json({ success: false, message: 'Only root can send webapp broadcasts' });
      }

      if (type === 'department' && !(await isAdmin(req.user)) && !(await hasPermission(req.user, 'notifications.manage'))) {
        return res.status(403).json({ success: false, message: 'Only admins can send department broadcasts' });
      }

      const broadcast = await Broadcast.create({
        sender: userId,
        content,
        type,
        departmentId: type === 'department' ? departmentId : undefined,
        timestamp: new Date(),
        readBy: []
      });

      const populatedBroadcast = await Broadcast.findById(broadcast._id)
        .populate('sender', 'name email')
        .populate('departmentId', 'name');

      // Emit via socket: a webapp broadcast (Root only) goes to everyone; a department
      // broadcast goes to that department's members and administrators.
      if (type === 'webapp') {
        io.emit('broadcast:webapp', populatedBroadcast);
      } else if (type === 'department' && departmentId) {
        const department = await Department.findById(departmentId).select('name').lean();
        const members = department
          ? await Employee.find({ $or: [{ department: department.name }, { departments: department.name }] }).select('user').lean()
          : [];
        const rooms = [ADMIN_ROOM, ...members.filter(m => m.user).map(m => `user-${m.user}`)];
        io.to(rooms).emit('broadcast:department', { departmentId, broadcast: populatedBroadcast });
      }

      res.json({ success: true, data: populatedBroadcast });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Get broadcasts for user
  getBroadcasts: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      // Broadcast.departmentId is a Department id; Employee.department(s) hold department names.
      const employee = await Employee.findOne({ user: userId }).select('department departments').lean();
      const names = employee ? [...(employee.departments || []), ...(employee.department ? [employee.department] : [])] : [];
      const departments = names.length > 0 ? await Department.find({ name: { $in: names } }).select('_id').lean() : [];

      const broadcasts = await Broadcast.find({
        $or: [
          { type: 'webapp' },
          { type: 'department', departmentId: { $in: departments.map(d => d._id) } }
        ]
      })
        .populate('sender', 'name email')
        .populate('departmentId', 'name')
        .sort({ timestamp: -1 })
        .limit(50);

      res.json({ success: true, data: broadcasts });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Mark broadcast as read
  markAsRead: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { broadcastId } = req.params;

      const broadcast = await Broadcast.findById(broadcastId);
      if (!broadcast) {
        return res.status(404).json({ success: false, message: 'Broadcast not found' });
      }

      if (!broadcast.readBy.includes(userId)) {
        broadcast.readBy.push(userId);
        await broadcast.save();
      }

      res.json({ success: true, message: 'Marked as read' });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
};

export default broadcastController;
