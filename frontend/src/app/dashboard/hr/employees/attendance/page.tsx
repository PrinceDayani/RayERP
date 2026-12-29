"use client";

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useSocket } from '@/hooks/useSocket';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Clock, 
  Users, 
  CheckCircle, 
  XCircle, 
  Plus,
  ArrowLeft,
  BarChart3,
  Camera,
  MapPin,
  Loader2
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import Link from 'next/link';
import attendanceAPI, { TodayStats, PendingAttendance, AttendanceLocation } from '@/lib/api/hr/attendanceAPI';
import { unwrapResponse } from '@/lib/api/unwrap';
import { getBrowserPosition } from '@/lib/utils';
import employeeAPI from '@/lib/api/hr/employeesAPI';
import { getProjectsMinimal } from '@/lib/api/projectsAPI';
import { organizationAPI } from '@/lib/api/organizationAPI';
import AttendanceDashboard from '@/components/hr/employee/AttendanceDashboard';
import AttendanceHistory from '@/components/hr/attendance/AttendanceHistory';
import AttendancePhotoGallery from '@/components/hr/attendance/AttendancePhotoGallery';
import { format } from 'date-fns';

interface AttendanceRecord {
  _id: string;
  employee: {
    _id: string;
    firstName: string;
    lastName: string;
    employeeId: string;
    department: string;
  };
  date: string;
  checkIn: string;
  checkOut?: string;
  breakTime: number;
  totalHours: number;
  status: 'present' | 'absent' | 'late' | 'half-day';
  notes?: string;
}

interface Employee {
  _id: string;
  firstName: string;
  lastName: string;
  employeeId: string;
  // The linked User id; marks on one's own record must carry a location.
  user?: string;
}

