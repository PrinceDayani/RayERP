// backend/src/controllers/contactController.ts
import { Request, Response } from 'express';
import Contact, { IContact } from '../models/Contact';
import { logger } from '../utils/logger';
import rateLimit from 'express-rate-limit';
import { body, param, query, validationResult } from 'express-validator';
import { createCustomerLedgerAccount } from '../utils/customerLedger';
import Notification from '../models/Notification';
import { Types } from 'mongoose';
import { isRoot } from '../utils/effectivePermissions';
import { emitToUser } from '../utils/socket.utils';
import { ROOT_ROOM } from '../socket/auth.socket';

// Rate limiting for contact operations
export const contactRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { success: false, message: 'Too many contact requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation middleware
export const validateContactCreation = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name is required and must be 1-100 characters'),
  body('email').optional().isEmail().normalizeEmail().withMessage('Invalid email format'),
  body('phone').trim().isLength({ min: 1, max: 20 }).withMessage('Phone is required and must be 1-20 characters'),
  body('visibilityLevel').isIn(['universal', 'departmental', 'personal']).withMessage('Invalid visibility level'),
  body('contactType').optional().isIn(['company', 'personal', 'vendor', 'client', 'partner']).withMessage('Invalid contact type'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid priority'),
  body('status').optional().isIn(['active', 'inactive', 'archived']).withMessage('Invalid status'),
];

export const validateContactUpdate = [
  param('id').isMongoId().withMessage('Invalid contact ID'),
  body('name').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Name must be 1-100 characters'),
  body('email').optional().isEmail().normalizeEmail().withMessage('Invalid email format'),
  body('phone').optional().trim().isLength({ min: 1, max: 20 }).withMessage('Phone must be 1-20 characters'),
  body('visibilityLevel').optional().isIn(['universal', 'departmental', 'personal']).withMessage('Invalid visibility level'),
];

export const validateContactId = [
  param('id').isMongoId().withMessage('Invalid contact ID')
];

// Utility functions
const getUserId = (req: Request): string => {
  if (!req.user?.id) {
    throw new Error('User not authenticated');
  }
  return req.user.id;
};

const handleValidationErrors = (req: Request, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn('Validation errors in contact operation', { errors: errors.array(), userId: req.user?.id });
    return res.status(400).json({ 
      success: false, 
      message: 'Validation failed', 
      errors: errors.array() 
    });
  }
  return null;
};

// Contact.department is a Department id, while Employee.department / departments hold
// department names; resolve the user's department names to ids.
const userDepartmentIds = async (userId: Types.ObjectId): Promise<Types.ObjectId[]> => {
  const Employee = require('../modules/hr/employees/Employee').default;
  const Department = require('../modules/hr/departments/Department').default;
  const employee = await Employee.findOne({ user: userId }).select('department departments').lean();
  if (!employee) return [];
  const names = Array.from(new Set([...(employee.departments || []), ...(employee.department ? [employee.department] : [])]));
  if (names.length === 0) return [];
  const departments = await Department.find({ name: { $in: names } }).select('_id').lean();
  return departments.map((d: any) => d._id);
};

// Contacts the user may see: all of them for Root; otherwise universal contacts, their own
// personal contacts and departmental contacts of their departments. Ids are ObjectIds so the
// filter also works in an aggregation $match.
const contactVisibilityFilter = async (user: any): Promise<Record<string, any>> => {
  if (isRoot(user)) return {};
  const userId = new Types.ObjectId(String(user._id));
  const conditions: any[] = [
    { visibilityLevel: 'universal' },
    { visibilityLevel: 'personal', createdBy: userId }
  ];
  const departmentIds = await userDepartmentIds(userId);
  if (departmentIds.length > 0) {
    conditions.push({ visibilityLevel: 'departmental', department: { $in: departmentIds } });
  }
  return { $or: conditions };
};

const refId = (value: any): string | null => {
  const id = value && typeof value === 'object' && value._id ? value._id : value;
  return id ? id.toString() : null;
};

