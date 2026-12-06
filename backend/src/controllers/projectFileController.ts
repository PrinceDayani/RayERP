//path: backend/src/controllers/projectFileController.ts

import { Request, Response } from 'express';
import multer from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import * as zlib from 'zlib';
import * as crypto from 'crypto';
import mongoose from 'mongoose';
import { promisify } from 'util';
import ProjectFile, { PROJECT_FILE_CATEGORIES } from '../models/ProjectFile';
import Project from '../models/Project';
import { logActivity } from '../utils/activityLogger';
import { logger } from '../utils/logger';
import { UPLOADS_DIR } from '../middleware/upload.middleware';
import { canEditAllProjects } from '../middleware/projectAccess.middleware';

const gunzip = promisify(zlib.gunzip);

// Extend Request interface to include file property
interface MulterRequest extends Request {
  file?: Express.Multer.File;
}

// Project files live on disk under the uploads volume; Mongo keeps only the metadata.
// ProjectFile.path holds the location relative to UPLOADS_DIR ("projects/<name>").
const PROJECT_FILES_SUBDIR = 'projects';
const PROJECT_FILES_DIR = path.join(UPLOADS_DIR, PROJECT_FILES_SUBDIR);
if (!fs.existsSync(PROJECT_FILES_DIR)) {
  fs.mkdirSync(PROJECT_FILES_DIR, { recursive: true });
}

/**
 * Absolute path of a stored ProjectFile.path, or null when it falls outside the uploads
 * directory. Older records hold an absolute path, newer ones a path relative to UPLOADS_DIR.
 */
export const resolveProjectFilePath = (storedPath: unknown): string | null => {
  if (typeof storedPath !== 'string' || !storedPath) return null;
  const base = path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(base, storedPath);
  return resolved.startsWith(base + path.sep) ? resolved : null;
};

// Extension -> MIME types accepted for it. Anything else is rejected.
const PROJECT_FILE_TYPES: Record<string, string[]> = {
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.gif': ['image/gif'],
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.txt': ['text/plain'],
  '.zip': ['application/zip', 'application/x-zip-compressed'],
  '.rar': ['application/vnd.rar', 'application/x-rar-compressed']
};

