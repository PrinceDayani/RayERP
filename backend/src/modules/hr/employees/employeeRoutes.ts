import { Router } from 'express';
import {
  getAllEmployees,
  getEmployeeById,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getEmployeeTasks,
  getEmployeeTaskStats,
  getEmployeeFilterOptions,
  downloadEmployeeDocument
} from './employeeController';
import { protect } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';
import { validateObjectId } from '../../../middleware/validation.middleware';

const router = Router();

router.use(protect);

router.get('/', requirePermission('employees.view'), getAllEmployees);
// Distinct work locations / project postings / employment categories for filters
router.get('/filter-options', requirePermission('employees.view'), getEmployeeFilterOptions);
router.get('/:id', requirePermission('employees.view'), getEmployeeById);
router.post('/', requirePermission('employees.create'), createEmployee);
router.put('/:id', requirePermission('employees.edit'), updateEmployee);
router.delete('/:id', requirePermission('employees.delete'), deleteEmployee);
router.get('/:id/tasks', requirePermission('employees.view'), getEmployeeTasks);
router.get('/:id/tasks/stats', requirePermission('employees.view'), getEmployeeTaskStats);
// Download an employee document: the employee, their reporting line, employees.view or admins
router.get('/:id/documents/:documentId/download', validateObjectId('id'), validateObjectId('documentId'), downloadEmployeeDocument);

export default router;