// Sends a contact event only to users who may see the contact (see contactVisibilityFilter):
// everyone for universal contacts; otherwise the creator, members of the contact's department
// and Root.
const emitContactEvent = async (contact: any, event: string, payload: any): Promise<void> => {
  try {
    const { io } = await import('../server');
    if (contact.visibilityLevel === 'universal') {
      io.emit(event, payload);
      return;
    }
    const rooms = new Set<string>([ROOT_ROOM]);
    const creatorId = refId(contact.createdBy);
    if (creatorId) rooms.add(`user-${creatorId}`);
    const departmentId = refId(contact.department);
    if (contact.visibilityLevel === 'departmental' && departmentId) {
      const Employee = require('../modules/hr/employees/Employee').default;
      const Department = require('../modules/hr/departments/Department').default;
      const department = await Department.findById(departmentId).select('name').lean();
      if (department) {
        const members = await Employee.find({ $or: [{ department: department.name }, { departments: department.name }] })
          .select('user')
          .lean();
        members.forEach((m: any) => m.user && rooms.add(`user-${m.user}`));
      }
    }
    io.to(Array.from(rooms)).emit(event, payload);
  } catch (error) {
    logger.error('Contact event emit failed', { event, message: error instanceof Error ? error.message : 'Unknown error' });
  }
};

const sanitizeContactData = (data: any) => {
  const sanitized: any = {};
  const allowedFields = [
    'name', 'email', 'phone', 'company', 'position', 'address', 'notes', 'tags', 'reference', 
    'alternativePhone', 'visibilityLevel', 'department', 'contactType', 'role', 'priority', 
    'status', 'website', 'linkedIn', 'twitter', 'birthday', 'anniversary', 'industry', 
    'companySize', 'annualRevenue', 'isCustomer', 'isVendor'
  ];
  
  allowedFields.forEach(field => {
    if (data[field] !== undefined) {
      if (typeof data[field] === 'string') {
        sanitized[field] = data[field].trim();
      } else {
        sanitized[field] = data[field];
      }
    }
  });
  
  return sanitized;
};

// Get all contacts for the logged-in user with visibility filtering
export const getContacts = async (req: Request, res: Response) => {
  const startTime = Date.now();
  let userId: string;
  
  try {
    userId = getUserId(req);
    const { status, page = '1', limit = '50', search } = req.query;
    
    // Validate pagination parameters
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 50));
    const skip = (pageNum - 1) * limitNum;
    
    // Build visibility filter
    const filter: any = await contactVisibilityFilter(req.user);
    
    if (status && status !== 'all') {
      filter.status = status;
    }
    
    // Add search functionality
    if (search && typeof search === 'string') {
      const searchRegex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { name: searchRegex },
          { email: searchRegex },
          { phone: searchRegex },
          { company: searchRegex }
        ]
      });
    }
    
    const [contacts, total] = await Promise.all([
      Contact.find(filter)
        .populate('department', 'name')
        .populate('createdBy', 'name email')
        .sort({ name: 1, _id: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean()
        .exec(),
      Contact.countDocuments(filter)
    ]);
    
    const duration = Date.now() - startTime;
    logger.info('Contacts fetched successfully', { 
      userId, 
      count: contacts.length, 
      total, 
      duration,
      page: pageNum,
      limit: limitNum
    });
      
    return res.status(200).json({ 
      success: true, 
      data: contacts,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Error fetching contacts', { 
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: userId || 'unknown',
      duration
    });
    return res.status(500).json({ success: false, message: 'Error fetching contacts' });
  }
};

// Get a single contact by ID with visibility check
export const getContactById = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { id } = req.params;
    
    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({ message: 'Invalid contact ID' });
    }
    
    const contact = await Contact.findById(id)
      .populate('department', 'name')
      .populate('createdBy', 'name email')
      .lean();

    if (!contact) {
      return res.status(404).json({ message: 'Contact not found' });
    }
    
    // Check visibility permissions
    const contactDepartmentId = (contact.department as any)?._id;
    const canView = isRoot(req.user) ||
      contact.visibilityLevel === 'universal' ||
      (contact.visibilityLevel === 'personal' && (contact.createdBy as any)?._id?.toString() === userId) ||
      (contact.visibilityLevel === 'departmental' &&
       !!contactDepartmentId &&
       (await userDepartmentIds(new Types.ObjectId(userId))).some(deptId => deptId.equals(contactDepartmentId)));
    
    if (!canView) {
      return res.status(403).json({ message: 'Access denied' });
    }

    return res.status(200).json({ success: true, data: contact });
  } catch (error) {
    logger.error('Error fetching contact by ID', {
      error: error instanceof Error ? error.message : 'Unknown error',
      userId: req.user?.id || 'unknown'
    });
    return res.status(500).json({ success: false, message: 'Error fetching contact' });
  }
};

