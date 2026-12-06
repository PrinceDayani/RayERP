import { Request, Response } from 'express';
import BudgetReport from '../models/BudgetReport';
import Budget from '../models/Budget';
import BudgetVariance from '../models/BudgetVariance';
import { generateCSV, generateExcelData, generateJSON, generatePDFData, generateVarianceReportData, generateComparisonReportData } from '../utils/reportGenerator';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { UPLOADS_DIR } from '../middleware/upload.middleware';
import { isAdmin } from '../utils/effectivePermissions';

// Report files live in the private uploads volume. BudgetReport.fileUrl stores only the file name
// (older records hold "/uploads/reports/<name>"); files are served by GET /api/budget-reports/:id/download.
const REPORTS_DIR = path.join(UPLOADS_DIR, 'reports');

/** Absolute path of a stored report locator, or null when it is not a plain file name inside REPORTS_DIR. */
const resolveReportFile = (locator: unknown): string | null => {
  if (typeof locator !== 'string' || !locator) return null;
  const name = path.basename(locator);
  if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) return null;
  const filePath = path.join(REPORTS_DIR, name);
  return filePath.startsWith(REPORTS_DIR + path.sep) ? filePath : null;
};

// Reports belong to whoever generated them; administrators may open any.
const canAccessReport = async (user: any, report: any) =>
  String(report.generatedBy?._id ?? report.generatedBy) === String(user._id) || isAdmin(user);

// Generate report
export const generateReport = async (req: Request, res: Response) => {
  try {
    const { reportName, reportType, budgetIds, filters, format } = req.body;
    const userId = req.user._id;

    // Create report record
    const report = await BudgetReport.create({
      reportName,
      reportType,
      budgets: budgetIds || [],
      filters: filters || {},
      format,
      generatedBy: userId,
      status: 'generating',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
    });

    // Fetch budgets based on filters
    const query: any = {};
    if (budgetIds && budgetIds.length > 0) {
      query._id = { $in: budgetIds };
    }
    if (filters?.fiscalYear) query.fiscalYear = filters.fiscalYear;
    if (filters?.departmentId) query.departmentId = filters.departmentId;
    if (filters?.projectId) query.projectId = filters.projectId;
    if (filters?.status) query.status = { $in: filters.status };
    if (filters?.dateRange) {
      query.createdAt = {
        $gte: new Date(filters.dateRange.startDate),
        $lte: new Date(filters.dateRange.endDate)
      };
    }

    const budgets = await Budget.find(query)
      .populate('departmentId', 'name')
      .populate('projectId', 'name')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    if (budgets.length === 0) {
      report.status = 'failed';
      report.errorMessage = 'No budgets found matching criteria';
      await report.save();
      return res.status(404).json({ success: false, message: 'No budgets found matching criteria' });
    }

    // Generate report based on format
    let fileContent: any;
    let fileName: string;
    let mimeType: string;

    const reportData = { budgets, reportType, filters };

    switch (format) {
      case 'csv':
        fileContent = generateCSV(reportData);
        fileName = `${crypto.randomUUID()}.csv`;
        mimeType = 'text/csv';
        break;

      case 'excel':
        fileContent = JSON.stringify(generateExcelData(reportData));
        fileName = `${crypto.randomUUID()}.json`;
        mimeType = 'application/json';
        break;

      case 'json':
        fileContent = JSON.stringify(generateJSON(reportData), null, 2);
        fileName = `${crypto.randomUUID()}.json`;
        mimeType = 'application/json';
        break;

      case 'pdf':
        fileContent = JSON.stringify(generatePDFData(reportData));
        fileName = `${crypto.randomUUID()}.json`;
        mimeType = 'application/json';
        break;

      default:
        fileContent = JSON.stringify(generateJSON(reportData), null, 2);
        fileName = `${crypto.randomUUID()}.json`;
        mimeType = 'application/json';
    }

    // Save file under a random server-side name in the private uploads volume
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORTS_DIR, fileName), fileContent);

    // Update report record with the locator (file name), not a public URL
    report.fileUrl = fileName;
    report.fileSize = Buffer.byteLength(fileContent);
    report.status = 'completed';
    await report.save();

    const populatedReport = await BudgetReport.findById(report._id)
      .populate('budgets', 'budgetName fiscalYear')
      .populate('generatedBy', 'name email');

    res.status(201).json({
      success: true,
      message: 'Report generated successfully',
      data: populatedReport
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error generating report' });
  }
};