const AttendanceManagement = () => {
  const { user, isAuthenticated } = useAuth();
  const socket = useSocket();
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [selectedEmployee, setSelectedEmployee] = useState('all');
  const [isMarkAttendanceOpen, setIsMarkAttendanceOpen] = useState(false);
  // Manual entries default to the organisation's general timings.
  const [officeHours, setOfficeHours] = useState({ checkIn: '', checkOut: '' });
  const [attendanceForm, setAttendanceForm] = useState({
    employee: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    status: 'present',
    checkIn: '',
    checkOut: '',
    notes: '',
    project: ''
  });
  const [projectOptions, setProjectOptions] = useState<{ _id: string; name: string; jobNumber?: string }[]>([]);
  const [stats, setStats] = useState({
    totalDays: 0,
    presentDays: 0,
    lateDays: 0,
    halfDays: 0,
    totalHours: 0,
    averageHours: 0
  });
  const [pending, setPending] = useState<PendingAttendance[]>([]);
  // False once /attendance/pending answers 403: the caller reviews nobody's attendance.
  const [canReview, setCanReview] = useState(true);
  const [marking, setMarking] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<PendingAttendance | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [photo, setPhoto] = useState<{ url: string; title: string } | null>(null);
  const [photoLoading, setPhotoLoading] = useState<string | null>(null);
  const [todayStats, setTodayStats] = useState<TodayStats>({
    totalEmployees: 0,
    presentToday: 0,
    lateArrivals: 0,
    totalHours: 0,
    avgHours: 0,
    attendanceRecords: []
  });

  useEffect(() => {
    if (isAuthenticated) {
      fetchEmployees();
      fetchAttendance();
      fetchStats();
      fetchTodayStats();
    }
  }, [isAuthenticated, selectedDate, selectedEmployee]);

  useEffect(() => {
    if (isAuthenticated) fetchPending();
  }, [isAuthenticated]);

  // Object URLs of viewed photos are released when the dialog closes.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  useEffect(() => {
    if (!isAuthenticated) return;
    organizationAPI.listSchedules()
      .then(({ general }) => {
        const hours = { checkIn: general.startTime, checkOut: general.endTime };
        setOfficeHours(hours);
        setAttendanceForm(form => ({ ...form, checkIn: form.checkIn || hours.checkIn, checkOut: form.checkOut || hours.checkOut }));
      })
      // Without general timings the times start empty for the user to fill in.
      .catch(() => undefined);
  }, [isAuthenticated]);

  // Projects a day can be booked against, loaded once.
  useEffect(() => {
    if (!isAuthenticated) return;
    getProjectsMinimal()
      .then((projects: any[]) => setProjectOptions(projects || []))
      .catch(() => setProjectOptions([]));
  }, [isAuthenticated]);

  // Real-time updates every 30 seconds
  useEffect(() => {
    if (!isAuthenticated) return;
    
    const interval = setInterval(() => {
      refreshData();
    }, 30000);
    
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  // Socket event listeners for real-time updates
  useEffect(() => {
    if (!isAuthenticated || !socket) return;

    // Listen for attendance events
    const handleAttendanceUpdate = () => {
      fetchTodayStats();
      fetchAttendance();
    };

    socket.on('attendance:checkin', handleAttendanceUpdate);
    socket.on('attendance:checkout', handleAttendanceUpdate);
    socket.on('attendance:marked', handleAttendanceUpdate);
    socket.on('attendance:updated', handleAttendanceUpdate);

    return () => {
      socket.off('attendance:checkin', handleAttendanceUpdate);
      socket.off('attendance:checkout', handleAttendanceUpdate);
      socket.off('attendance:marked', handleAttendanceUpdate);
      socket.off('attendance:updated', handleAttendanceUpdate);
    };
  }, [isAuthenticated, socket]);

  const refreshData = async () => {
    setLoading(true);
    try {
      await Promise.all([fetchAttendance(), fetchStats(), fetchTodayStats()]);
    } catch (error) {
      console.error('Error refreshing data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTodayStats = async () => {
    try {
      const data = await attendanceAPI.getTodayStats();
      setTodayStats(data);
    } catch (error: any) {
      console.error('Error fetching today stats:', error);
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to fetch today's stats",
        variant: "destructive"
      });
    }
  };

  const fetchEmployees = async () => {
    try {
      const data = unwrapResponse(await employeeAPI.getAll({ status: 'active', limit: 200 }));
      setEmployees(Array.isArray(data) ? data : []);
    } catch (error: any) {
      console.error('Error fetching employees:', error);
      setEmployees([]);
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to fetch employees",
        variant: "destructive"
      });
    }
  };

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      const params: any = {};
      
      // For today's attendance, use current date
      const today = new Date();
      const todayStr = format(today, 'yyyy-MM-dd');
      
      if (selectedDate) {
        params.startDate = selectedDate;
        params.endDate = selectedDate;
      } else {
        // Default to today if no date selected
        params.startDate = todayStr;
        params.endDate = todayStr;
      }
      
      if (selectedEmployee && selectedEmployee !== 'all') {
        params.employee = selectedEmployee;
      }
      
      const data = await attendanceAPI.getAll(params);
      const attendanceData = Array.isArray(data) ? data : [];
      setAttendance(attendanceData);
      
      // Calculate today's real-time stats
      calculateTodayStats(attendanceData);
    } catch (error: any) {
      console.error('Error fetching attendance:', error);
      setAttendance([]);
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to fetch attendance records",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const calculateTodayStats = (attendanceData: AttendanceRecord[]) => {
    // This function is now replaced by fetchTodayStats from the backend
    fetchTodayStats();
  };

  const fetchStats = async () => {
    try {
      const currentDate = new Date();
      const params = {
        employeeId: selectedEmployee && selectedEmployee !== 'all' ? selectedEmployee : undefined,
        month: (currentDate.getMonth() + 1).toString(),
        year: currentDate.getFullYear().toString()
      };
      
      const data = await attendanceAPI.getStats(params);
      setStats(data || {
        totalDays: 0,
        presentDays: 0,
        lateDays: 0,
        halfDays: 0,
        totalHours: 0,
        averageHours: 0
      });
    } catch (error: any) {
      console.error('Error fetching stats:', error);
      setStats({
        totalDays: 0,
        presentDays: 0,
        lateDays: 0,
        halfDays: 0,
        totalHours: 0,
        averageHours: 0
      });
    }
  };

  const fetchPending = async () => {
    try {
      const { data } = await attendanceAPI.getPending();
      setPending(data);
      setCanReview(true);
    } catch (error: any) {
      if (error.response?.status === 403) {
        setCanReview(false);
        setPending([]);
        return;
      }
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to fetch pending attendance",
        variant: "destructive"
      });
    }
  };

  // Marking one's own attendance needs the browser's location; marking someone else does not.
  const isOwnEmployee = (employeeId: string) =>
    !!user?._id && employees.some(e => e._id === employeeId && e.user === user._id);

  const markWithLocation = async (employeeId: string, kind: 'in' | 'out') => {
    setMarking(employeeId);
    try {
      const location = isOwnEmployee(employeeId) ? await getBrowserPosition() : undefined;
      const result = kind === 'in'
        ? await attendanceAPI.checkIn(employeeId, location)
        : await attendanceAPI.checkOut(employeeId, location);
      toast({
        title: "Success",
        description: result?.message || (kind === 'in' ? "Check-in recorded" : "Check-out recorded")
      });
      await Promise.all([fetchAttendance(), fetchStats(), fetchTodayStats(), fetchPending()]);
    } catch (error: any) {
      toast({
        title: kind === 'in' ? "Check-in failed" : "Check-out failed",
        description: error.response?.data?.message || error.message || (kind === 'in' ? "Failed to check in" : "Failed to check out"),
        variant: "destructive"
      });
    } finally {
      setMarking(null);
    }
  };

  const handleCheckIn = (employeeId: string) => markWithLocation(employeeId, 'in');

  const handleCheckOut = (employeeId: string) => markWithLocation(employeeId, 'out');

  const handleReview = async (record: PendingAttendance, action: 'approve' | 'reject', reason?: string) => {
    setReviewing(record._id);
    try {
      const result = await attendanceAPI.approve(record._id, action, reason);
      toast({ title: "Success", description: result?.message || `Attendance ${action === 'approve' ? 'approved' : 'rejected'}` });
      setRejecting(null);
      setRejectionReason('');
      await Promise.all([fetchPending(), fetchAttendance(), fetchTodayStats()]);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to process attendance request",
        variant: "destructive"
      });
    } finally {
      setReviewing(null);
    }
  };

  const showPhoto = async (record: PendingAttendance, kind: 'checkin' | 'checkout') => {
    const key = `${record._id}-${kind}`;
    setPhotoLoading(key);
    try {
      const blob = await attendanceAPI.getPhoto(record._id, kind);
      const name = record.employee ? `${record.employee.firstName} ${record.employee.lastName}` : 'Employee';
      setPhoto({ url: URL.createObjectURL(blob), title: `${name}: ${kind === 'checkin' ? 'check-in' : 'check-out'} photo` });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.status === 404 ? "Photo not found" : "Failed to load photo",
        variant: "destructive"
      });
    } finally {
      setPhotoLoading(null);
    }
  };

  const formatDistance = (meters: number) =>
    meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;

  const renderFix = (label: string, fix?: AttendanceLocation) => {
    if (!fix) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <MapPin className="h-3 w-3" />
        <span>{label}</span>
        {typeof fix.distanceMeters === 'number' && (
          <span>{formatDistance(fix.distanceMeters)} from work location</span>
        )}
        {typeof fix.accuracy === 'number' && <span>(accuracy {Math.round(fix.accuracy)} m)</span>}
        {fix.outsideGeofence && <Badge variant="destructive">Outside work location</Badge>}
        {fix.isMocked && <Badge variant="destructive">Mock location</Badge>}
      </div>
    );
  };

  const handleMarkAttendance = async () => {
    try {
      const data = {
        employee: attendanceForm.employee,
        date: attendanceForm.date,
        status: attendanceForm.status,
        checkIn: new Date(`${attendanceForm.date}T${attendanceForm.checkIn}:00`).toISOString(),
        checkOut: attendanceForm.checkOut ? new Date(`${attendanceForm.date}T${attendanceForm.checkOut}:00`).toISOString() : undefined,
        notes: attendanceForm.notes,
        project: attendanceForm.project || undefined
      };
      
      await attendanceAPI.markAttendance(data);
      toast({
        title: "Success",
        description: "Attendance marked successfully"
      });
      setIsMarkAttendanceOpen(false);
      setAttendanceForm({
        employee: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        status: 'present',
        checkIn: officeHours.checkIn,
        checkOut: officeHours.checkOut,
        notes: '',
        project: ''
      });
      await Promise.all([fetchAttendance(), fetchStats(), fetchTodayStats()]);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to mark attendance",
        variant: "destructive"
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'present': return 'bg-green-100 text-green-800';
      case 'late': return 'bg-yellow-100 text-yellow-800';
      case 'half-day': return 'bg-blue-100 text-blue-800';
      case 'absent': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (!isAuthenticated) {
    return (
        <div className="flex h-screen items-center justify-center">
          <Card>
            <CardContent className="pt-6 text-center">
              <h2 className="text-xl font-semibold mb-2">Access Required</h2>
              <p className="text-muted-foreground mb-4">Please log in to access Attendance Management</p>
            </CardContent>
          </Card>
        </div>
    );
  }

  return (
      <div className="flex-1 space-y-6 p-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/hr/employees">
              <Button variant="outline" size="sm">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div>
              <h1 className="text-3xl font-bold">Attendance Management</h1>
              <p className="text-muted-foreground">Track and manage employee attendance</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1 bg-green-50 border border-green-200 rounded-lg">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-sm text-green-700 font-medium">Live Updates</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Last updated: {new Date().toLocaleTimeString()}
            </p>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Present Today</p>
                  <p className="text-2xl font-bold">{todayStats.presentToday}</p>
                  <p className="text-xs text-muted-foreground">of {todayStats.totalEmployees} employees</p>
                </div>
                <CheckCircle className="h-8 w-8 text-green-600" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Late Arrivals</p>
                  <p className="text-2xl font-bold">{todayStats.lateArrivals}</p>
                  <p className="text-xs text-muted-foreground">today</p>
                </div>
                <Clock className="h-8 w-8 text-yellow-600" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Hours</p>
                  <p className="text-2xl font-bold">{todayStats.totalHours.toFixed(1)}</p>
                  <p className="text-xs text-muted-foreground">today</p>
                </div>
                <BarChart3 className="h-8 w-8 text-blue-600" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Avg Hours/Day</p>
                  <p className="text-2xl font-bold">{todayStats.avgHours.toFixed(1)}</p>
                  <p className="text-xs text-muted-foreground">today</p>
                </div>
                <Users className="h-8 w-8 text-purple-600" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Content */}
        <Tabs defaultValue="today" className="space-y-6">
          <TabsList>
            <TabsTrigger value="today">Today's Attendance</TabsTrigger>
            <TabsTrigger value="records">Attendance Records</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger value="photos">Photos</TabsTrigger>
            <TabsTrigger value="checkin">Quick Check-in/out</TabsTrigger>
            {canReview && (
              <TabsTrigger value="pending">
                Pending Approval{pending.length > 0 ? ` (${pending.length})` : ''}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="today">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>Today's Attendance</CardTitle>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={refreshData}>
                      Refresh
                    </Button>
                    <Button onClick={() => setIsMarkAttendanceOpen(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      Mark Attendance
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {attendance.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>No attendance records for today</p>
                    </div>
                  ) : (
                    attendance.map((record) => (
                      <div key={record._id} className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex-1">
                          <h3 className="font-medium">
                            {record.employee.firstName} {record.employee.lastName}
                          </h3>
                          <p className="text-sm text-muted-foreground">{record.employee.employeeId}</p>
                          <div className="flex items-center gap-4 mt-2 text-sm">
                            <span>Check-in: {new Date(record.checkIn).toLocaleTimeString()}</span>
                            {record.checkOut ? (
                              <span>Check-out: {new Date(record.checkOut).toLocaleTimeString()}</span>
                            ) : (
                              <span className="text-green-600 font-medium">Currently Present</span>
                            )}
                            <span>Hours: {record.totalHours.toFixed(1)}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <Badge className={getStatusColor(record.status)}>
                            {record.status}
                          </Badge>
                          {!record.checkOut && (
                            <p className="text-xs text-green-600 mt-1">Active</p>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="records">
            <AttendanceDashboard
              attendanceData={attendance}
              employees={employees}
              onRefresh={refreshData}
              onMarkAttendance={handleMarkAttendance}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
            />
          </TabsContent>

          <TabsContent value="history">
            <AttendanceHistory employees={employees} statusColor={getStatusColor} />
          </TabsContent>

          <TabsContent value="photos">
            <AttendancePhotoGallery employees={employees} canCheck={canReview} />
          </TabsContent>

          <TabsContent value="checkin">
            <Card>
              <CardHeader>
                <CardTitle>Quick Check-in/Check-out</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {employees.map((employee) => {
                    const todayAttendance = attendance.find(
                      a => a.employee._id === employee._id && 
                      new Date(a.date).toDateString() === new Date().toDateString()
                    );
                    
                    return (
                      <div key={employee._id} className="border rounded-lg p-4">
                        <h3 className="font-medium">{employee.firstName} {employee.lastName}</h3>
                        <p className="text-sm text-muted-foreground mb-3">{employee.employeeId}</p>
                        
                        {!todayAttendance ? (
                          <Button 
                            className="w-full" 
                            disabled={marking === employee._id}
                            onClick={() => handleCheckIn(employee._id)}
                          >
                            {marking === employee._id
                              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              : <CheckCircle className="h-4 w-4 mr-2" />}
                            Check In
                          </Button>
                        ) : !todayAttendance.checkOut ? (
                          <div className="space-y-2">
                            <Badge className={getStatusColor(todayAttendance.status)}>
                              {todayAttendance.status} - Checked In
                            </Badge>
                            <p className="text-sm text-muted-foreground">
                              In: {new Date(todayAttendance.checkIn).toLocaleTimeString()}
                            </p>
                            <Button 
                              variant="outline" 
                              className="w-full"
                              disabled={marking === employee._id}
                              onClick={() => handleCheckOut(employee._id)}
                            >
                              {marking === employee._id
                                ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                : <XCircle className="h-4 w-4 mr-2" />}
                              Check Out
                            </Button>
                          </div>
                        ) : (
                          <div className="text-center space-y-2">
                            <Badge className={getStatusColor(todayAttendance.status)}>
                              {todayAttendance.status} - Complete
                            </Badge>
                            <p className="text-sm text-muted-foreground">
                              In: {new Date(todayAttendance.checkIn).toLocaleTimeString()}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Out: {new Date(todayAttendance.checkOut).toLocaleTimeString()}
                            </p>
                            <p className="text-sm font-medium">
                              {todayAttendance.totalHours.toFixed(1)} hours
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                  Checking yourself in or out asks the browser for your location. Marking someone else does not.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {canReview && (
            <TabsContent value="pending">
              <Card>
                <CardHeader>
                  <div className="flex justify-between items-center">
                    <CardTitle>Pending Check-ins and Check-outs</CardTitle>
                    <Button variant="outline" onClick={fetchPending}>Refresh</Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {pending.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <CheckCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>Nothing waiting for approval</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pending.map((record) => (
                        <div key={record._id} className="flex flex-col gap-3 p-4 border rounded-lg md:flex-row md:items-start md:justify-between">
                          <div className="flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-medium">
                                {record.employee ? `${record.employee.firstName} ${record.employee.lastName}` : 'Unknown employee'}
                              </h3>
                              {record.employee?.employeeId && (
                                <span className="text-sm text-muted-foreground">{record.employee.employeeId}</span>
                              )}
                              <Badge className={getStatusColor(record.status)}>{record.status}</Badge>
                              {record.capturedOffline && <Badge variant="secondary">Recorded offline</Badge>}
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-sm">
                              <span>{format(new Date(record.date), 'dd MMM yyyy')}</span>
                              <span>In: {new Date(record.checkIn).toLocaleTimeString()}</span>
                              {record.checkOut && <span>Out: {new Date(record.checkOut).toLocaleTimeString()}</span>}
                            </div>
                            {renderFix('Check-in', record.checkInLocation)}
                            {renderFix('Check-out', record.checkOutLocation)}
                            {record.notes && <p className="text-xs text-muted-foreground">{record.notes}</p>}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {record.checkInPhoto && (
                              <Button size="sm" variant="outline" disabled={photoLoading === `${record._id}-checkin`} onClick={() => showPhoto(record, 'checkin')}>
                                <Camera className="h-4 w-4 mr-1" />
                                Photo{record.checkOutPhoto ? ' (in)' : ''}
                              </Button>
                            )}
                            {record.checkOutPhoto && (
                              <Button size="sm" variant="outline" disabled={photoLoading === `${record._id}-checkout`} onClick={() => showPhoto(record, 'checkout')}>
                                <Camera className="h-4 w-4 mr-1" />
                                Photo{record.checkInPhoto ? ' (out)' : ''}
                              </Button>
                            )}
                            <Button size="sm" disabled={reviewing === record._id} onClick={() => handleReview(record, 'approve')}>
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Approve
                            </Button>
                            <Button size="sm" variant="destructive" disabled={reviewing === record._id} onClick={() => { setRejecting(record); setRejectionReason(''); }}>
                              <XCircle className="h-4 w-4 mr-1" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>

        <Dialog open={!!photo} onOpenChange={(open) => { if (!open) setPhoto(null); }}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>{photo?.title}</DialogTitle>
            </DialogHeader>
            {photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo.url} alt={photo.title} className="max-h-[70vh] w-full rounded-md object-contain" />
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!rejecting} onOpenChange={(open) => { if (!open) setRejecting(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject attendance</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <Label>Reason</Label>
              <Input
                value={rejectionReason}
                maxLength={500}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Shown to the employee"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={!rejecting || reviewing === rejecting._id}
                onClick={() => rejecting && handleReview(rejecting, 'reject', rejectionReason.trim() || undefined)}
              >
                Reject
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Mark Attendance Dialog */}
        <Dialog open={isMarkAttendanceOpen} onOpenChange={setIsMarkAttendanceOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Mark Attendance</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Employee</Label>
                <Select value={attendanceForm.employee} onValueChange={(value) => setAttendanceForm({...attendanceForm, employee: value})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select employee" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((emp) => (
                      <SelectItem key={emp._id} value={emp._id}>
                        {`${emp.firstName} ${emp.lastName}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Date</Label>
                <Input 
                  type="date" 
                  value={attendanceForm.date}
                  onChange={(e) => setAttendanceForm({...attendanceForm, date: e.target.value})}
                />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={attendanceForm.status} onValueChange={(value) => setAttendanceForm({...attendanceForm, status: value})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="present">Present</SelectItem>
                    <SelectItem value="late">Late</SelectItem>
                    <SelectItem value="half-day">Half Day</SelectItem>
                    <SelectItem value="absent">Absent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Check-in Time</Label>
                  <Input 
                    type="time" 
                    value={attendanceForm.checkIn}
                    onChange={(e) => setAttendanceForm({...attendanceForm, checkIn: e.target.value})}
                  />
                </div>
                <div>
                  <Label>Check-out Time</Label>
                  <Input 
                    type="time" 
                    value={attendanceForm.checkOut}
                    onChange={(e) => setAttendanceForm({...attendanceForm, checkOut: e.target.value})}
                  />
                </div>
              </div>
              <div>
                <Label>Project</Label>
                <Select
                  value={attendanceForm.project || 'none'}
                  onValueChange={(value) => setAttendanceForm({...attendanceForm, project: value === 'none' ? '' : value})}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Not booked to a project" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not booked to a project</SelectItem>
                    {projectOptions.map((project) => (
                      <SelectItem key={project._id} value={project._id}>
                        {project.jobNumber ? `${project.jobNumber} — ${project.name}` : project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Site attendance booked to a project counts toward its actual man-hours.
                </p>
              </div>
              <div>
                <Label>Notes</Label>
                <Input 
                  value={attendanceForm.notes}
                  onChange={(e) => setAttendanceForm({...attendanceForm, notes: e.target.value})}
                  placeholder="Optional notes"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsMarkAttendanceOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleMarkAttendance}>
                Mark Attendance
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
  );
};

export default AttendanceManagement;