// Create a new contact
export const createContact = async (req: Request, res: Response) => {
  const startTime = Date.now();
  let userId: string;
  
  try {
    // Handle validation errors
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;
    
    userId = getUserId(req);
    const sanitizedData = sanitizeContactData(req.body);
    const { 
      name, email, phone, company, position, address, notes, tags, reference, alternativePhone,
      visibilityLevel, department, contactType, role, priority, status, website, linkedIn, twitter, 
      birthday, anniversary, industry, companySize, annualRevenue, isCustomer, isVendor
    } = sanitizedData;

    // Additional business logic validation
    if (visibilityLevel === 'departmental') {
      if (!department) {
        return res.status(400).json({ success: false, message: 'Department is required for departmental contacts' });
      }
      
      // Verify department exists
      const Department = require('../modules/hr/departments/Department').default;
      const deptExists = await Department.findById(department).lean();
      if (!deptExists) {
        return res.status(400).json({ success: false, message: 'Department not found' });
      }
    }

    // Check for duplicate contacts (same phone or email)
    const duplicateFilter: any = { $or: [{ phone }] };
    if (email) duplicateFilter.$or.push({ email });
    
    const existingContact = await Contact.findOne(duplicateFilter).lean();
    if (existingContact) {
      logger.warn('Attempt to create duplicate contact', { userId, phone, email });
      return res.status(409).json({ 
        success: false, 
        message: 'Contact with this phone or email already exists' 
      });
    }

    const newContact = new Contact({
      name,
      email,
      phone,
      company,
      position,
      address,
      notes,
      tags: Array.isArray(tags) ? tags.filter(Boolean) : [],
      reference,
      alternativePhone,
      visibilityLevel,
      department: visibilityLevel === 'departmental' ? department : undefined,
      contactType: contactType || 'personal',
      role,
      priority: priority || 'medium',
      status: status || 'active',
      website,
      linkedIn,
      twitter,
      birthday,
      anniversary,
      industry,
      companySize,
      annualRevenue,
      isCustomer: Boolean(isCustomer),
      isVendor: Boolean(isVendor),
      createdBy: userId,
    });

    const savedContact = await newContact.save();
    await savedContact.populate(['department', 'createdBy']);
    
    // Auto-create ledger account if marked as customer or vendor
    if (isCustomer || isVendor) {
      try {
        const accountId = await createCustomerLedgerAccount(
          savedContact._id.toString(), 
          savedContact.name, 
          userId, 
          Boolean(isVendor)
        );
        savedContact.ledgerAccountId = accountId;
        await savedContact.save();
        
        const accountType = isVendor ? 'Vendor' : 'Customer';
        logger.info(`${accountType} ledger account auto-created`, { contactId: savedContact._id, accountId });
        
        // Create notification
        const notification = await Notification.create({
          userId,
          type: 'success',
          title: `${accountType} Account Created`,
          message: `${accountType} "${savedContact.name}" has been created with ledger account.`,
          priority: 'medium',
          actionUrl: `/dashboard/contacts/${savedContact._id}`,
          metadata: { contactId: savedContact._id, accountId, accountType }
        });
        
        // Emit real-time notification
        emitToUser(userId, 'notification:new', notification);
      } catch (ledgerError) {
        logger.warn('Failed to create ledger account', { 
          error: ledgerError instanceof Error ? ledgerError.message : 'Unknown error',
          contactId: savedContact._id,
          isCustomer,
          isVendor
        });
      }
    }
    
    const duration = Date.now() - startTime;
    logger.info('Contact created successfully', { 
      userId, 
      contactId: savedContact._id, 
      name: savedContact.name,
      duration
    });
    
    // Emit real-time update
    await emitContactEvent(savedContact, 'contact:created', {
      _id: savedContact._id,
      name: savedContact.name,
      email: savedContact.email,
      isCustomer: savedContact.isCustomer
    });
    
    return res.status(201).json({ success: true, data: savedContact });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Error creating contact', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: userId || 'unknown',
      duration,
      requestBody: req.body
    });
    
    if (error instanceof Error) {
      if (error.name === 'ValidationError') {
        return res.status(400).json({ success: false, message: error.message });
      }
      if (error.name === 'MongoServerError' && (error as any).code === 11000) {
        return res.status(409).json({ success: false, message: 'Contact already exists' });
      }
    }
    
    return res.status(500).json({ success: false, message: 'Error creating contact' });
  }
};

