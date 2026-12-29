"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAuth, UserRole } from '@/contexts/AuthContext';
import RoleGuard from '@/components/RoleGuard';
import { SectionLoader } from '@/components/PageLoader';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { 
  UserPlus, 
  Shield, 
  UserCog, 
  RefreshCw,
  Search,
  FileText,
  Check,
  X,
  Settings,
  KeyRound,
  Mail,
  Clock,
  User,
  Briefcase,
  Smartphone,
  Building2,
  Download,
  Users,
  UserCheck,
  UserX
} from "lucide-react";
import Papa from 'papaparse';
import PageHeader from '@/components/PageHeader';
import StatCard, { StatChange } from '@/components/StatCard';
import { Checkbox } from '@/components/ui/checkbox';
import { monthlyTotals } from '@/lib/utils/monthlyTotals';
import { UnifiedRoleManagement } from '@/components/admin/UnifiedRoleManagement';
import { ROLE_LEVELS, normaliseRoleName } from '@/lib/permissions';

interface User {
  _id: string;
  name: string;
  email: string;
  role: any;
  createdAt: string;
  updatedAt?: string;
  status?: string;
  lastLogin?: string;
  department?: string;
  deviceLockExempt?: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  inactive: 'Inactive',
  disabled: 'Disabled',
  pending_approval: 'Pending approval',
};
const statusLabel = (status = 'active') => STATUS_LABELS[status] ?? status;

// A Ray Site joining request, as GET /api/auth/join/claims returns it
interface JoinClaim {
  userId: string;
  employeeId: string;
  name: string;
  designation?: string;
  email: string;
  requestedAt: string;
}

// A person's request to delete their account, as GET /api/auth/account-deletion returns it
interface DeletionRequest {
  userId: string;
  name: string;
  email: string;
  employeeCode: string | null;
  requestedAt: string;
}

interface EmployeeDetails {
  _id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  phone?: string;
  department?: string;
  departments?: string[];
  position?: string;
  hireDate?: string;
  status: string;
  address?: string | {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
}

const UserManagement = () => {
  const { user: currentUser, hasMinimumLevel, roles, hasPermission } = useAuth();
  
  const hasMinimumRole = (role: UserRole) => {
    if (!hasMinimumLevel) return false;
    const levels: Record<UserRole, number> = {
      [UserRole.ROOT]: ROLE_LEVELS.ROOT,
      [UserRole.SUPER_ADMIN]: ROLE_LEVELS.SUPER_ADMIN,
      [UserRole.ADMIN]: ROLE_LEVELS.ADMIN,
      [UserRole.MANAGER]: ROLE_LEVELS.MANAGER,
      [UserRole.EMPLOYEE]: ROLE_LEVELS.EMPLOYEE,
      [UserRole.NORMAL]: ROLE_LEVELS.NORMAL
    };
    return hasMinimumLevel(levels[role] || 0);
  };

  // The API never assigns Root, and a non-Root actor may only assign roles, and
  // change users, strictly below their own level.
  const actorIsRoot = normaliseRoleName(currentUser?.role?.name || '') === 'root';
  const actorLevel = currentUser?.role?.level ?? 0;
  const canAssignRole = (role: { name: string; level?: number }) =>
    normaliseRoleName(role.name) !== 'root' && (actorIsRoot || (role.level ?? 0) < actorLevel);
  const canChangeRoleOf = (target: User) => {
    const targetRole = typeof target.role === 'object' ? target.role : null;
    if (normaliseRoleName(targetRole?.name || String(target.role || '')) === 'root') return false;
    return actorIsRoot || (targetRole?.level ?? 0) < actorLevel;
  };
  const [users, setUsers] = useState<User[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    roleId: ''
  });
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isViewDetailsOpen, setIsViewDetailsOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [employeeDetails, setEmployeeDetails] = useState<EmployeeDetails | null>(null);
  // The user whose details were asked for last; a slower answer for an earlier one is dropped
  const detailsUserId = useRef<string | null>(null);
  const [loadingEmployee, setLoadingEmployee] = useState(false);
  const [changePassword, setChangePassword] = useState({ newPassword: '', confirmPassword: '' });
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<'active' | 'inactive' | 'disabled' | 'pending_approval'>('active');
  const [statusReason, setStatusReason] = useState('');
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [pendingUsers, setPendingUsers] = useState<User[]>([]);
  const [approvalRole, setApprovalRole] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [joinClaims, setJoinClaims] = useState<JoinClaim[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequest[]>([]);
  const [confirmDeletion, setConfirmDeletion] = useState<DeletionRequest | null>(null);
  const [resettingPhoneId, setResettingPhoneId] = useState<string | null>(null);
  const [changingExemptionId, setChangingExemptionId] = useState<string | null>(null);
  // Same bar as the server: administrators may clear any account's phone lock, their own included
  const canResetPhone = hasMinimumLevel(ROLE_LEVELS.ADMIN);

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${localStorage.getItem('auth-token')}`
  });

  // Fetch accounts awaiting approval
  const fetchPendingUsers = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/pending-users`, {
        method: 'GET',
        headers: authHeaders()
      });

      if (!response.ok) {
        throw new Error('Failed to fetch pending users');
      }

