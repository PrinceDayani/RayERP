'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { usePermissions } from '@/hooks/usePermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { Calendar, Plus, Edit, Trash2, Play, Pause, Database } from 'lucide-react';
import backupAPI, { BackupFrequency, BackupSchedule, BackupScheduleInput, backupErrorMessage } from '@/lib/api/backupAPI';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const emptyForm = (): BackupScheduleInput => ({
  name: '',
  description: '',
  frequency: 'daily',
  time: '02:00',
  dayOfWeek: 0,
  dayOfMonth: 1,
  backupType: 'database'
});

const describeWhen = (s: BackupSchedule) => {
  if (s.frequency === 'weekly') return `Weekly on ${DAYS_OF_WEEK[s.dayOfWeek ?? 0]} at ${s.time}`;
  if (s.frequency === 'monthly') return `Monthly on day ${s.dayOfMonth ?? 1} at ${s.time}`;
  return `Daily at ${s.time}`;
};

interface Props {
  // Days the server keeps backup files (a server setting, not per schedule).
  retentionDays?: number;
}

export default function BackupScheduleManager({ retentionDays }: Props) {
  const { hasPermission } = usePermissions();
  const canManage = hasPermission(PERMISSIONS.MANAGE_BACKUPS);
  const [schedules, setSchedules] = useState<BackupSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<BackupSchedule | null>(null);
  const [formData, setFormData] = useState<BackupScheduleInput>(emptyForm());
  const { toast } = useToast();

  const fetchSchedules = async () => {
    try {
      setSchedules(await backupAPI.getSchedules());
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to load backup schedules'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSchedules();
  }, []);

  const closeForm = () => {
    setShowForm(false);
    setEditingSchedule(null);
    setFormData(emptyForm());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Only the day field that applies to the chosen frequency is sent; the server computes the next run.
    const payload: BackupScheduleInput = {
      name: formData.name.trim(),
      description: formData.description?.trim() || '',
      frequency: formData.frequency,
      time: formData.time,
      backupType: formData.backupType,
      ...(formData.frequency === 'weekly' ? { dayOfWeek: formData.dayOfWeek } : {}),
      ...(formData.frequency === 'monthly' ? { dayOfMonth: formData.dayOfMonth } : {})
    };
    setSaving(true);
    try {
      if (editingSchedule) await backupAPI.updateSchedule(editingSchedule._id, payload);
      else await backupAPI.createSchedule(payload);
      toast({ title: 'Success', description: `Schedule ${editingSchedule ? 'updated' : 'created'}` });
      closeForm();
      fetchSchedules();
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to save schedule'), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (schedule: BackupSchedule) => {
    setEditingSchedule(schedule);
    setFormData({
      name: schedule.name,
      description: schedule.description || '',
      frequency: schedule.frequency,
      time: schedule.time,
      dayOfWeek: schedule.dayOfWeek ?? 0,
      dayOfMonth: schedule.dayOfMonth ?? 1,
      backupType: schedule.backupType === 'full' ? 'full' : 'database'
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this backup schedule?')) return;
    try {
      await backupAPI.deleteSchedule(id);
      toast({ title: 'Success', description: 'Schedule deleted' });
      fetchSchedules();
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to delete schedule'), variant: 'destructive' });
    }
  };

  const toggleSchedule = async (schedule: BackupSchedule) => {
    try {
      await backupAPI.updateSchedule(schedule._id, { isActive: !schedule.isActive });
      toast({ title: 'Success', description: `Schedule ${schedule.isActive ? 'paused' : 'activated'}` });
      fetchSchedules();
    } catch (error) {
      toast({ title: 'Error', description: await backupErrorMessage(error, 'Failed to update schedule'), variant: 'destructive' });
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-16 bg-muted rounded"></div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold">Backup Schedules</h3>
          <p className="text-sm text-muted-foreground">
            Scheduled backups are stored on the server backup volume
            {typeof retentionDays === 'number' ? ` and kept for ${retentionDays} days (server setting)` : ''}.
            {' '}With no active schedule the server backs up daily at 01:30. Turning off automatic backups in
            System Settings stops all scheduled runs.
          </p>
        </div>
        {canManage && !showForm && (
          <Button onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New Schedule
          </Button>
        )}
      </div>

      {showForm && canManage && (
        <Card>
          <CardHeader>
            <CardTitle>{editingSchedule ? 'Edit' : 'Create'} Backup Schedule</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="schedule-name">Schedule Name</Label>
                  <Input
                    id="schedule-name"
                    value={formData.name}
                    maxLength={100}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label>Backup Type</Label>
                  <Select value={formData.backupType} onValueChange={(value) => setFormData({ ...formData, backupType: value as 'database' | 'full' })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="database">Database</SelectItem>
                      <SelectItem value="full">Full</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="schedule-description">Description</Label>
                <Textarea
                  id="schedule-description"
                  value={formData.description}
                  maxLength={500}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label>Frequency</Label>
                  <Select value={formData.frequency} onValueChange={(value) => setFormData({ ...formData, frequency: value as BackupFrequency })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {formData.frequency === 'weekly' && (
                  <div>
                    <Label>Day of week</Label>
                    <Select value={String(formData.dayOfWeek ?? 0)} onValueChange={(value) => setFormData({ ...formData, dayOfWeek: Number(value) })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DAYS_OF_WEEK.map((day, index) => (
                          <SelectItem key={day} value={String(index)}>{day}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {formData.frequency === 'monthly' && (
                  <div>
                    <Label htmlFor="schedule-day">Day of month</Label>
                    <Input
                      id="schedule-day"
                      type="number"
                      min={1}
                      max={31}
                      value={formData.dayOfMonth ?? 1}
                      onChange={(e) => setFormData({ ...formData, dayOfMonth: Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1)) })}
                      required
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="schedule-time">Time (24-hour, organisation time zone)</Label>
                  <Input
                    id="schedule-time"
                    type="time"
                    value={formData.time}
                    onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={saving}>
                  {editingSchedule ? 'Update' : 'Create'} Schedule
                </Button>
                <Button type="button" variant="outline" onClick={closeForm}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {schedules.map((schedule) => (
          <Card key={schedule._id}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2">
                    <Database className="h-4 w-4" />
                    <h4 className="font-semibold truncate">{schedule.name}</h4>
                    <Badge variant={schedule.isActive ? 'default' : 'secondary'}>
                      {schedule.isActive ? 'Active' : 'Paused'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-muted-foreground">
                    <div>
                      <span className="font-medium">When:</span>
                      <br />
                      {describeWhen(schedule)}
                    </div>
                    <div>
                      <span className="font-medium">Next run:</span>
                      <br />
                      {schedule.isActive ? new Date(schedule.nextRun).toLocaleString() : 'Paused'}
                    </div>
                    <div>
                      <span className="font-medium">Last run:</span>
                      <br />
                      {schedule.lastRun ? new Date(schedule.lastRun).toLocaleString() : 'Never'}
                    </div>
                  </div>
                  {schedule.description && (
                    <p className="text-sm text-muted-foreground mt-2">{schedule.description}</p>
                  )}
                </div>

                {canManage && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => toggleSchedule(schedule)} aria-label={schedule.isActive ? 'Pause schedule' : 'Activate schedule'}>
                      {schedule.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleEdit(schedule)} aria-label="Edit schedule">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDelete(schedule._id)} aria-label="Delete schedule">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}

        {schedules.length === 0 && (
          <Card>
            <CardContent className="p-8 text-center">
              <Calendar className="h-12 w-12 mx-auto mb-4 opacity-40" />
              <p className="text-muted-foreground">No backup schedules</p>
              {canManage && <p className="text-sm text-muted-foreground">Create a schedule to back up the database automatically</p>}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
