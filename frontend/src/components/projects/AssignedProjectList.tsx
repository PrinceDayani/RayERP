"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye, Calendar, Users } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';
import { PermissionGate } from '@/components/PermissionGate';
import { projectsAPI } from '@/lib/api/projectsAPI';
import { toast } from '@/components/ui/use-toast';

interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  dueDate: string;
  assignedMembers: number;
}

export function AssignedProjectList() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    // Projects the user owns, manages or is on the team of (refs may be populated)
    const refId = (ref: any) => (ref && typeof ref === 'object' ? ref._id : ref)?.toString();
    const fetchProjects = async () => {
      try {
        const list = await projectsAPI.getAll();
        const all: any[] = Array.isArray(list) ? list : [];
        setProjects(
          all
            .filter((p) =>
              refId(p.owner) === user._id ||
              (p.managers || []).some((m: any) => refId(m) === user._id) ||
              (p.team || []).some((m: any) => refId(m) === user._id)
            )
            .map((p) => ({
              id: p._id,
              name: p.name,
              description: p.description || '',
              status: p.status,
              dueDate: p.endDate,
              assignedMembers: (p.team || []).length
            }))
        );
      } catch (error: any) {
        toast({
          title: 'Could not load your projects',
          description: error?.response?.data?.message || 'Please try again.',
          variant: 'destructive'
        });
      } finally {
        setLoading(false);
      }
    };

    fetchProjects();
  }, [user?._id]);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[...Array(3)].map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardHeader>
              <div className="h-4 bg-gray-200 rounded w-3/4"></div>
              <div className="h-3 bg-gray-200 rounded w-1/2"></div>
            </CardHeader>
            <CardContent>
              <div className="h-20 bg-gray-200 rounded"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-8">
          <p className="text-muted-foreground">No projects assigned to you</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Card key={project.id} className="hover:shadow-md transition-shadow">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">{project.name}</CardTitle>
              <Badge variant={project.status === 'active' ? 'default' : 'secondary'}>
                {project.status}
              </Badge>
            </div>
            <CardDescription>{project.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center text-sm text-muted-foreground">
                <Calendar className="h-4 w-4 mr-2" />
                Due: {project.dueDate ? new Date(project.dueDate).toLocaleDateString() : 'Not set'}
              </div>
              <div className="flex items-center text-sm text-muted-foreground">
                <Users className="h-4 w-4 mr-2" />
                {project.assignedMembers} members
              </div>
              <PermissionGate permission="projects.view">
                <Button className="w-full" size="sm" asChild>
                  <Link href={`/dashboard/projects/${project.id}`}>
                    <Eye className="h-4 w-4 mr-2" />
                    View Project
                  </Link>
                </Button>
              </PermissionGate>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
