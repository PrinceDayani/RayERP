"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/use-toast";
import { AlertCircleIcon, CheckCircleIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import adminAPI, { AdminNotificationSettings, AdminBackupSettings } from "@/lib/api/adminAPI";
import securityAPI, { type PolicyLimits, type SecurityPolicy } from "@/lib/api/securityAPI";

// Fields of the SecurityPolicy that authentication enforces, with what 0 means where it is allowed.
const POLICY_NUMBER_FIELDS: { key: Exclude<keyof SecurityPolicy, "requireStrongPassword">; label: string; hint: string }[] = [
  { key: "sessionTimeoutMinutes", label: "Idle session timeout (minutes)", hint: "Signs a user out after this long without activity. 0 turns it off." },
  { key: "maxLoginAttempts", label: "Failed sign-ins before lockout", hint: "0 turns lockout off." },
  { key: "lockoutDurationMinutes", label: "Lockout duration (minutes)", hint: "How long a locked account stays locked." },
  { key: "minPasswordLength", label: "Minimum password length", hint: "Applies when a password is set or changed." },
  { key: "passwordHistoryCount", label: "Previous passwords that cannot be reused", hint: "0 turns the reuse check off." },
];

interface SystemSettingsProps {
  isLoading: boolean;
}

export function SystemSettings({ isLoading }: SystemSettingsProps) {
  // The organisation-wide SecurityPolicy that sign-in and session checks enforce.
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [policyLimits, setPolicyLimits] = useState<PolicyLimits>({});
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [notificationSettings, setNotificationSettings] = useState<AdminNotificationSettings>({
    emailNotifications: true,
    systemAlerts: true,
    userActivityAlerts: true,
    maintenanceAlerts: true,
  });

  const [backupSettings, setBackupSettings] = useState<AdminBackupSettings>({
    autoBackup: true,
    backupFrequency: "daily",
    retentionPeriod: "30",
    lastBackupDate: "",
    backupLocation: "local",
  });

  // Fetch settings from API
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        // Using adminAPI instead of direct fetch
        const data = await adminAPI.getSettings();
        setNotificationSettings(data.notifications);
        setBackupSettings(data.backup);
      } catch (error: any) {
        toast({
          title: "Could not load settings",
          description: error?.response?.data?.message || "The values shown are defaults, not your saved settings.",
          variant: "destructive",
        });
      }
    };

    const fetchPolicy = async () => {
      try {
        const { policy: loaded, limits } = await securityAPI.getSecurityPolicy();
        setPolicy(loaded);
        setPolicyLimits(limits || {});
        setPolicyError(null);
      } catch (error: any) {
        setPolicy(null);
        setPolicyError(error?.response?.data?.message || "The security policy could not be loaded.");
      }
    };

    if (!isLoading) {
      fetchSettings();
      fetchPolicy();
    }
  }, [isLoading]);

  const reportSaveFailure = (section: string, error: any) => {
    toast({
      title: "Settings not saved",
      description: error?.response?.data?.message || `${section} settings could not be saved. Please try again.`,
      variant: "destructive",
    });
  };

  const handleSaveSecurityPolicy = async () => {
    if (!policy) return;
    setSavingPolicy(true);
    try {
      const { sessionTimeoutMinutes, maxLoginAttempts, lockoutDurationMinutes, requireStrongPassword, minPasswordLength, passwordHistoryCount } = policy;
      setPolicy(await securityAPI.updateSecurityPolicy({
        sessionTimeoutMinutes, maxLoginAttempts, lockoutDurationMinutes, requireStrongPassword, minPasswordLength, passwordHistoryCount,
      }));
      toast({
        title: "Security policy saved",
        description: "Sign-in and session checks use the new values.",
        duration: 3000,
      });
    } catch (error) {
      reportSaveFailure("Security", error);
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveNotificationSettings = async () => {
    try {
      setNotificationSettings(await adminAPI.updateNotificationSettings(notificationSettings));
      toast({
        title: "Settings saved",
        description: "Notification settings have been updated successfully.",
        duration: 3000,
      });
    } catch (error) {
      reportSaveFailure("Notification", error);
    }
  };

  const handleSaveBackupSettings = async () => {
    try {
      // Only automatic backups on/off and local storage are honoured; schedules live in the Backup Manager.
      const saved = await adminAPI.updateBackupSettings({ autoBackup: backupSettings.autoBackup, backupLocation: "local" });
      setBackupSettings({ ...saved, lastBackupDate: saved.lastBackupDate || backupSettings.lastBackupDate });
      toast({
        title: "Settings saved",
        description: "Backup settings have been updated successfully.",
        duration: 3000,
      });
    } catch (error) {
      reportSaveFailure("Backup", error);
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "Never";
    
    try {
      const date = new Date(dateString);
      return new Intl.DateTimeFormat("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    } catch (error) {
      return dateString;
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <Tabs defaultValue="general" className="w-full">
      <div className="relative mb-8">
        <div className="absolute inset-0 bg-gradient-to-r from-slate-200/30 to-slate-300/30 dark:from-slate-700/30 dark:to-slate-600/30 rounded-2xl blur-sm" />
        <TabsList className="relative grid w-full grid-cols-4 bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm border border-slate-200/50 dark:border-slate-700/50 shadow-lg rounded-2xl p-2">
          <TabsTrigger 
            value="general" 
            className="data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-500 data-[state=active]:to-indigo-500 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all duration-300 rounded-xl font-medium"
          >
            General
          </TabsTrigger>
          <TabsTrigger 
            value="security" 
            className="data-[state=active]:bg-gradient-to-r data-[state=active]:from-red-500 data-[state=active]:to-rose-500 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all duration-300 rounded-xl font-medium"
          >
            Security
          </TabsTrigger>
          <TabsTrigger 
            value="notifications" 
            className="data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-500 data-[state=active]:to-green-500 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all duration-300 rounded-xl font-medium"
          >
            Notifications
          </TabsTrigger>
          <TabsTrigger 
            value="backup" 
            className="data-[state=active]:bg-gradient-to-r data-[state=active]:from-purple-500 data-[state=active]:to-violet-500 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all duration-300 rounded-xl font-medium"
          >
            Backup & Restore
          </TabsTrigger>
        </TabsList>
      </div>
      
      {/* Company identity, timezone and currency are owned by the Organization module. */}
      <TabsContent value="general" className="animate-in fade-in-50 duration-500">
        <Card>
          <CardHeader>
            <CardTitle>Company details moved</CardTitle>
            <CardDescription>
              Company name, address, tax IDs, fiscal year, currency, working hours and holidays are managed in the Organization module.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/dashboard/organization/profile">Open Organization profile</Link>
            </Button>
          </CardContent>
        </Card>
      </TabsContent>
      
      {/* Enhanced Security Settings Tab Content */}
      <TabsContent value="security" className="animate-in fade-in-50 duration-500">
        <Card className="shadow-xl border-0 bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-red-500/5 to-rose-500/5" />
          <CardHeader className="relative bg-gradient-to-r from-red-50/50 to-rose-50/50 dark:from-red-950/20 dark:to-rose-950/20 border-b border-slate-200/50 dark:border-slate-700/50">
            <CardTitle className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Security Policy</CardTitle>
            <CardDescription className="text-base text-slate-600 dark:text-slate-400">
              The organisation-wide policy that sign-in, password changes and session checks enforce.
              Two-factor authentication is set up by each user in their own security settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="relative space-y-6 p-8">
            {!policy ? (
              <p className="text-sm text-muted-foreground">{policyError || "Loading security policy..."}</p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="requireStrongPassword">Require strong passwords</Label>
                    <p className="text-sm text-muted-foreground">
                      Passwords must mix upper and lower case letters, numbers and symbols
                    </p>
                  </div>
                  <Switch
                    id="requireStrongPassword"
                    checked={policy.requireStrongPassword}
                    onCheckedChange={(checked) => setPolicy({ ...policy, requireStrongPassword: checked })}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {POLICY_NUMBER_FIELDS.map(({ key, label, hint }) => {
                    const range = policyLimits[key];
                    return (
                      <div key={key} className="space-y-2">
                        <Label htmlFor={key}>{label}</Label>
                        <Input
                          id={key}
                          type="number"
                          min={range?.min}
                          max={range?.max}
                          value={Number.isFinite(policy[key]) ? policy[key] : ""}
                          onChange={(e) => setPolicy({ ...policy, [key]: e.target.value === "" ? NaN : Number(e.target.value) })}
                        />
                        <p className="text-xs text-muted-foreground">
                          {hint}{range ? ` Allowed: ${range.min} to ${range.max}.` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-200/50 dark:border-slate-700/50">
                  <Button
                    onClick={handleSaveSecurityPolicy}
                    disabled={savingPolicy}
                    className="bg-gradient-to-r from-red-500 to-rose-500 hover:from-red-600 hover:to-rose-600 text-white border-0 shadow-lg hover:shadow-xl transition-all duration-200 px-8 py-3"
                  >
                    Save Changes
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>
      
      {/* Enhanced Notification Settings Tab Content */}
      <TabsContent value="notifications" className="animate-in fade-in-50 duration-500">
        <Card className="shadow-xl border-0 bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/5 to-green-500/5" />
          <CardHeader className="relative bg-gradient-to-r from-emerald-50/50 to-green-50/50 dark:from-emerald-950/20 dark:to-green-950/20 border-b border-slate-200/50 dark:border-slate-700/50">
            <CardTitle className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Notification Settings</CardTitle>
            <CardDescription className="text-base text-slate-600 dark:text-slate-400">
              Configure system and user notifications
            </CardDescription>
          </CardHeader>
          <CardContent className="relative space-y-6 p-8">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="emailNotifications">Email Notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Send system notifications via email
                </p>
              </div>
              <Switch
                id="emailNotifications"
                checked={notificationSettings.emailNotifications}
                onCheckedChange={(checked) =>
                  setNotificationSettings({
                    ...notificationSettings,
                    emailNotifications: checked,
                  })
                }
              />
            </div>
            
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="systemAlerts">System Alerts</Label>
                <p className="text-sm text-muted-foreground">
                  Send alerts for system events and issues
                </p>
              </div>
              <Switch
                id="systemAlerts"
                checked={notificationSettings.systemAlerts}
                onCheckedChange={(checked) =>
                  setNotificationSettings({
                    ...notificationSettings,
                    systemAlerts: checked,
                  })
                }
              />
            </div>
            
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="userActivityAlerts">User Activity Alerts</Label>
                <p className="text-sm text-muted-foreground">
                  Send alerts for suspicious user activity
                </p>
              </div>
              <Switch
                id="userActivityAlerts"
                checked={notificationSettings.userActivityAlerts}
                onCheckedChange={(checked) =>
                  setNotificationSettings({
                    ...notificationSettings,
                    userActivityAlerts: checked,
                  })
                }
              />
            </div>
            
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="maintenanceAlerts">Maintenance Alerts</Label>
                <p className="text-sm text-muted-foreground">
                  Send alerts for scheduled maintenance
                </p>
              </div>
              <Switch
                id="maintenanceAlerts"
                checked={notificationSettings.maintenanceAlerts}
                onCheckedChange={(checked) =>
                  setNotificationSettings({
                    ...notificationSettings,
                    maintenanceAlerts: checked,
                  })
                }
              />
            </div>
            
            <div className="flex justify-end pt-4 border-t border-slate-200/50 dark:border-slate-700/50">
              <Button 
                onClick={handleSaveNotificationSettings}
                className="bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-600 hover:to-green-600 text-white border-0 shadow-lg hover:shadow-xl transition-all duration-200 px-8 py-3"
              >
                Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>
      </TabsContent>
      
      {/* Enhanced Backup Settings Tab Content */}
      <TabsContent value="backup" className="animate-in fade-in-50 duration-500">
        <Card className="shadow-xl border-0 bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-500/5 to-violet-500/5" />
          <CardHeader className="relative bg-gradient-to-r from-purple-50/50 to-violet-50/50 dark:from-purple-950/20 dark:to-violet-950/20 border-b border-slate-200/50 dark:border-slate-700/50">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Backup & Restore</CardTitle>
                <CardDescription className="text-base text-slate-600 dark:text-slate-400">
                  Turn automatic backups on or off. Backup times are set under Backup Schedules in the Backup Manager.
                </CardDescription>
              </div>
              <div className="flex items-center space-x-2">
                {/* Backups run, download and restore in the System Admin backup manager */}
                <Button
                  asChild
                  className="bg-gradient-to-r from-purple-500 to-violet-500 hover:from-purple-600 hover:to-violet-600 text-white border-0 shadow-lg hover:shadow-xl transition-all duration-200 px-6 py-3"
                >
                  <Link href="/dashboard/system-admin">
                    <RefreshCwIcon className="mr-2 h-4 w-4" />
                    Open Backup Manager
                  </Link>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="relative space-y-6 p-8">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="autoBackup">Automated Backups</Label>
                <p className="text-sm text-muted-foreground">
                  Enable automated system backups
                </p>
              </div>
              <Switch
                id="autoBackup"
                checked={backupSettings.autoBackup}
                onCheckedChange={(checked) =>
                  setBackupSettings({
                    ...backupSettings,
                    autoBackup: checked,
                  })
                }
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="backupLocation">Backup Storage Location</Label>
              <Select value="local" disabled>
                <SelectTrigger id="backupLocation">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">Local (server backup volume)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Backups are stored on the server backup volume only. How often they run is set under Backup
                Schedules, and how long they are kept is a server setting shown in the Backup Manager.
              </p>
            </div>
            
            <div className="rounded-md border p-4 bg-muted/50">
              <div className="flex items-center">
                <div className="mr-2">
                  {backupSettings.lastBackupDate ? (
                    <CheckCircleIcon className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircleIcon className="h-5 w-5 text-yellow-500" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-medium">Last Backup Status</h4>
                  <p className="text-sm text-muted-foreground">
                    {backupSettings.lastBackupDate
                      ? `Last successful backup: ${formatDate(backupSettings.lastBackupDate)}`
                      : "No backups have been performed yet"}
                  </p>
                </div>
              </div>
            </div>
            
            <div className="flex justify-end pt-4 border-t border-slate-200/50 dark:border-slate-700/50">
              <Button 
                onClick={handleSaveBackupSettings}
                className="bg-gradient-to-r from-purple-500 to-violet-500 hover:from-purple-600 hover:to-violet-600 text-white border-0 shadow-lg hover:shadow-xl transition-all duration-200 px-8 py-3"
              >
                Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
