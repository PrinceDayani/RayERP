import express from 'express';
import JournalTemplate from '../models/JournalTemplate';
import { protect } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';

const router = express.Router();

router.use(protect);

// Fields a client may set; usage counts and authorship are server-owned.
const pickTemplateFields = (body: any) => {
  const data: Record<string, any> = {};
  for (const field of ['name', 'description', 'category', 'isActive']) {
    if (body?.[field] !== undefined) data[field] = body[field];
  }
  if (Array.isArray(body?.lines)) {
    data.lines = body.lines.map((line: any) => ({
      accountId: line.accountId,
      debitFormula: line.debitFormula,
      creditFormula: line.creditFormula,
      description: line.description,
      isVariable: line.isVariable
    }));
  }
  return data;
};

router.get('/', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const templates = await JournalTemplate.find({ isActive: true }).sort({ usageCount: -1, createdAt: -1 });
    res.json({ success: true, data: templates });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/category/:category', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const templates = await JournalTemplate.find({ category: String(req.params.category), isActive: true });
    res.json({ success: true, data: templates });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/:id', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const template = await JournalTemplate.findById(req.params.id);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });
    res.json({ success: true, data: template });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', requireFinanceAccess('journal.create'), async (req, res) => {
  try {
    const template = new JournalTemplate({ ...pickTemplateFields(req.body), createdBy: req.user._id });
    await template.save();
    res.status(201).json({ success: true, data: template });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/:id', requireFinanceAccess('journal.edit'), async (req, res) => {
  try {
    const template = await JournalTemplate.findByIdAndUpdate(req.params.id, pickTemplateFields(req.body), { new: true, runValidators: true });
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });
    res.json({ success: true, data: template });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.delete('/:id', requireFinanceAccess('journal.delete'), async (req, res) => {
  try {
    const template = await JournalTemplate.findByIdAndDelete(req.params.id);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });
    res.json({ success: true, message: 'Template deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