// Update an existing contact with enhanced validation
export const updateContact = async (req: Request, res: Response) => {
  const startTime = Date.now();
  let userId: string;
  
  try {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;
    
    userId = getUserId(req);
    const { id } = req.params;

    const contact = await Contact.findById(id);

    if (!contact) {
      return res.status(404).json({ success: false, message: 'Contact not found' });
    }
    
    if (contact.createdBy.toString() !== userId) {
      logger.warn('Unauthorized contact update attempt', { userId, contactId: id });
      return res.status(403).json({ success: false, message: 'Only the creator can update this contact' });
    }
    
    const sanitizedData = sanitizeContactData(req.body);
    
    // Validate visibility level change
    if (sanitizedData.visibilityLevel === 'departmental') {
      if (!sanitizedData.department) {
        return res.status(400).json({ success: false, message: 'Department is required for departmental contacts' });
      }
      
      const Department = require('../modules/hr/departments/Department').default;
      const deptExists = await Department.findById(sanitizedData.department).lean();
      if (!deptExists) {
        return res.status(400).json({ success: false, message: 'Department not found' });
      }
    }
    
    // Update fields with sanitization
    Object.keys(sanitizedData).forEach(key => {
      if (sanitizedData[key] !== undefined && key !== 'createdBy') {
        (contact as any)[key] = sanitizedData[key];
      }
    });
    
    // Handle department logic
    if (sanitizedData.visibilityLevel !== undefined) {
      contact.visibilityLevel = sanitizedData.visibilityLevel;
      if (sanitizedData.visibilityLevel !== 'departmental') {
        contact.department = undefined;
      }
    }
    if (sanitizedData.department !== undefined && contact.visibilityLevel === 'departmental') {
      contact.department = sanitizedData.department;
    }

    const updatedContact = await contact.save();
    await updatedContact.populate(['department', 'createdBy']);
    
    // Auto-create ledger account if newly marked as customer or vendor
    if ((sanitizedData.isCustomer || sanitizedData.isVendor) && !updatedContact.ledgerAccountId) {
      try {
        const accountId = await createCustomerLedgerAccount(
          updatedContact._id.toString(), 
          updatedContact.name, 
          userId,
          Boolean(sanitizedData.isVendor)
        );
        updatedContact.ledgerAccountId = accountId;
        await updatedContact.save();
        
        const accountType = sanitizedData.isVendor ? 'Vendor' : 'Customer';
        logger.info(`${accountType} ledger account auto-created on update`, { contactId: updatedContact._id, accountId });
        
        // Create notification
        const notification = await Notification.create({
          userId,
          type: 'success',
          title: `${accountType} Account Created`,
          message: `Contact "${updatedContact.name}" has been marked as ${accountType.toLowerCase()} with ledger account.`,
          priority: 'medium',
          actionUrl: `/dashboard/contacts/${updatedContact._id}`,
          metadata: { contactId: updatedContact._id, accountId, accountType }
        });
        
        // Emit real-time notification
        emitToUser(userId, 'notification:new', notification);
      } catch (ledgerError) {
        logger.warn('Failed to create ledger account on update', { 
          error: ledgerError instanceof Error ? ledgerError.message : 'Unknown error',
          contactId: updatedContact._id,
          isCustomer: sanitizedData.isCustomer,
          isVendor: sanitizedData.isVendor
        });
      }
    }
    
    const duration = Date.now() - startTime;
    logger.info('Contact updated successfully', { userId, contactId: updatedContact._id, duration });
    
    // Send update notification
    try {
      const notification = await Notification.create({
        userId,
        type: 'info',
        title: 'Contact Updated',
        message: `Contact "${updatedContact.name}" has been updated successfully.`,
        priority: 'low',
        actionUrl: `/dashboard/contacts/${updatedContact._id}`,
        metadata: { contactId: updatedContact._id }
      });
      
      emitToUser(userId, 'notification:new', notification);
    } catch (notifError) {
      logger.warn('Failed to send update notification', { error: notifError });
    }
    
    await emitContactEvent(updatedContact, 'contact:updated', {
      _id: updatedContact._id,
      name: updatedContact.name,
      email: updatedContact.email,
      isCustomer: updatedContact.isCustomer
    });
    
    return res.status(200).json({ success: true, data: updatedContact });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Error updating contact', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: userId || 'unknown',
      contactId: req.params.id,
      duration
    });
    
    if (error instanceof Error && error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
    }
    
    return res.status(500).json({ success: false, message: 'Error updating contact' });
  }
};