      const data = await response.json();
      setPendingUsers(data.data || []);
    } catch (err: any) {
      console.error('Fetch pending users error:', err);
    }
  };

  const handleApproveSignup = async (userId: string) => {
    const roleId = approvalRole[userId];
    if (!roleId) {
      toast({
        title: "Select a role",
        description: "Choose the role this user should receive.",
        variant: "destructive"
      });
      return;
    }

    try {
      setDecidingId(userId);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/pending-users/${userId}/approve`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ roleId })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to approve user');
      }

      toast({ title: "User approved", description: "The account is now active." });
      await Promise.all([fetchPendingUsers(), fetchUsers()]);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDecidingId(null);
    }
  };

  const handleRejectSignup = async (userId: string) => {
    try {
      setDecidingId(userId);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/pending-users/${userId}/reject`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({})
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to reject user');
      }

      toast({ title: "Signup rejected", description: "The account has been disabled." });
      await Promise.all([fetchPendingUsers(), fetchUsers()]);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDecidingId(null);
    }
  };

  // Ray Site joining requests the signed-in user may decide (all of them for administrators)
  const fetchJoinClaims = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/join/claims`, {
        headers: authHeaders()
      });
      // Not an approver: there is nothing to show
      if (response.status === 403) {
        setJoinClaims([]);
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not load joining requests');
      }
      setJoinClaims(data.data || []);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  const handleDecideJoin = async (claim: JoinClaim, action: 'approve' | 'reject') => {
    try {
      setDecidingId(claim.userId);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/join/claims/${claim.userId}/decide`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not save the decision');
      }
      toast({
        title: action === 'approve' ? "Joining approved" : "Joining rejected",
        description: action === 'approve'
          ? `${claim.name} can now sign in to Ray Site.`
          : `${claim.name}'s name is back on the joining list.`
      });
      await Promise.all([fetchJoinClaims(), fetchUsers()]);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDecidingId(null);
    }
  };

  // People who asked in Ray Site for their account to be deleted
  const fetchDeletionRequests = async () => {
    if (!hasPermission('users.delete')) return;
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/account-deletion`, {
        headers: authHeaders()
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not load account deletion requests');
      }
      setDeletionRequests(data.data || []);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  const handleCompleteDeletion = async (request: DeletionRequest) => {
    try {
      setDecidingId(request.userId);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/account-deletion/${request.userId}/complete`, {
        method: 'POST',
        headers: authHeaders()
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not delete the account');
      }
      toast({
        title: "Account deleted",
        description: data.data?.emailSent
          ? `${request.name} was told by email.`
          : `The confirmation email could not be sent. Tell ${request.name} at ${request.email}.`
      });
      await Promise.all([fetchDeletionRequests(), fetchUsers()]);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
      // The person may have withdrawn the request in the meantime
      await fetchDeletionRequests();
    } finally {
      setDecidingId(null);
    }
  };

  // Lets one account use Ray Site on any phone (the App Store review login), or locks it again
  const handlePhoneExemption = async (target: User, exempt: boolean) => {
    try {
      setChangingExemptionId(target._id);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/devices/users/${target._id}/exemption`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ exempt })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not change the phone lock');
      }
      setSelectedUser(current => current?._id === target._id ? { ...current, deviceLockExempt: exempt } : current);
      setUsers(current => current.map(user => user._id === target._id ? { ...user, deviceLockExempt: exempt } : user));
      toast(exempt
        ? { title: "Any phone allowed", description: `${target.name} can sign in to Ray Site from any phone.` }
        : { title: "One phone only", description: `${target.name} will be locked to the next phone they sign in on.` });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setChangingExemptionId(null);
    }
  };

  // Lets the account sign in to Ray Site on another phone (new phone, factory reset)
  const handleResetPhoneLock = async (target: User) => {
    try {
      setResettingPhoneId(target._id);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/devices/users/${target._id}/reset`, {
        method: 'POST',
        headers: authHeaders()
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Could not reset the phone lock');
      }
      toast(data.data?.hadLock
        ? { title: "Phone lock reset", description: `${target.name} can now sign in to Ray Site on a new phone.` }
        : { title: "No phone lock", description: `${target.name} was not locked to a phone.` });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setResettingPhoneId(null);
    }
  };

  // Fetch all users
  const fetchUsers = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/users`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('auth-token')}`
        }
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch users');
      }
      
      const data = await response.json();
      setUsers(Array.isArray(data) ? data : data.users || []);
      setFilteredUsers(Array.isArray(data) ? data : data.users || []);
    } catch (err: any) {
      console.error('Fetch users error:', err);
      setError(err.message || 'Failed to fetch users');
    } finally {
      setLoading(false);
    }
  };

  // Create a new user
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError(null);
      
      if (!newUser.roleId) {
        toast({
          title: "Error",
          description: "Please select a role",
          variant: "destructive"
        });
        return;
      }
      
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('auth-token')}`
        },
        body: JSON.stringify(newUser)
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to create user');
      }
      
      const data = await response.json();
      if (data.success) {
        setOpenDialog(false);
        fetchUsers();
        setNewUser({
          name: '',
          email: '',
          phone: '',
          password: '',
          roleId: ''
        });
        toast({
          title: "Success",
          description: "User created successfully",
          variant: "default"
        });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create user');
      toast({
        title: "Error",
        description: err.message || 'Failed to create user',
        variant: "destructive"
      });
    }
  };

  // Update user role
  const handleRoleChange = async (userId: string, newRoleName: UserRole) => {
    try {
      setError(null);
      // Find the role ID from the role name
      const roleObj = roles.find(r => r.name === newRoleName);
      if (!roleObj) {
        throw new Error('Role not found');
      }
      
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      await adminAPI.updateUserRole(userId, roleObj._id);
      
      fetchUsers();
      toast({
        title: "Success",
        description: "User role updated successfully",
        variant: "default"
      });
    } catch (err: any) {
      setError(err.message || 'Failed to update user role');
      toast({
        title: "Error",
        description: err.message || 'Failed to update user role',
        variant: "destructive"
      });
    }
  };

  const openUserDetails = (user: User) => {
    setSelectedUser(user);
    setEmployeeDetails(null);
    setIsViewDetailsOpen(true);
    fetchEmployeeDetails(user._id);
  };

  // Clicks on the row's own controls, and on menus they open outside the row, are not for the row
  const handleRowClick = (event: React.MouseEvent<HTMLTableRowElement>, user: User) => {
    const target = event.target as Element;
    if (!event.currentTarget.contains(target) || target.closest('button, a, input, [role="combobox"]')) return;
    if (window.getSelection()?.toString()) return;
    openUserDetails(user);
  };

  // Fetch employee details
  const fetchEmployeeDetails = async (userId: string) => {
    detailsUserId.current = userId;
    try {
      setLoadingEmployee(true);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/employees`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('auth-token')}`
        }
      });
      
      if (response.ok) {
        // /api/employees answers { success, data, pagination } - the list is
        // under .data, so calling .find on the envelope itself throws.
        const body = await response.json();
        const employees = Array.isArray(body) ? body : body?.data ?? [];
        const employee = employees.find((emp: any) => emp.user?._id === userId || emp.user === userId);
        if (detailsUserId.current === userId) setEmployeeDetails(employee || null);
      }
    } catch (err) {
      console.error('Failed to fetch employee details:', err);
    } finally {
      if (detailsUserId.current === userId) setLoadingEmployee(false);
    }
  };

  // Fetch pending status requests
  const fetchPendingRequests = async () => {
    if (!hasPermission('users.approve_status')) return;
    try {
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      const requests = await adminAPI.getPendingStatusRequests();
      setPendingRequests(requests);
    } catch (err) {
      console.error('Failed to fetch pending requests:', err);
    }
  };

  // Update user status
  const handleStatusChange = async () => {
    if (!selectedUser) return;

    try {
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      const response = await adminAPI.updateUserStatus(selectedUser._id, selectedStatus, statusReason);
      
      if (response.requiresApproval) {
        toast({
          title: "Approval Required",
          description: "Status change request submitted for approval",
          variant: "default"
        });
        fetchPendingRequests();
      } else {
        toast({
          title: "Success",
          description: `User status updated to ${selectedStatus.replace('_', ' ')}`,
          variant: "default"
        });
        fetchUsers();
      }
      
      setIsStatusDialogOpen(false);
      setSelectedUser(null);
      setStatusReason('');
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || 'Failed to update user status',
        variant: "destructive"
      });
    }
  };

  // Approve status request
  const handleApproveRequest = async (requestId: string) => {
    try {
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      await adminAPI.approveStatusRequest(requestId);
      toast({
        title: "Success",
        description: "Status change request approved",
        variant: "default"
      });
      fetchPendingRequests();
      fetchUsers();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || 'Failed to approve request',
        variant: "destructive"
      });
    }
  };

  // Reject status request
  const handleRejectRequest = async (requestId: string, reason: string) => {
    try {
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      await adminAPI.rejectStatusRequest(requestId, reason);
      toast({
        title: "Success",
        description: "Status change request rejected",
        variant: "default"
      });
      fetchPendingRequests();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || 'Failed to reject request',
        variant: "destructive"
      });
    }
  };

  // Change user password
  const handleChangePassword = async () => {
    if (!selectedUser) return;

    if (changePassword.newPassword !== changePassword.confirmPassword) {
      toast({
        title: "Error",
        description: "Passwords do not match",
        variant: "destructive"
      });
      return;
    }

    // Length and strength are the server's call: it holds the organisation
    // password policy, and its rejection message says exactly what is missing.
    try {
      const { default: adminAPI } = await import('@/lib/api/adminAPI');
      await adminAPI.changeUserPassword(selectedUser._id, changePassword.newPassword);
      
      toast({
        title: "Success",
        description: `Password changed successfully for ${selectedUser.name}`,
        variant: "default"
      });
      setIsChangePasswordOpen(false);
      setChangePassword({ newPassword: '', confirmPassword: '' });
      setSelectedUser(null);
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.response?.data?.message || err?.message || 'Failed to change password',
        variant: "destructive"
      });
    }
  };

  // Filter users based on search query and active tab
  useEffect(() => {
    let result = users;
    
    // Filter by search query
    if (searchQuery) {
      result = result.filter(user => 
        user.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        user.email.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    
    // Filter by role tab
    if (activeTab !== 'all') {
      result = result.filter(user => {
        const roleName = getRoleName(user.role);
        const normalizedRole = roleName.toLowerCase().replace(/\s+/g, '');
        const normalizedTab = activeTab.toLowerCase().replace(/\s+/g, '');
        return normalizedRole === normalizedTab;
      });
    }
    
    if (departmentFilter !== 'all') {
      result = result.filter(user => user.department === departmentFilter);
    }
    if (statusFilter !== 'all') {
      result = result.filter(user => (user.status || 'active') === statusFilter);
    }

    setFilteredUsers(result);
  }, [searchQuery, activeTab, departmentFilter, statusFilter, users]);

  // Load users on component mount
  useEffect(() => {
    fetchUsers();
    fetchPendingRequests();
    fetchPendingUsers();
    fetchJoinClaims();
    fetchDeletionRequests();
  }, []);

  // Get role name from role object or string
  const getRoleName = (role: any): string => {
    return typeof role === 'string' ? role : role?.name || '';
  };
  
  // Get status badge color
  const getStatusBadgeColor = (status?: string) => {
    switch(status) {
      case 'active':
        return "border-transparent bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300";
      case 'inactive':
        return "border-transparent bg-slate-100 text-slate-700 hover:bg-slate-100 dark:bg-slate-500/15 dark:text-slate-300";
      case 'disabled':
        return "border-transparent bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-300";
      case 'pending_approval':
        return "border-transparent bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300";
      default:
        return "border-transparent bg-slate-100 text-slate-700 hover:bg-slate-100 dark:bg-slate-500/15 dark:text-slate-300";
    }
  };

  // Get role color for badge
  const getRoleBadgeColor = (role: any) => {
    const roleName = getRoleName(role);
    switch(roleName) {
      case UserRole.ROOT:
      case 'Root':
        return "border-transparent bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-500/15 dark:text-red-300";
      case UserRole.SUPER_ADMIN:
        return "border-transparent bg-purple-100 text-purple-800 hover:bg-purple-100 dark:bg-purple-500/15 dark:text-purple-300";
      case UserRole.ADMIN:
      case 'Admin':
        return "border-transparent bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300";
      case UserRole.NORMAL:
      default:
        return "border-transparent bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300";
    }
  };

  // Format date to readable string
  const formatDate = (dateString?: string, fallback = '—') => {
    const date = new Date(dateString ?? NaN);
    if (Number.isNaN(date.getTime())) return fallback;
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const roleTabs = [
    'all',
    ...(hasMinimumRole(UserRole.ROOT) ? [UserRole.ROOT, UserRole.SUPER_ADMIN] : []),
    ...(hasMinimumRole(UserRole.SUPER_ADMIN) ? [UserRole.ADMIN] : []),
    UserRole.NORMAL
  ] as string[];
  const distinct = (values: (string | undefined)[]) =>
    [...new Set(values.filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b));
  // The tab roles stay listed even when nobody holds them, so the two controls always agree.
  const roleOptions = distinct([...roleTabs.filter(role => role !== 'all'), ...users.map(user => getRoleName(user.role))]);
  const departmentOptions = distinct(users.map(user => user.department));
  const userGrowth = monthlyTotals(users.map(user => user.createdAt));
  const statusCounts = {
    active: users.filter(user => (user.status || 'active') === 'active').length,
    inactive: users.filter(user => user.status === 'inactive' || user.status === 'disabled').length
  };

  const pendingCount = pendingUsers.length + joinClaims.length + deletionRequests.length;

  const hasFilters = !!searchQuery || activeTab !== 'all' || departmentFilter !== 'all' || statusFilter !== 'all';
  const clearFilters = () => {
    setSearchQuery('');
    setActiveTab('all');
    setDepartmentFilter('all');
    setStatusFilter('all');
  };

  const allShownSelected = filteredUsers.length > 0 && filteredUsers.every(user => selectedIds.includes(user._id));
  const toggleSelected = (id: string) =>
    setSelectedIds(prev => prev.includes(id) ? prev.filter(selected => selected !== id) : [...prev, id]);
  const exportableUsers = selectedIds.length > 0 ? users.filter(user => selectedIds.includes(user._id)) : filteredUsers;

  const exportUsers = () => {
    const csv = Papa.unparse(exportableUsers.map(user => ({
      Name: user.name,
      Email: user.email,
      Role: getRoleName(user.role),
      Department: user.department ?? '',
      Status: statusLabel(user.status),
      Created: formatDate(user.createdAt, ''),
      'Last login': formatDate(user.lastLogin, 'Never')
    })), { escapeFormulae: true });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `users-${new Date().toLocaleDateString('en-CA')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <RoleGuard minimumRole={UserRole.ADMIN} permission="users.view">
      <div className="space-y-6 p-2 md:p-4">
          <PageHeader
            title="User Management"
            description="Manage user accounts and permissions across the system"
            className="pb-0"
            actions={
              <>
                <Button variant="outline" onClick={fetchUsers} disabled={loading}>
                  <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                <Button variant="outline" onClick={exportUsers} disabled={exportableUsers.length === 0}>
                  <Download className="h-4 w-4 mr-2" />
                  {selectedIds.length > 0 ? `Export (${exportableUsers.length})` : 'Export'}
                </Button>
                {hasPermission('users.create') && (
                  <Dialog open={openDialog} onOpenChange={setOpenDialog}>
                    <DialogTrigger asChild>
                      <Button>
                        <UserPlus className="h-4 w-4 mr-2" />
                        Add User
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[500px] bg-card/95 backdrop-blur-xl border border-border/50 shadow-2xl">
                      <DialogHeader className="space-y-3">
                        <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                          Create New User
                        </DialogTitle>
                        <DialogDescription className="text-muted-foreground">
                          Add a new user to the system with appropriate role and permissions
                        </DialogDescription>
                      </DialogHeader>
                      <form onSubmit={handleCreateUser}>
                        <div className="grid gap-6 py-6">
                          <div className="space-y-2">
                            <Label htmlFor="name" className="text-sm font-medium text-foreground">
                              Full Name
                            </Label>
                            <Input
                              id="name"
                              value={newUser.name}
                              onChange={(e) => setNewUser({...newUser, name: e.target.value})}
                              placeholder="John Doe"
                              required
                              className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="email" className="text-sm font-medium text-foreground">
                              Email Address
                            </Label>
                            <Input
                              id="email"
                              type="email"
                              value={newUser.email}
                              onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                              placeholder="john.doe@example.com"
                              required
                              className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="phone" className="text-sm font-medium text-foreground">
                              Mobile Number (for OTP login)
                            </Label>
                            <Input
                              id="phone"
                              type="tel"
                              value={newUser.phone}
                              onChange={(e) => setNewUser({...newUser, phone: e.target.value})}
                              placeholder="10-digit mobile number"
                              className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="password" className="text-sm font-medium text-foreground">
                              Password
                            </Label>
                            <Input
                              id="password"
                              type="password"
                              value={newUser.password}
                              onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                              placeholder="•••••••••"
                              required
                              className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                            />
                            <p className="text-xs text-muted-foreground">
                              Password must be at least 6 characters long
                            </p>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="role" className="text-sm font-medium text-foreground">
                              User Role
                            </Label>
                            <Select
                              value={newUser.roleId}
                              onValueChange={(value) => setNewUser({...newUser, roleId: value})}
                            >
                              <SelectTrigger className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300">
                                <SelectValue placeholder="Select a role" />
                              </SelectTrigger>
                              <SelectContent className="bg-card/95 backdrop-blur-xl border border-border/50">
                                {roles.map((role) => {
                                  const roleName = role.name;
                                  if (!canAssignRole(role)) return null;
                                  
                                  return (
                                    <SelectItem key={role._id} value={role._id} className="focus:bg-accent/50">
                                      <div className="flex items-center">
                                        <Shield className="h-4 w-4 mr-2 text-primary" />
                                        {roleName}
                                      </div>
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter className="pt-6">
                          <Button 
                            type="submit" 
                            className="bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105"
                          >
                            Create User
                          </Button>
                        </DialogFooter>
                      </form>
                    </DialogContent>
                  </Dialog>
                )}
              </>
            }
          />

          {!loading && !error && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard icon={Users} tone="red" label="Total Users" value={users.length} note={<StatChange value={userGrowth.changePct} />} series={userGrowth.series} seriesLabel="Total users, last 6 months" />
              <StatCard icon={UserCheck} tone="green" label="Active Users" value={statusCounts.active} note={users.length > 0 ? `${Math.round((statusCounts.active / users.length) * 100)}% of total` : undefined} />
              <StatCard icon={Clock} tone="amber" label="Pending Approval" value={pendingCount} note="Waiting for a decision" />
              <StatCard icon={UserX} tone="violet" label="Inactive Users" value={statusCounts.inactive} note="Inactive or disabled" />
            </div>
          )}

              <Tabs defaultValue="users" className="w-full">
                <TabsList className="mb-4 h-auto flex-wrap justify-start">
                  <TabsTrigger value="users" className="flex items-center gap-2 py-2">
                    <UserCog className="h-4 w-4" />
                    User Management
                  </TabsTrigger>
                  <TabsTrigger value="pending" className="flex items-center gap-2 py-2">
                    <Clock className="h-4 w-4" />
                    Pending Approval
                    {pendingCount > 0 && (
                      <Badge variant="destructive" className="ml-1 h-5 min-w-5 px-1.5">
                        {pendingCount}
                      </Badge>
                    )}
                  </TabsTrigger>
                  {hasPermission('roles.view') && (
                    <TabsTrigger value="roles" className="flex items-center gap-2 py-2">
                      <Settings className="h-4 w-4" />
                      Role Management
                    </TabsTrigger>
                  )}
                </TabsList>

                <TabsContent value="pending" className="space-y-6 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
                  {joinClaims.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground">Ray Site joining requests</h3>
                      {joinClaims.map((claim) => (
                        <div
                          key={claim.userId}
                          className="flex flex-col gap-4 rounded-xl border border-border/50 bg-muted/20 p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{claim.name}</p>
                            <p className="text-sm text-muted-foreground truncate">
                              {[claim.designation, claim.email].filter(Boolean).join(' · ')}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              Requested {new Date(claim.requestedAt).toLocaleString()}
                            </p>
                          </div>

                          <div className="flex gap-2 shrink-0">
                            <Button
                              size="sm"
                              className="rounded-lg"
                              disabled={decidingId === claim.userId}
                              onClick={() => handleDecideJoin(claim, 'approve')}
                            >
                              <Check className="h-4 w-4 mr-1" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="rounded-lg"
                              disabled={decidingId === claim.userId}
                              onClick={() => handleDecideJoin(claim, 'reject')}
                            >
                              <X className="h-4 w-4 mr-1" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {deletionRequests.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-semibold text-muted-foreground">Account deletion requests</h3>
                      {deletionRequests.map((request) => (
                        <div
                          key={request.userId}
                          className="flex flex-col gap-4 rounded-xl border border-border/50 bg-muted/20 p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{request.name}</p>
                            <p className="text-sm text-muted-foreground truncate">
                              {[request.employeeCode, request.email].filter(Boolean).join(' · ')}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              Requested {new Date(request.requestedAt).toLocaleString()}
                            </p>
                          </div>

                          <Button
                            size="sm"
                            variant="destructive"
                            className="rounded-lg shrink-0"
                            disabled={decidingId === request.userId}
                            onClick={() => setConfirmDeletion(request)}
                          >
                            <UserX className="h-4 w-4 mr-1" />
                            Delete account
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <AlertDialog open={!!confirmDeletion} onOpenChange={(open) => !open && setConfirmDeletion(null)}>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete the account of {confirmDeletion?.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Their login email, phone number, password and phone link are erased, and they are signed out
                          everywhere. Employment, pay, attendance and project records stay. This cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          onClick={() => confirmDeletion && handleCompleteDeletion(confirmDeletion)}
                        >
                          Delete account
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>

                  {pendingUsers.length === 0 ? (
                    joinClaims.length === 0 && deletionRequests.length === 0 && (
                      <div className="text-center py-16 text-muted-foreground">
                        <Clock className="h-10 w-10 mx-auto mb-4 opacity-40" />
                        <p className="text-sm">No accounts are awaiting approval.</p>
                      </div>
                    )
                  ) : (
                    <div className="space-y-4">
                      {pendingUsers.map((pending) => (
                        <div
                          key={pending._id}
                          className="flex flex-col gap-4 rounded-xl border border-border/50 bg-muted/20 p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{pending.name}</p>
                            <p className="text-sm text-muted-foreground truncate">{pending.email}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              Requested {new Date(pending.createdAt).toLocaleDateString()}
                            </p>
                          </div>

                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
                            <Select
                              value={approvalRole[pending._id] || ''}
                              onValueChange={(value) =>
                                setApprovalRole((prev) => ({ ...prev, [pending._id]: value }))
                              }
                            >
                              <SelectTrigger className="w-full sm:w-52 rounded-lg">
                                <SelectValue placeholder="Assign a role" />
                              </SelectTrigger>
                              <SelectContent>
                                {roles
                                  .filter((role) => {
                                    const name = role.name?.toLowerCase();
                                    return name !== 'root' && name !== 'pending';
                                  })
                                  .map((role) => (
                                    <SelectItem key={role._id} value={role._id}>
                                      {role.name}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>

                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                className="rounded-lg"
                                disabled={decidingId === pending._id}
                                onClick={() => handleApproveSignup(pending._id)}
                              >
                                <Check className="h-4 w-4 mr-1" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="rounded-lg"
                                disabled={decidingId === pending._id}
                                onClick={() => handleRejectSignup(pending._id)}
                              >
                                <X className="h-4 w-4 mr-1" />
                                Reject
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
                
                <TabsContent value="users" className="space-y-5 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
                  {error && (
                    <div className="bg-destructive/10 border border-destructive/20 text-destructive px-6 py-4 rounded-xl">
                      <div className="flex items-center gap-2">
                        <X className="h-4 w-4" />
                        {error}
                      </div>
                    </div>
                  )}
                  
                  <div className="space-y-4">
                    <Tabs value={roleTabs.includes(activeTab) ? activeTab : ''} onValueChange={setActiveTab}>
                      <TabsList className="h-auto flex-wrap justify-start bg-muted/60 shadow-none">
                        <TabsTrigger value="all">All Users</TabsTrigger>
                        {roleTabs.filter(role => role !== 'all').map(role => (
                          <TabsTrigger key={role} value={role}>{role}</TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="relative min-w-[14rem] flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search users by name or email..."
                          aria-label="Search users by name or email"
                          className="pl-10"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <Select value={activeTab} onValueChange={setActiveTab}>
                        <SelectTrigger className="w-full sm:w-44" aria-label="Role"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Roles</SelectItem>
                          {roleOptions.map(role => <SelectItem key={role} value={role}>{role}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                        <SelectTrigger className="w-full sm:w-48" aria-label="Department"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Departments</SelectItem>
                          {departmentOptions.map(department => <SelectItem key={department} value={department}>{department}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="w-full sm:w-44" aria-label="Status"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Status</SelectItem>
                          {Object.entries(STATUS_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {hasFilters && (
                        <Button variant="ghost" onClick={clearFilters}>
                          <X className="mr-2 h-4 w-4" />
                          Clear
                        </Button>
                      )}
                      <Badge variant="outline" className="rounded-full border-primary/20 bg-primary/10 px-3 py-1 text-primary dark:text-rose-300">
                        {hasFilters ? `Showing ${filteredUsers.length} of ${users.length}` : `Total: ${users.length}`}
                      </Badge>
                    </div>
                  </div>
                  {loading ? (
                    <SectionLoader text="Loading users..." />
                  ) : filteredUsers.length === 0 ? (
                    <div className="text-center py-16">
                      <div className="bg-accent rounded-full w-16 h-16 flex items-center justify-center mx-auto mb-4">
                        <Users className="h-7 w-7 text-primary" />
                      </div>
                      <h3 className="text-lg font-semibold mb-1">No users found</h3>
                      <p className="text-muted-foreground">
                        {hasFilters ? 'No users match these filters.' : 'No user accounts yet.'}
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-border/80">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-10 pl-4">
                              <Checkbox
                                aria-label="Select all shown users"
                                checked={allShownSelected}
                                onCheckedChange={(checked) => setSelectedIds(checked ? filteredUsers.map(u => u._id) : [])}
                              />
                            </TableHead>
                            <TableHead>User</TableHead>
                            <TableHead>Role</TableHead>
                            <TableHead className="hidden xl:table-cell">Department</TableHead>
                            <TableHead className="hidden md:table-cell">Status</TableHead>
                            <TableHead className="hidden lg:table-cell">Created</TableHead>
                            <TableHead className="hidden lg:table-cell">Last Login</TableHead>
                            {(hasPermission('users.edit') || hasPermission('users.delete') || hasPermission('users.assign_roles')) && (
                              <TableHead>Actions</TableHead>
                            )}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredUsers.map((user) => (
                            <TableRow
                              key={user._id}
                              className="cursor-pointer"
                              onClick={(event) => handleRowClick(event, user)}
                            >
                              <TableCell className="pl-4">
                                <Checkbox
                                  aria-label={`Select ${user.name}`}
                                  checked={selectedIds.includes(user._id)}
                                  onCheckedChange={() => toggleSelected(user._id)}
                                />
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 shrink-0 rounded-full bg-accent flex items-center justify-center">
                                    <span className="text-sm font-semibold text-accent-foreground">
                                      {user.name.charAt(0).toUpperCase()}
                                    </span>
                                  </div>
                                  <div>
                                    <button
                                      type="button"
                                      className="rounded text-left font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      onClick={() => openUserDetails(user)}
                                    >
                                      {user.name}
                                    </button>
                                    <p className="text-sm text-muted-foreground">{user.email}</p>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>
                                {hasPermission('users.assign_roles') && user._id !== currentUser?._id ? (
                                  <Select
                                    value={getRoleName(user.role)}
                                    onValueChange={(value) => handleRoleChange(user._id, value as UserRole)}
                                    disabled={!canChangeRoleOf(user)}
                                  >
                                    <SelectTrigger className="w-[160px]">
                                      <SelectValue>
                                        <Badge className={`${getRoleBadgeColor(user.role)} border-0`}>
                                          {getRoleName(user.role)}
                                        </Badge>
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent className="bg-card/95 backdrop-blur-xl border border-border/50">
                                      {roles.map((role) => {
                                        const roleName = role.name;
                                        if (!canAssignRole(role)) return null;
                                        
                                        return (
                                          <SelectItem key={role._id} value={roleName} className="focus:bg-accent/50">
                                            <div className="flex items-center">
                                              <Shield className="h-4 w-4 mr-2 text-primary" />
                                              {roleName}
                                            </div>
                                          </SelectItem>
                                        );
                                      })}
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <Badge className={`${getRoleBadgeColor(user.role)} border-0 px-3 py-1`}>
                                    {getRoleName(user.role)}
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="hidden xl:table-cell">
                                {user.department ? (
                                  <span className="inline-flex items-center gap-2"><Building2 className="h-4 w-4 text-muted-foreground" />{user.department}</span>
                                ) : <span className="text-muted-foreground">—</span>}
                              </TableCell>
                              <TableCell className="hidden md:table-cell">
                                <Badge className={`${getStatusBadgeColor(user.status)} whitespace-nowrap`}>{statusLabel(user.status)}</Badge>
                              </TableCell>
                              <TableCell className="hidden lg:table-cell whitespace-nowrap text-muted-foreground">
                                {formatDate(user.createdAt)}
                              </TableCell>
                              <TableCell className="hidden lg:table-cell whitespace-nowrap text-muted-foreground">
                                {formatDate(user.lastLogin, 'Never')}
                              </TableCell>
                              {(hasPermission('users.edit') || hasPermission('users.delete')) && (
                                <TableCell>
                                  <div className="flex items-center gap-1.5">
                                    {user._id === currentUser?._id ? (
                                      <Badge variant="outline" className="bg-accent/20 text-accent-foreground border-accent/30 px-3 py-1">
                                        Current User
                                      </Badge>
                                    ) : (
                                      <>
                                        {hasPermission('users.activate_deactivate') && (
                                          <Button 
                                            variant="outline" 
                                            size="sm"
                                            className="h-9 w-9 p-0 hover:bg-blue-100 hover:text-blue-700 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
                                            onClick={() => {
                                              setSelectedUser(user);
                                              setSelectedStatus(user.status as any || 'active');
                                              setIsStatusDialogOpen(true);
                                            }}
                                            title="Change status"
                                          >
                                            <Settings className="h-4 w-4" />
                                            <span className="sr-only">Status</span>
                                          </Button>
                                        )}
                                        {hasPermission('users.change_password') && (
                                          <Button 
                                            variant="outline" 
                                            size="sm"
                                            className="h-9 w-9 p-0 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-500/15 dark:hover:text-amber-300"
                                            onClick={() => {
                                              setSelectedUser(user);
                                              setIsChangePasswordOpen(true);
                                            }}
                                            title="Change password"
                                          >
                                            <KeyRound className="h-4 w-4" />
                                            <span className="sr-only">Change Password</span>
                                          </Button>
                                        )}
                                        <Button 
                                          variant="outline" 
                                          size="sm"
                                          className="h-9 w-9 p-0"
                                          onClick={() => openUserDetails(user)}
                                          title="View user details"
                                        >
                                          <FileText className="h-4 w-4" />
                                          <span className="sr-only">View</span>
                                        </Button>
                                      </>
                                    )}
                                    {canResetPhone && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-9 w-9 p-0 hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-500/15 dark:hover:text-violet-300"
                                        disabled={resettingPhoneId === user._id}
                                        onClick={() => handleResetPhoneLock(user)}
                                        title="Reset Ray Site phone lock"
                                      >
                                        <Smartphone className="h-4 w-4" />
                                        <span className="sr-only">Reset phone lock</span>
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
              
                  {/* View User Details Dialog */}
                  <Dialog open={isViewDetailsOpen} onOpenChange={setIsViewDetailsOpen}>
                    <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto bg-card backdrop-blur-xl border shadow-2xl p-0">
                      <DialogHeader className="sticky top-0 z-10 bg-card border-b px-6 py-4">
                        <DialogTitle className="text-xl font-bold">User Details</DialogTitle>
                        <DialogDescription>Complete account information</DialogDescription>
                      </DialogHeader>
                      {selectedUser && (
                        <div className="px-6 py-4">
                          {/* Header */}
                          <div className="flex items-center gap-4 p-5 bg-muted/30 rounded-lg mb-5">
                            <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center">
                              <span className="text-2xl font-bold text-white">{selectedUser.name.charAt(0).toUpperCase()}</span>
                            </div>
                            <div className="flex-1">
                              <h3 className="text-lg font-bold">{selectedUser.name}</h3>
                              <p className="text-sm text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3"/>{selectedUser.email}</p>
                            </div>
                            <Badge className={getRoleBadgeColor(selectedUser.role)}>{getRoleName(selectedUser.role)}</Badge>
                          </div>

                          {/* Content Grid */}
                          <div className="grid grid-cols-3 gap-5 mb-5">
                            {/* Column 1: Account */}
                            <div>
                              <h4 className="text-xs font-semibold mb-2.5 flex items-center gap-1"><User className="h-3 w-3"/>Account</h4>
                              <div className="space-y-2.5">
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">User ID</div>
                                  <div className="font-mono truncate">{selectedUser._id}</div>
                                </div>
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Email</div>
                                  <div className="truncate">{selectedUser.email}</div>
                                </div>
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Name</div>
                                  <div>{selectedUser.name}</div>
                                </div>
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Status</div>
                                  <Badge className={`${getStatusBadgeColor(selectedUser.status)} mt-1`}>
                                    {selectedUser.status?.replace('_', ' ') || 'active'}
                                  </Badge>
                                </div>
                              </div>
                            </div>
                            {/* Column 2: Role */}
                            <div>
                              <h4 className="text-xs font-semibold mb-2.5 flex items-center gap-1"><Shield className="h-3 w-3"/>Role</h4>
                              <div className="p-3.5 bg-primary/5 rounded border border-primary/20">
                                <Badge className={getRoleBadgeColor(selectedUser.role)}>{getRoleName(selectedUser.role)}</Badge>
                                <p className="text-xs text-muted-foreground mt-2">
                                  {getRoleName(selectedUser.role) === 'Root' && 'Full system access'}
                                  {getRoleName(selectedUser.role) === UserRole.SUPER_ADMIN && 'Extended admin access'}
                                  {getRoleName(selectedUser.role) === 'Admin' && 'Admin access'}
                                  {(getRoleName(selectedUser.role) === 'Normal' || getRoleName(selectedUser.role) === 'Employee') && 'Standard access'}
                                </p>
                              </div>
                            </div>

                            {/* Column 3: Timeline */}
                            <div>
                              <h4 className="text-xs font-semibold mb-2.5 flex items-center gap-1"><Clock className="h-3 w-3"/>Timeline</h4>
                              <div className="space-y-2.5">
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Created</div>
                                  <div>{formatDate(selectedUser.createdAt)}</div>
                                  <div className="text-muted-foreground text-[10px]">{new Date(selectedUser.createdAt).toLocaleTimeString()}</div>
                                </div>
                                {selectedUser.updatedAt && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Updated</div>
                                    <div>{formatDate(selectedUser.updatedAt)}</div>
                                    <div className="text-muted-foreground text-[10px]">{new Date(selectedUser.updatedAt).toLocaleTimeString()}</div>
                                  </div>
                                )}
                                {selectedUser.lastLogin && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Last Login</div>
                                    <div>{selectedUser.lastLogin === 'Never' ? 'Never' : formatDate(selectedUser.lastLogin)}</div>
                                    {selectedUser.lastLogin !== 'Never' && (
                                      <div className="text-muted-foreground text-[10px]">{new Date(selectedUser.lastLogin).toLocaleTimeString()}</div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Employee Info */}
                          {loadingEmployee ? (
                            <SectionLoader />
                          ) : employeeDetails ? (
                            <div className="mt-5">
                              <h4 className="text-xs font-semibold mb-2.5 flex items-center gap-1"><Briefcase className="h-3 w-3"/>Employee</h4>
                              <div className="grid grid-cols-3 gap-2.5">
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Employee ID</div>
                                  <div className="font-mono">{employeeDetails.employeeId}</div>
                                </div>
                                {employeeDetails.position && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Position</div>
                                    <div>{employeeDetails.position}</div>
                                  </div>
                                )}
                                {(employeeDetails.department || employeeDetails.departments) && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Department</div>
                                    <div>{employeeDetails.departments?.join(', ') || employeeDetails.department}</div>
                                  </div>
                                )}
                                {employeeDetails.phone && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Phone</div>
                                    <div>{employeeDetails.phone}</div>
                                  </div>
                                )}
                                {employeeDetails.hireDate && (
                                  <div className="p-2 bg-muted/50 rounded text-xs">
                                    <div className="text-muted-foreground">Hire Date</div>
                                    <div>{formatDate(employeeDetails.hireDate)}</div>
                                  </div>
                                )}
                                {employeeDetails.address && (
                                  <div className="p-2 bg-muted/50 rounded text-xs col-span-2">
                                    <div className="text-muted-foreground">Address</div>
                                    <div className="text-xs">
                                      {typeof employeeDetails.address === 'string' 
                                        ? employeeDetails.address 
                                        : `${employeeDetails.address.street || ''}, ${employeeDetails.address.city || ''}, ${employeeDetails.address.state || ''} ${employeeDetails.address.zipCode || ''}, ${employeeDetails.address.country || ''}`.replace(/,\s*,/g, ',').replace(/^,\s*|,\s*$/g, '')}
                                    </div>
                                  </div>
                                )}
                                <div className="p-2 bg-muted/50 rounded text-xs">
                                  <div className="text-muted-foreground">Status</div>
                                  <Badge variant={employeeDetails.status === 'active' ? 'default' : 'secondary'} className="mt-1">{employeeDetails.status}</Badge>
                                </div>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )}
                      <DialogFooter className="sticky bottom-0 bg-card border-t px-6 py-4 gap-3">
                        <Button 
                          variant="outline"
                          onClick={() => {
                            setIsViewDetailsOpen(false);
                            setSelectedUser(null);
                            setEmployeeDetails(null);
                          }}
                        >
                          Close
                        </Button>
                        {selectedUser && canResetPhone && (
                          <Button
                            variant="outline"
                            disabled={resettingPhoneId === selectedUser._id}
                            onClick={() => handleResetPhoneLock(selectedUser)}
                          >
                            <Smartphone className="h-4 w-4 mr-2" />
                            Reset Phone Lock
                          </Button>
                        )}
                        {/* The server refuses administrator accounts; an exemption can always be ended */}
                        {selectedUser && canResetPhone &&
                          (selectedUser.deviceLockExempt || (selectedUser.role?.level ?? 0) < ROLE_LEVELS.ADMIN) && (
                          <Button
                            variant="outline"
                            disabled={changingExemptionId === selectedUser._id}
                            onClick={() => handlePhoneExemption(selectedUser, !selectedUser.deviceLockExempt)}
                          >
                            <Smartphone className="h-4 w-4 mr-2" />
                            {selectedUser.deviceLockExempt ? 'Lock to One Phone' : 'Allow Any Phone'}
                          </Button>
                        )}
                        {selectedUser && selectedUser._id !== currentUser?._id && (
                          <>
                            {hasPermission('users.activate_deactivate') && (
                              <Button 
                                onClick={() => {
                                  setSelectedStatus(selectedUser.status as any || 'active');
                                  setIsViewDetailsOpen(false);
                                  setIsStatusDialogOpen(true);
                                }}
                                variant="outline"
                              >
                                <Settings className="h-4 w-4 mr-2" />
                                Change Status
                              </Button>
                            )}
                            {hasPermission('users.change_password') && (
                              <Button 
                                onClick={() => {
                                  setIsViewDetailsOpen(false);
                                  setIsChangePasswordOpen(true);
                                }}
                                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600"
                              >
                                <KeyRound className="h-4 w-4 mr-2" />
                                Change Password
                              </Button>
                            )}
                          </>
                        )}
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Change Status Dialog */}
                  <Dialog open={isStatusDialogOpen} onOpenChange={setIsStatusDialogOpen}>
                    <DialogContent className="sm:max-w-[500px] bg-card/95 backdrop-blur-xl border border-border/50 shadow-2xl">
                      <DialogHeader className="space-y-3">
                        <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                          Change User Status
                        </DialogTitle>
                        <DialogDescription className="text-muted-foreground">
                          Update the status for {selectedUser?.name}
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-6 py-6">
                        <div className="space-y-2">
                          <Label htmlFor="status" className="text-sm font-medium text-foreground">
                            Status
                          </Label>
                          <Select value={selectedStatus} onValueChange={(value: any) => setSelectedStatus(value)}>
                            <SelectTrigger className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-card/95 backdrop-blur-xl border border-border/50">
                              <SelectItem value="active">
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full bg-green-500"></div>
                                  Active
                                </div>
                              </SelectItem>
                              <SelectItem value="inactive">
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full bg-gray-500"></div>
                                  Inactive
                                </div>
                              </SelectItem>
                              <SelectItem value="disabled">
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full bg-red-500"></div>
                                  Disabled
                                </div>
                              </SelectItem>
                              <SelectItem value="pending_approval">
                                <div className="flex items-center gap-2">
                                  <div className="w-2 h-2 rounded-full bg-yellow-500"></div>
                                  Needs Approval
                                </div>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground mt-2">
                            {selectedStatus === 'active' && 'User can access the system normally'}
                            {selectedStatus === 'inactive' && 'User account is temporarily inactive'}
                            {selectedStatus === 'disabled' && 'User is blocked from accessing the system'}
                            {selectedStatus === 'pending_approval' && 'User requires approval before accessing'}
                          </p>
                        </div>
                        {((selectedUser?.status === 'active' && selectedStatus === 'disabled') || 
                          (selectedUser?.status === 'disabled' && selectedStatus === 'active')) && (
                          <div className="space-y-2">
                            <Label htmlFor="reason" className="text-sm font-medium text-foreground">
                              Reason (Required for Approval)
                            </Label>
                            <Input
                              id="reason"
                              value={statusReason}
                              onChange={(e) => setStatusReason(e.target.value)}
                              placeholder="Provide reason for status change"
                              className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                            />
                            <p className="text-xs text-yellow-600">
                              ⚠️ This change requires approval from a higher authority
                            </p>
                          </div>
                        )}
                      </div>
                      <DialogFooter className="pt-6">
                        <Button 
                          variant="outline"
                          onClick={() => {
                            setIsStatusDialogOpen(false);
                            setSelectedUser(null);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button 
                          onClick={handleStatusChange}
                          className="bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105"
                        >
                          Update Status
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Change Password Dialog */}
                  <Dialog open={isChangePasswordOpen} onOpenChange={setIsChangePasswordOpen}>
                    <DialogContent className="sm:max-w-[500px] bg-card/95 backdrop-blur-xl border border-border/50 shadow-2xl">
                      <DialogHeader className="space-y-3">
                        <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                          Change User Password
                        </DialogTitle>
                        <DialogDescription className="text-muted-foreground">
                          Set a new password for {selectedUser?.name}. The user will be able to login with this new password.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-6 py-6">
                        <div className="space-y-2">
                          <Label htmlFor="new-password" className="text-sm font-medium text-foreground">
                            New Password
                          </Label>
                          <Input
                            id="new-password"
                            type="password"
                            value={changePassword.newPassword}
                            onChange={(e) => setChangePassword({ ...changePassword, newPassword: e.target.value })}
                            placeholder="•••••••••"
                            className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="confirm-password" className="text-sm font-medium text-foreground">
                            Confirm Password
                          </Label>
                          <Input
                            id="confirm-password"
                            type="password"
                            value={changePassword.confirmPassword}
                            onChange={(e) => setChangePassword({ ...changePassword, confirmPassword: e.target.value })}
                            placeholder="•••••••••"
                            className="bg-background/50 border-border/50 focus:bg-background focus:border-primary/50 transition-all duration-300"
                          />
                        </div>
                      </div>
                      <DialogFooter className="pt-6">
                        <Button 
                          variant="outline"
                          onClick={() => {
                            setIsChangePasswordOpen(false);
                            setChangePassword({ newPassword: '', confirmPassword: '' });
                            setSelectedUser(null);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button 
                          onClick={handleChangePassword}
                          className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105"
                        >
                          Change Password
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  {/* Pending Approval Requests */}
                  {hasPermission('users.approve_status') && pendingRequests.length > 0 && (
                    <div className="mt-8 p-6 bg-yellow-50 dark:bg-yellow-900/20 rounded-2xl border border-yellow-200 dark:border-yellow-800">
                      <h4 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                        <Clock className="h-5 w-5 text-yellow-600" />
                        Pending Status Change Requests ({pendingRequests.length})
                      </h4>
                      <div className="space-y-3">
                        {pendingRequests.map((request) => (
                          <div key={request._id} className="p-4 bg-card rounded-lg border border-border/50 flex items-center justify-between">
                            <div className="flex-1">
                              <p className="font-medium">{request.user?.name}</p>
                              <p className="text-sm text-muted-foreground">
                                {request.currentStatus} → {request.requestedStatus}
                              </p>
                              <p className="text-xs text-muted-foreground mt-1">
                                Requested by: {request.requestedBy?.name} • {new Date(request.createdAt).toLocaleDateString()}
                              </p>
                              {request.reason && (
                                <p className="text-xs text-muted-foreground mt-1">Reason: {request.reason}</p>
                              )}
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={() => handleApproveRequest(request._id)}
                                className="bg-green-600 hover:bg-green-700"
                              >
                                <Check className="h-4 w-4 mr-1" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => {
                                  const reason = prompt('Rejection reason:');
                                  if (reason) handleRejectRequest(request._id, reason);
                                }}
                              >
                                <X className="h-4 w-4 mr-1" />
                                Reject
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Role Permissions Info */}
                  <div className="mt-8 p-6 bg-muted/20 rounded-2xl border border-border/50 backdrop-blur-sm">
                    <h4 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                      <Shield className="h-5 w-5 text-primary" />
                      Role Permissions
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <Badge className="bg-red-100 text-red-800 border-red-200 mt-0.5">Root</Badge>
                          <p className="text-muted-foreground">Full system access, can create and manage all user types</p>
                        </div>
                        <div className="flex items-start gap-3">
                          <Badge className="bg-purple-100 text-purple-800 border-purple-200 mt-0.5">Super Admin</Badge>
                          <p className="text-muted-foreground">Extended administrative access, can manage Admins and Normal users</p>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <Badge className="bg-blue-100 text-blue-800 border-blue-200 mt-0.5">Admin</Badge>
                          <p className="text-muted-foreground">Administrative access to manage system content and Normal users</p>
                        </div>
                        <div className="flex items-start gap-3">
                          <Badge className="bg-green-100 text-green-800 border-green-200 mt-0.5">Normal</Badge>
                          <p className="text-muted-foreground">Standard access to perform day-to-day operations</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>
                
                {hasPermission('roles.view') && (
                  <TabsContent value="roles">
                    <UnifiedRoleManagement isLoading={loading} />
                  </TabsContent>
                )}
              </Tabs>
      </div>
    </RoleGuard>
  );
};

export default UserManagement;
