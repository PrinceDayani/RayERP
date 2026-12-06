//path: backend/src/controllers/taskSearchController.ts

import { Request, Response } from 'express';
import Task from '../models/Task';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import User from '../models/User';
import Project from '../models/Project';
import { escapeRegex } from '../utils/helpers';
import { taskScopeFilter } from '../middleware/taskPermission.middleware';
import { getAccessibleProjectIdsForUser } from '../middleware/projectAccess.middleware';

// Query values arrive as strings or arrays of strings; anything else (such as an object
// carrying Mongo operators) is dropped.
const stringValues = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && v.length > 0);

const SavedSearch = mongoose.model('SavedSearch', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  filters: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now }
}));

export const advancedSearch = async (req: Request, res: Response) => {
  try {
    const {
      query,
      assignee,
      project,
      status,
      priority,
      tags,
      startDate,
      endDate,
      page = 1,
      limit = 20
    } = req.query;

    // Only tasks the caller may see.
    const filter: any = { isTemplate: false, ...(await taskScopeFilter(req.user)) };

    // Full-text search
    if (typeof query === 'string' && query) {
      filter.$text = { $search: query };
    }

    // Filters
    const assignees = stringValues(assignee).filter(id => mongoose.Types.ObjectId.isValid(id));
    const projects = stringValues(project).filter(id => mongoose.Types.ObjectId.isValid(id));
    if (assignees.length) filter.assignedTo = { $in: assignees };
    if (projects.length) filter.project = { $in: projects };
    if (stringValues(status).length) filter.status = { $in: stringValues(status) };
    if (stringValues(priority).length) filter.priority = { $in: stringValues(priority) };
    if (stringValues(tags).length) filter['tags.name'] = { $in: stringValues(tags) };

    // Date range
    if (startDate || endDate) {
      filter.dueDate = {};
      if (startDate) filter.dueDate.$gte = new Date(startDate as string);
      if (endDate) filter.dueDate.$lte = new Date(endDate as string);
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .populate('project', 'name')
        .populate('assignedTo', 'name email')
        .populate('assignedBy', 'name email')
        .sort(query ? { score: { $meta: 'textScore' } } : { createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Task.countDocuments(filter)
    ]);

    res.json({
      tasks,
      pagination: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum),
        limit: limitNum
      }
    });
  } catch (error) {
    logger.error('Search error:', { message: error?.message });
    res.status(500).json({ message: 'Error searching tasks', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const saveSearch = async (req: Request, res: Response) => {
  try {
    const { name, filters } = req.body;
    const user = req.user;

    if (!user) return res.status(401).json({ message: 'Authentication required' });
    if (!name || !filters) return res.status(400).json({ message: 'Name and filters required' });

    const savedSearch = await SavedSearch.create({
      user: user._id,
      name,
      filters
    });

    res.status(201).json({ success: true, savedSearch });
  } catch (error) {
    logger.error('Save search error:', { message: error?.message });
    res.status(500).json({ message: 'Error saving search', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const getSavedSearches = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Authentication required' });

    const searches = await SavedSearch.find({ user: user._id }).sort({ createdAt: -1 });
    res.json({ searches });
  } catch (error) {
    logger.error('Get saved searches error:', { message: error?.message });
    res.status(500).json({ message: 'Error fetching saved searches', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const deleteSavedSearch = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ message: 'Authentication required' });

    const search = await SavedSearch.findOneAndDelete({
      _id: req.params.id,
      user: user._id
    });

    if (!search) return res.status(404).json({ message: 'Saved search not found' });

    res.json({ success: true, message: 'Search deleted' });
  } catch (error) {
    logger.error('Delete search error:', { message: error?.message });
    res.status(500).json({ message: 'Error deleting search', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const getSearchSuggestions = async (req: Request, res: Response) => {
  try {
    const { field, query } = req.query;

    if (!field || typeof query !== 'string' || !query) {
      return res.status(400).json({ message: 'Field and query required' });
    }

    const pattern = new RegExp(escapeRegex(query.slice(0, 100)), 'i');
    let suggestions: any[] = [];

    switch (field) {
      case 'tags':
        suggestions = await Task.distinct('tags.name', {
          ...(await taskScopeFilter(req.user)),
          'tags.name': pattern
        });
        break;
      case 'assignee': {
        // Task.assignedTo is a User id, so suggest Users.
        const users = await User.find({ name: pattern }).limit(10).select('name').lean();
        suggestions = users.map(u => ({ id: u._id, name: u.name }));
        break;
      }
      case 'project': {
        const access = await getAccessibleProjectIdsForUser(req.user as any);
        const projects = await Project.find({
          name: pattern,
          ...(access.all ? {} : { _id: { $in: access.ids } })
        }).limit(10).select('name').lean();
        suggestions = projects.map(p => ({ id: p._id, name: p.name }));
        break;
      }
    }

    res.json({ suggestions });
  } catch (error) {
    logger.error('Suggestions error:', { message: error?.message });
    res.status(500).json({ message: 'Error fetching suggestions', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};