// Delete a contact
export const deleteContact = async (req: Request, res: Response) => {
  const startTime = Date.now();
  let userId: string;
  
  try {
    const validationError = handleValidationErrors(req, res);
    if (validationError) return validationError;
    
    userId = getUserId(req);
    const { id } = req.params;
    
    const contact = await Contact.findById(id).lean();

    if (!contact) {
      return res.status(404).json({ success: false, message: 'Contact not found' });
    }
    
    if (contact.createdBy.toString() !== userId) {
      logger.warn('Unauthorized contact deletion attempt', { userId, contactId: id });
      return res.status(403).json({ success: false, message: 'Only the creator can delete this contact' });
    }
    
    await Contact.findByIdAndDelete(id);
    
    const duration = Date.now() - startTime;
    logger.info('Contact deleted successfully', { userId, contactId: id, duration });

    await emitContactEvent(contact, 'contact:deleted', id);

    return res.status(200).json({ success: true, message: 'Contact deleted successfully' });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Error deleting contact', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: userId || 'unknown',
      contactId: req.params.id,
      duration
    });
    return res.status(500).json({ success: false, message: 'Error deleting contact' });
  }
};

// Search contacts
export const searchContacts = async (req: Request, res: Response) => {
  const startTime = Date.now();
  let userId: string;
  
  try {
    userId = getUserId(req);
    const { query, limit = '20' } = req.query;
    
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ success: false, message: 'Valid search query is required' });
    }

    const sanitizedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim();
    
    if (sanitizedQuery.length === 0) {
      return res.status(400).json({ success: false, message: 'Search query cannot be empty' });
    }

    if (sanitizedQuery.length > 100) {
      return res.status(400).json({ success: false, message: 'Search query too long' });
    }
    
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 20));
    
    const visibilityFilter = await contactVisibilityFilter(req.user);

    // $and keeps the visibility $or and the search $or from overwriting each other.
    const searchRegex = new RegExp(sanitizedQuery, 'i');
    const contacts = await Contact.find({
      $and: [
        visibilityFilter,
        {
          $or: [
            { name: searchRegex },
            { email: searchRegex },
            { phone: searchRegex },
            { company: searchRegex },
            { role: searchRegex },
          ]
        }
      ]
    })
    .populate('department', 'name')
    .populate('createdBy', 'name email')
    .sort({ name: 1 })
    .limit(limitNum)
    .lean();
    
    const duration = Date.now() - startTime;
    logger.info('Contact search completed', { 
      userId, 
      query: sanitizedQuery, 
      results: contacts.length,
      duration
    });

    return res.status(200).json({ success: true, data: contacts });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Error searching contacts', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
      userId: userId || 'unknown',
      query: req.query.query,
      duration
    });
    return res.status(500).json({ success: false, message: 'Error searching contacts' });
  }
};

