//path: frontend/src/components/projects/ProjectTemplateDialog.tsx

'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { projectTemplateAPI } from '@/lib/api/projectTemplateAPI';
import { projectsAPI, type MinimalUser } from '@/lib/api/projectsAPI';
import { toast } from '@/hooks/use-toast';

// Without a chosen manager the API makes the creator the project's manager.
const CREATOR = 'creator';

interface ProjectTemplateDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ProjectTemplateDialog({ open, onClose, onSuccess }: ProjectTemplateDialogProps) {
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [users, setUsers] = useState<MinimalUser[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    startDate: '',
    managerId: CREATOR
  });

  useEffect(() => {
    if (!open) return;
    loadTemplates();
    projectsAPI.getUsersMinimal()
      .then(list => setUsers(Array.isArray(list) ? list : []))
      .catch(() => toast({ title: 'Error loading users', variant: 'destructive' }));
  }, [open]);

  const loadTemplates = async () => {
    try {
      const data = await projectTemplateAPI.getTemplates();
      setTemplates(data);
    } catch (error) {
      toast({ title: 'Error loading templates', variant: 'destructive' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Project.managers are User ids.
      await projectTemplateAPI.createProjectFromTemplate(selectedTemplate, {
        name: formData.name,
        startDate: formData.startDate,
        ...(formData.managerId !== CREATOR ? { managers: [formData.managerId] } : {})
      });
      toast({ title: 'Project created from template' });
      onSuccess();
      onClose();
    } catch (error) {
      toast({ title: 'Error creating project', variant: 'destructive' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create Project from Template</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>Template</Label>
            <Select value={selectedTemplate} onValueChange={setSelectedTemplate}>
              <SelectTrigger>
                <SelectValue placeholder="Select template" />
              </SelectTrigger>
              <SelectContent>
                {templates.map(t => (
                  <SelectItem key={t._id} value={t._id}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Project Name</Label>
            <Input value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required />
          </div>
          <div>
            <Label>Start Date</Label>
            <Input type="date" value={formData.startDate} onChange={e => setFormData({...formData, startDate: e.target.value})} required />
          </div>
          <div>
            <Label>Manager</Label>
            <Select value={formData.managerId} onValueChange={managerId => setFormData({ ...formData, managerId })}>
              <SelectTrigger>
                <SelectValue placeholder="Select manager" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={CREATOR}>Me (creator)</SelectItem>
                {users.map(u => (
                  <SelectItem key={u._id} value={u._id}>{u.name}{u.email ? ` (${u.email})` : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!selectedTemplate}>Create</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