const projectFileExt = (file: Express.Multer.File): string | null => {
  const ext = path.extname(file.originalname).toLowerCase();
  return PROJECT_FILE_TYPES[ext]?.includes(file.mimetype) ? ext : null;
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, PROJECT_FILES_DIR);
  },
  // Server-side name; the client's filename is kept only as metadata (originalName).
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${projectFileExt(file) ?? ''}`);
  }
});

export const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (projectFileExt(file)) {
      return cb(null, true);
    }
    cb(Object.assign(new Error('Invalid file type'), { statusCode: 400 }));
  }
});

// Remove an uploaded file that will not be recorded.
const discardUpload = (file?: Express.Multer.File) => {
  if (!file) return;
  fs.unlink(file.path, err => {
    if (err && err.code !== 'ENOENT') logger.warn('Could not remove discarded project upload', { message: err.message });
  });
};

// Get all files for a project
export const getProjectFiles = async (req: Request, res: Response) => {
  try {
    const { id: projectId } = req.params;

    // Check if project exists
    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    // A caller can ask for one slice of the register, e.g. only final drawings
    // or only certificates.
    const fileFilter: any = { project: projectId };
    const requestedCategory = String(req.query.category || '').trim();
    if (requestedCategory) {
      if (!(PROJECT_FILE_CATEGORIES as readonly string[]).includes(requestedCategory)) {
        return res.status(400).json({
          success: false,
          message: `Invalid category. Allowed: ${PROJECT_FILE_CATEGORIES.join(', ')}`
        });
      }
      fileFilter.category = requestedCategory;
    }

    const files = await ProjectFile.find(fileFilter)
      .select('-fileData')
      .populate('uploadedBy', 'name email')
      .populate('sharedWithDepartments', 'name description')
      .populate('sharedWithUsers', 'name email')
      .populate('phase', 'name order')
      .populate('approvedBy', 'name email')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: files });
  } catch (error) {
    logger.error('Error fetching project files:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Upload file to project
export const uploadProjectFile = async (req: MulterRequest, res: Response) => {
  let recorded = false;
  try {
    const { id: projectId } = req.params;
    const { sharedWithDepartments } = req.body;
    const userId = (req as any).user._id;

    // Check if project exists
    const project = await Project.findById(projectId);
    if (!project) {
      discardUpload(req.file);
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const { sharedWithUsers, shareType, documentNumber, revision, phase, issuedDate } = req.body;

    const category = String(req.body.category || 'other').trim();
    if (!(PROJECT_FILE_CATEGORIES as readonly string[]).includes(category)) {
      discardUpload(req.file);
      return res.status(400).json({
        success: false,
        message: `Invalid category. Allowed: ${PROJECT_FILE_CATEGORIES.join(', ')}`
      });
    }

    const parsedIssuedDate = issuedDate ? new Date(issuedDate) : undefined;
    if (parsedIssuedDate && isNaN(parsedIssuedDate.getTime())) {
      discardUpload(req.file);
      return res.status(400).json({ success: false, message: 'Invalid issued date' });
    }

    const projectFile = new ProjectFile({
      name: req.file.filename,
      originalName: req.file.originalname,
      path: `${PROJECT_FILES_SUBDIR}/${req.file.filename}`,
      size: req.file.size,
      originalSize: req.file.size,
      mimeType: req.file.mimetype,
      project: projectId,
      category,
      documentNumber: documentNumber ? String(documentNumber).trim() : undefined,
      revision: revision ? String(revision).trim() : undefined,
      phase: phase && mongoose.Types.ObjectId.isValid(phase) ? phase : undefined,
      issuedDate: parsedIssuedDate,
      // Drawings and certificates enter the register awaiting sign-off;
      // anything else is just a file and needs no approval trail.
      approvalStatus: category === 'other' ? 'draft' : 'pending',
      uploadedBy: userId,
      sharedWithDepartments: sharedWithDepartments ? JSON.parse(sharedWithDepartments) : [],
      sharedWithUsers: sharedWithUsers ? JSON.parse(sharedWithUsers) : [],
      shareType: shareType || 'department',
      storageType: 'disk',
      compressed: false
    });

    await projectFile.save();
    recorded = true;

    await projectFile.populate('uploadedBy', 'name email');

    // Log activity
    const user = (req as any).user;
    await logActivity({
      userId: userId,
      userName: user.name || user.email,
      action: 'share',
      resource: `File: ${req.file.originalname}`,
      resourceType: 'file',
      resourceId: projectFile._id,
      projectId: projectId,
      details: `Shared file "${req.file.originalname}" in project`,
      visibility: 'management',
      metadata: { fileName: req.file.originalname, fileSize: req.file.size }
    });

    res.status(201).json({ success: true, data: projectFile.toObject() });
  } catch (error) {
    if (!recorded) discardUpload(req.file);
    logger.error('Error uploading file:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Download project file. checkProjectAccess on the route limits this to project members and
// privileged roles; the lookup is scoped to the project in the URL.
export const downloadProjectFile = async (req: Request, res: Response) => {
  try {
    const { id: projectId, fileId } = req.params;

    const file = await ProjectFile.findOne({
      _id: fileId,
      project: projectId
    });

    if (!file) {
      return res.status(404).json({ message: 'File not found' });
    }

    // Always a download, typed as recorded at upload; never rendered by the browser.
    const sendHeaders = () => {
      res.attachment(file.originalName);
      res.type(file.mimeType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    };

    // Older records keep their bytes inline in Mongo
    if (file.fileData && file.fileData.length > 0) {
      let fileData = file.fileData;

      // Decompress if compressed
      if (file.compressed) {
        fileData = await gunzip(file.fileData);
      }

      sendHeaders();
      return res.send(fileData);
    }

    const filePath = resolveProjectFilePath(file.path);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File data not found' });
    }

    sendHeaders();
    res.sendFile(filePath, err => {
      if (err) {
        logger.error('Error streaming project file', { fileId, message: err.message });
        if (!res.headersSent) res.status(500).json({ message: 'Internal server error' });
      }
    });
  } catch (error) {
    logger.error('Error downloading file:', { message: error?.message });
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Share file with departments/users
export const shareProjectFile = async (req: Request, res: Response) => {
  try {
    const { id: projectId, fileId } = req.params;
    const { departmentIds, userIds, shareType } = req.body;
    const userId = (req as any).user.id;
    const user = (req as any).user;

    const file = await ProjectFile.findOne({ _id: fileId, project: projectId });
    if (!file) {
      return res.status(404).json({ message: 'File not found' });
    }

    if (shareType === 'department' || shareType === 'both') {
      file.sharedWithDepartments = departmentIds || [];
    }
    if (shareType === 'user' || shareType === 'both') {
      file.sharedWithUsers = userIds || [];
    }
    file.shareType = shareType;

    await file.save();
    await file.populate([
      { path: 'sharedWithDepartments', select: 'name' },
      { path: 'sharedWithUsers', select: 'name email' }
    ]);

    await logActivity({
      userId,
      userName: user.name || user.email,
      action: 'update',
      resource: `File: ${file.originalName}`,
      resourceType: 'file',
      resourceId: fileId,
      projectId,
      details: `Updated sharing settings for "${file.originalName}"`,
      visibility: 'management'
    });

    const response = file.toObject();
    delete response.fileData;
    res.json(response);
  } catch (error) {
    logger.error('Error sharing file:', { message: error?.message });
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Get files shared with user
export const getSharedFiles = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { departmentId } = req.query;

    const query: any = {
      $or: [
        { sharedWithUsers: userId },
        ...(departmentId ? [{ sharedWithDepartments: departmentId }] : [])
      ]
    };

    const files = await ProjectFile.find(query)
      .select('-fileData')
      .populate('project', 'name')
      .populate('uploadedBy', 'name email')
      .populate('sharedWithDepartments', 'name')
      .populate('sharedWithUsers', 'name email')
      .sort({ createdAt: -1 });

    res.json(files);
  } catch (error) {
    logger.error('Error fetching shared files:', { message: error?.message });
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Delete project file
/**
 * Edit a file's register entry: its category, document number, revision, phase
 * and approval state. Approving or rejecting is restricted to the project's
 * owner and managers, so a drawing cannot sign itself off.
 */
export const updateProjectFileMetadata = async (req: Request, res: Response) => {
  try {
    const { id: projectId, fileId } = req.params;
    const user = (req as any).user;

    const file = await ProjectFile.findOne({ _id: fileId, project: projectId });
    if (!file) {
      return res.status(404).json({ success: false, message: 'File not found' });
    }

    if (req.body.category !== undefined) {
      const category = String(req.body.category).trim();
      if (!(PROJECT_FILE_CATEGORIES as readonly string[]).includes(category)) {
        return res.status(400).json({
          success: false,
          message: `Invalid category. Allowed: ${PROJECT_FILE_CATEGORIES.join(', ')}`
        });
      }
      file.category = category as any;
    }

    if (req.body.documentNumber !== undefined) {
      file.documentNumber = String(req.body.documentNumber || '').trim() || undefined;
    }
    if (req.body.revision !== undefined) {
      file.revision = String(req.body.revision || '').trim() || undefined;
    }
    if (req.body.phase !== undefined) {
      if (req.body.phase && !mongoose.Types.ObjectId.isValid(req.body.phase)) {
        return res.status(400).json({ success: false, message: 'Invalid phase id' });
      }
      file.phase = req.body.phase || undefined;
    }
    if (req.body.issuedDate !== undefined) {
      if (!req.body.issuedDate) {
        file.issuedDate = undefined;
      } else {
        const issuedDate = new Date(req.body.issuedDate);
        if (isNaN(issuedDate.getTime())) {
          return res.status(400).json({ success: false, message: 'Invalid issued date' });
        }
        file.issuedDate = issuedDate;
      }
    }

    if (req.body.approvalStatus !== undefined) {
      const approvalStatus = String(req.body.approvalStatus).trim();
      if (!['draft', 'pending', 'approved', 'rejected'].includes(approvalStatus)) {
        return res.status(400).json({ success: false, message: 'Invalid approval status' });
      }

      if (approvalStatus === 'approved' || approvalStatus === 'rejected') {
        const project = await Project.findById(projectId).select('owner managers');
        const editsAllProjects = await canEditAllProjects(user as any);
        const isOwner = project?.owner?.toString() === user._id?.toString();
        const isManager = !!project?.managers?.some(
          (m: any) => m.toString() === user._id?.toString()
        );
        if (!editsAllProjects && !isOwner && !isManager) {
          return res.status(403).json({
            success: false,
            message: 'Only the project owner or a manager can approve documents'
          });
        }
        file.approvedBy = user._id;
        file.approvedAt = new Date();
      } else {
        file.approvedBy = undefined;
        file.approvedAt = undefined;
      }

      file.approvalStatus = approvalStatus as any;
    }

    await file.save();

    const response = file.toObject();
    delete response.fileData;

    res.json({ success: true, data: response });
  } catch (error) {
    logger.error('Error updating file metadata:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

export const deleteProjectFile = async (req: Request, res: Response) => {
  try {
    const { id: projectId, fileId } = req.params;
    const userId = (req as any).user.id;
    const user = (req as any).user;

    const file = await ProjectFile.findOne({ 
      _id: fileId, 
      project: projectId 
    });

    if (!file) {
      return res.status(404).json({ success: false, message: 'File not found' });
    }

    const fileName = file.originalName;

    // Delete from database, then the bytes on disk (a leftover file is swept by the cleanup job)
    await ProjectFile.findByIdAndDelete(fileId);

    const filePath = file.fileData?.length ? null : resolveProjectFilePath(file.path);
    if (filePath) {
      fs.unlink(filePath, err => {
        if (err && err.code !== 'ENOENT') logger.warn('Could not remove project file from disk', { fileId, message: err.message });
      });
    }

    // Log activity
    await logActivity({
      userId: userId,
      userName: user.name || user.email,
      action: 'delete',
      resource: `File: ${fileName}`,
      resourceType: 'file',
      resourceId: fileId,
      projectId: projectId,
      details: `Deleted file "${fileName}" from project`,
      visibility: 'management',
      metadata: { fileName }
    });

    res.json({ success: true, data: { message: 'File deleted successfully' } });
  } catch (error) {
    logger.error('Error deleting file:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}