'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/hooks/use-toast';
import api from '@/lib/api/api';

// Sent when no role is picked: the API then assigns its default role.
const DEFAULT_ROLE = 'default';

export default function UserOnboarding() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: DEFAULT_ROLE
  });
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      // Active roles (with their ids) and open projects, behind the same users.create permission as /create
      const { data } = await api.get('/onboarding/data');
      setRoles((data.roles || []).filter((role: any) => role.name?.toLowerCase() !== 'root'));
      setProjects(data.projects || []);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.response?.data?.message || 'Failed to load data',
        variant: 'destructive'
      });
    }
  };

  const handleProjectToggle = (projectId: string) => {
    setSelectedProjects(prev => 
      prev.includes(projectId) 
        ? prev.filter(id => id !== projectId)
        : [...prev, projectId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // The API takes a single role id; omitting it assigns the default role
      await api.post('/onboarding/create', {
        name: formData.name,
        email: formData.email,
        password: formData.password,
        ...(formData.role !== DEFAULT_ROLE ? { role: formData.role } : {}),
        projectIds: selectedProjects
      });

      toast({
        title: 'Success',
        description: 'User onboarded successfully'
      });

      setFormData({ name: '', email: '', password: '', role: DEFAULT_ROLE });
      setSelectedProjects([]);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.response?.data?.message || 'Failed to onboard user',
        variant: 'destructive'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>User Onboarding</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Basic Information */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                  required
                />
              </div>
              <div>
                <Label htmlFor="role">Role</Label>
                <Select value={formData.role} onValueChange={(value) => setFormData(prev => ({ ...prev, role: value }))}>
                  <SelectTrigger id="role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_ROLE}>Default role</SelectItem>
                    {roles.map(role => (
                      <SelectItem key={role._id} value={role._id}>
                        {role.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Project Assignment */}
            <div>
              <Label>Project Assignments</Label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2">
                {projects.map(project => (
                  <div key={project._id} className="flex items-center space-x-2">
                    <Checkbox
                      id={project._id}
                      checked={selectedProjects.includes(project._id)}
                      onCheckedChange={() => handleProjectToggle(project._id)}
                    />
                    <Label htmlFor={project._id} className="text-sm">
                      {project.name} - {project.description}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <Button type="submit" disabled={loading} className="w-full">
              {loading ? 'Onboarding...' : 'Onboard User'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
