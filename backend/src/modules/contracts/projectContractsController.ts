import BOQ from '../../models/BOQ';
import Project from '../../models/Project';
import WorkOrder from '../../models/WorkOrder';
import { assertProjectAccess, handler, notFound, objectId, optionalObjectId } from './contractsHelpers';
import { projectProgress } from './progressService';

/** Quantity-based progress and earned value of a project (see progressService). */
export const getProjectProgress = handler('load project progress', async (req, res) => {
  const project = objectId(req.params.projectId, 'project');
  await assertProjectAccess(req.user, project);
  const data = await projectProgress(project, optionalObjectId(req.query.boq, 'boq'));
  res.json({ success: true, data });
});

/**
 * Pickers for the contracts pages: the project's measurable BOQs with their items, its work
 * orders with their items, and the people on the project (for "measured by").
 */
export const getProjectLookups = handler('load contract lookups', async (req, res) => {
  const project = objectId(req.params.projectId, 'project');
  await assertProjectAccess(req.user, project);
  const [found, boqs, workOrders]: [any, any[], any[]] = await Promise.all([
    Project.findById(project).select('name currency owner managers team')
      .populate([{ path: 'owner', select: 'name email' }, { path: 'managers', select: 'name email' }, { path: 'team', select: 'name email' }])
      .lean(),
    BOQ.find({ project, status: { $in: ['approved', 'active', 'revised'] } })
      .select('version status currency items._id items.itemCode items.description items.unit items.unitRate items.plannedQuantity items.actualQuantity items.category')
      .sort({ version: -1 }).limit(10).lean(),
    WorkOrder.find({ project, status: { $nin: ['draft', 'pending-approval'] } })
      .select('woNumber title status subcontractor subcontractorName retentionPercentage totalAmount totalPaid items currency boq')
      .sort({ createdAt: -1 }).limit(200).lean()
  ]);
  if (!found) throw notFound('Project');
  const people = new Map<string, { _id: string; name: string; email?: string }>();
  [found.owner, ...(found.managers || []), ...(found.team || [])].forEach((user: any) => {
    if (user?._id) people.set(String(user._id), { _id: String(user._id), name: user.name, email: user.email });
  });
  res.json({
    success: true,
    data: {
      project: { _id: found._id, name: found.name, currency: found.currency },
      boqs,
      workOrders,
      people: Array.from(people.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    }
  });
});
