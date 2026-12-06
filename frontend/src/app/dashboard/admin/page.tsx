"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { UserManagement } from "@/components/admin/UserManagement";
import { SystemSettings } from "@/components/admin/SystemSettings";
import { ActivityLogs } from "@/components/admin/ActivityLogs";
import { AdminStats } from "@/components/admin/AdminStats";
import { AdminOverview } from "@/components/admin/AdminOverview";
import RoleGuard from "@/components/RoleGuard";
import { UserRole } from "@/contexts/AuthContext";
import { UsersIcon, SettingsIcon, ActivityIcon, LayoutDashboardIcon, FileSpreadsheetIcon } from "lucide-react";
import { ExcelImport } from "@/components/admin/ExcelImport";

export default function AdminPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  return (
    <RoleGuard minimumRole={UserRole.ADMIN} permission="admin.view">
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Admin Control Panel</h1>
            <p className="text-muted-foreground mt-1">
              Manage users, roles, and system settings
            </p>
          </div>
          <Badge variant="outline">Administrator</Badge>
        </div>

        <AdminStats isLoading={isLoading} />

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview" className="flex items-center space-x-2">
              <LayoutDashboardIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Overview</span>
            </TabsTrigger>
            {/* <TabsTrigger value="users" className="flex items-center space-x-2">
              <UsersIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Users & Roles</span>
            </TabsTrigger> */}
            <TabsTrigger value="settings" className="flex items-center space-x-2">
              <SettingsIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Settings</span>
            </TabsTrigger>
            <TabsTrigger value="logs" className="flex items-center space-x-2">
              <ActivityIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Activity</span>
            </TabsTrigger>
            <TabsTrigger value="import" className="flex items-center space-x-2">
              <FileSpreadsheetIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Import</span>
            </TabsTrigger>
          </TabsList>
          
          <TabsContent value="overview" className="space-y-6">
            <AdminOverview isLoading={isLoading} />
          </TabsContent>
          
          <TabsContent value="users" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <UsersIcon className="h-5 w-5" />
                  <span>User & Role Management</span>
                </CardTitle>
                <CardDescription>
                  Manage users, create roles, assign permissions, and control access
                </CardDescription>
              </CardHeader>
              <CardContent>
                <UserManagement isLoading={isLoading} />
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="settings" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <SettingsIcon className="h-5 w-5" />
                  <span>System Configuration</span>
                </CardTitle>
                <CardDescription>
                  Configure application settings, security policies, and preferences
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SystemSettings isLoading={isLoading} />
              </CardContent>
            </Card>
          </TabsContent>
          
          <TabsContent value="logs" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <ActivityIcon className="h-5 w-5" />
                  <span>Activity Monitoring</span>
                </CardTitle>
                <CardDescription>
                  Real-time tracking of user actions, system events, and activities
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ActivityLogs isLoading={isLoading} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="import" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <FileSpreadsheetIcon className="h-5 w-5" />
                  <span>Excel Data Import</span>
                </CardTitle>
                <CardDescription>
                  Import tasks, roadmap and announcements from the ERP workbook
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ExcelImport />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </RoleGuard>
  );
}