// Advanced filter contacts
export const filterContacts = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { 
      visibilityLevel,
      contactType, 
      company, 
      department, 
      role, 
      priority, 
      status, 
      tags, 
      industry,
      page = 1,
      limit = 50,
      sortBy = 'name',
      sortOrder = 'asc'
    } = req.query;
    
    // Build visibility filter
    const filter: any = await contactVisibilityFilter(req.user);
    
    if (visibilityLevel) filter.visibilityLevel = visibilityLevel;
    if (contactType) filter.contactType = contactType;
    if (company) filter.company = { $regex: company, $options: 'i' };
    if (department) filter.department = department;
    if (role) filter.role = { $regex: role, $options: 'i' };
    if (priority) filter.priority = priority;
    if (status) filter.status = status;
    if (industry) filter.industry = { $regex: industry, $options: 'i' };
    if (tags) {
      const tagArray = Array.isArray(tags) ? tags : [tags];
      filter.tags = { $in: tagArray };
    }

    // Build sort object
    const sort: any = {};
    sort[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

    const pageNum = parseInt(page as string) || 1;
    const limitNum = parseInt(limit as string) || 50;
    const skip = (pageNum - 1) * limitNum;

    const [contacts, total] = await Promise.all([
      Contact.find(filter)
        .populate('department', 'name')
        .populate('createdBy', 'name email')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .exec(),
      Contact.countDocuments(filter)
    ]);

    return res.status(200).json({
      contacts,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error) {
    logger.error('Error filtering contacts', { message: error instanceof Error ? error.message : 'Unknown error' });
    return res.status(500).json({ message: 'Error filtering contacts' });
  }
};

// Get customers only
export const getCustomers = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const { page = '1', limit = '100' } = req.query;
    
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit as string) || 100));
    const skip = (pageNum - 1) * limitNum;
    
    const filter: any = { isCustomer: true, status: 'active', ...(await contactVisibilityFilter(req.user)) };
    
    const [customers, total] = await Promise.all([
      Contact.find(filter)
        .select('name email phone company isCustomer')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Contact.countDocuments(filter)
    ]);
    
    logger.info('Customers fetched', { userId, count: customers.length, total });
    
    return res.status(200).json({ 
      success: true, 
      data: customers,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) }
    });
  } catch (error) {
    logger.error('Error fetching customers', { error: error instanceof Error ? error.message : 'Unknown' });
    return res.status(500).json({ success: false, message: 'Error fetching customers' });
  }
};

// Get contact statistics and filter options
export const getContactStats = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    
    const Department = require('../modules/hr/departments/Department').default;

    // Build visibility filter
    const visibilityMatch = await contactVisibilityFilter(req.user);
    
    const [stats, filterOptions, departments] = await Promise.all([
      // Get statistics
      Contact.aggregate([
        { $match: visibilityMatch },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            byType: {
              $push: {
                type: '$contactType',
                priority: '$priority',
                status: '$status',
                visibilityLevel: '$visibilityLevel'
              }
            }
          }
        }
      ]),
      
      // Get unique filter options
      Contact.aggregate([
        { $match: visibilityMatch },
        {
          $group: {
            _id: null,
            companies: { $addToSet: '$company' },
            roles: { $addToSet: '$role' },
            industries: { $addToSet: '$industry' },
            tags: { $addToSet: '$tags' }
          }
        }
      ]),
      
      // Get all departments
      Department.find({}, 'name')
    ]);

    const result = {
      stats: stats[0] || { total: 0, byType: [] },
      filterOptions: {
        companies: filterOptions[0]?.companies?.filter(Boolean) || [],
        departments: departments.map(d => ({ _id: d._id, name: d.name })),
        roles: filterOptions[0]?.roles?.filter(Boolean) || [],
        industries: filterOptions[0]?.industries?.filter(Boolean) || [],
        tags: filterOptions[0]?.tags?.flat().filter(Boolean) || [],
        visibilityLevels: ['universal', 'departmental', 'personal'],
        contactTypes: ['company', 'personal', 'vendor', 'client', 'partner'],
        priorities: ['low', 'medium', 'high', 'critical'],
        statuses: ['active', 'inactive', 'archived']
      }
    };

    return res.status(200).json(result);
  } catch (error) {
    logger.error('Error getting contact stats', { message: error instanceof Error ? error.message : 'Unknown error' });
    return res.status(500).json({ message: 'Error getting contact statistics' });
  }
};