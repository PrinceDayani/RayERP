import { Server } from 'socket.io';
import ApprovalRequest from '../models/ApprovalRequest';
import { isAdmin } from '../utils/effectivePermissions';
import { logger } from '../utils/logger';

export const setupApprovalSocket = (io: Server) => {
  io.on('connection', (socket) => {
    // Rooms come from the authenticated connection, never from the payload. The
    // shared approvals feed carries every request, so it is for administrators only.
    socket.on('approval:join', async () => {
      const userId = (socket as any).userId;
      if (!userId) return;
      socket.join(`user:${userId}`);
      try {
        if (await isAdmin(socket.data.user)) socket.join('approvals');
      } catch (error: any) {
        logger.error('Approval room check failed', { socketId: socket.id, message: error?.message });
      }
    });

    // Leave approval room
    socket.on('approval:leave', () => {
      socket.leave('approvals');
    });
  });
};

// Emit approval created
export const emitApprovalCreated = (io: Server, approval: any, approverIds: string[]) => {
  approverIds.forEach(approverId => {
    io.to(`user:${approverId}`).emit('approval:new', approval);
  });
  io.to('approvals').emit('approval:created', approval);
};

// Emit approval updated
export const emitApprovalUpdated = (io: Server, approval: any) => {
  io.to(`user:${approval.requestedBy}`).emit('approval:updated', approval);
  io.to('approvals').emit('approval:statusChanged', approval);
};

// Emit approval approved
export const emitApprovalApproved = (io: Server, approval: any) => {
  io.to(`user:${approval.requestedBy}`).emit('approval:approved', approval);
  io.to('approvals').emit('approval:approved', approval);
};

// Emit approval rejected
export const emitApprovalRejected = (io: Server, approval: any) => {
  io.to(`user:${approval.requestedBy}`).emit('approval:rejected', approval);
  io.to('approvals').emit('approval:rejected', approval);
};