// Get all reports
export const getAllReports = async (req: Request, res: Response) => {
  try {
    const { status, reportType } = req.query;
    const userId = req.user._id;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 50, 1), 100);

    const filter: any = { generatedBy: userId };
    if (status) filter.status = String(status);
    if (reportType) filter.reportType = String(reportType);

    const reports = await BudgetReport.find(filter)
      .populate('budgets', 'budgetName fiscalYear')
      .populate('generatedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit);

    res.json({ success: true, data: reports, count: reports.length });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error fetching reports' });
  }
};

// Get report by ID
export const getReportById = async (req: Request, res: Response) => {
  try {
    const { reportId } = req.params;

    const report = await BudgetReport.findById(reportId)
      .populate('budgets', 'budgetName fiscalYear totalAmount')
      .populate('generatedBy', 'name email');

    if (!report || !(await canAccessReport(req.user, report))) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    res.json({ success: true, data: report });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error fetching report' });
  }
};

// Download report
export const downloadReport = async (req: Request, res: Response) => {
  try {
    const { reportId } = req.params;

    const report = await BudgetReport.findById(reportId);
    if (!report || !(await canAccessReport(req.user, report))) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    if (report.status !== 'completed') {
      return res.status(400).json({ success: false, message: 'Report is not ready for download' });
    }

    if (!report.fileUrl) {
      return res.status(404).json({ success: false, message: 'Report file not found' });
    }

    const filePath = resolveReportFile(report.fileUrl);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Report file not found on server' });
    }

    const downloadName = `${String(report.reportName || 'budget-report').replace(/[^\w.-]+/g, '_')}${path.extname(filePath)}`;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, downloadName);
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error downloading report' });
  }
};

// Delete report
export const deleteReport = async (req: Request, res: Response) => {
  try {
    const { reportId } = req.params;
    const userId = req.user._id;

    const report = await BudgetReport.findById(reportId);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    if (report.generatedBy.toString() !== userId?.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this report' });
    }

    // Delete file
    const filePath = resolveReportFile(report.fileUrl);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await BudgetReport.findByIdAndDelete(reportId);

    res.json({ success: true, message: 'Report deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error deleting report' });
  }
};

// Generate variance report
export const generateVarianceReport = async (req: Request, res: Response) => {
  try {
    const { budgetIds, fiscalYear } = req.body;

    const budgets = await Budget.find({
      _id: { $in: budgetIds },
      fiscalYear
    }).populate('departmentId', 'name');

    const variances = await BudgetVariance.find({
      budget: { $in: budgetIds }
    }).sort({ createdAt: -1 });

    const reportData = generateVarianceReportData(budgets, variances);

    res.json({
      success: true,
      message: 'Variance report generated',
      data: reportData
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error generating variance report' });
  }
};

// Generate comparison report
export const generateComparisonReport = async (req: Request, res: Response) => {
  try {
    const { fiscalYears, departmentId } = req.body;

    const query: any = { fiscalYear: { $in: fiscalYears } };
    if (departmentId) query.departmentId = departmentId;

    const budgets = await Budget.find(query)
      .populate('departmentId', 'name')
      .populate('projectId', 'name');

    const reportData = generateComparisonReportData(budgets);

    res.json({
      success: true,
      message: 'Comparison report generated',
      data: reportData
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error generating comparison report' });
  }
};

// Get report statistics
export const getReportStatistics = async (req: Request, res: Response) => {
  try {
    const userId = req.user._id;

    const stats = await BudgetReport.aggregate([
      { $match: { generatedBy: userId } },
      {
        $group: {
          _id: '$reportType',
          count: { $sum: 1 },
          totalSize: { $sum: '$fileSize' }
        }
      }
    ]);

    const totalReports = await BudgetReport.countDocuments({ generatedBy: userId });
    const completedReports = await BudgetReport.countDocuments({ generatedBy: userId, status: 'completed' });

    res.json({
      success: true,
      data: {
        totalReports,
        completedReports,
        byType: stats
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Error fetching statistics' });
  }
};
