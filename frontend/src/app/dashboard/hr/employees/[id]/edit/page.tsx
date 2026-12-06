"use client";

import React, { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Save } from 'lucide-react';
import Link from 'next/link';
import { employeesAPI } from '@/lib/api';
import { toast } from '@/components/ui/use-toast';
import { departmentApi } from '@/lib/api/hr/departments';
import { EMPLOYMENT_CATEGORIES } from '@/lib/api/hr/employeesAPI';
import { useAuth } from '@/contexts/AuthContext';
import { LocationDatalist } from '@/components/organization/LocationDatalist';

const TIER_LABELS: Record<string, string> = {
  management: 'Management',
  team_leader: 'Team leader',
  team_member: 'Team member (site)',
  office: 'Office',
};

type ManagerOption = { _id: string; firstName: string; lastName: string; tier?: string };

const idOf = (ref: unknown): string =>
  ref && typeof ref === 'object' ? String((ref as { _id?: unknown })._id ?? '') : ref ? String(ref) : '';

export default function EditEmployeePage() {
  const router = useRouter();
  const params = useParams();
  const employeeId = params?.id as string;
  const { hasPermission } = useAuth();
  const canViewBank = hasPermission('employees.view_bank_details');
  const canEditBank = hasPermission('employees.edit_bank_details');
  const [loading, setLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(true);
  const [departments, setDepartments] = useState<Array<{ _id: string; name: string }>>([]);
  const [leaders, setLeaders] = useState<ManagerOption[]>([]);
  const [currentManager, setCurrentManager] = useState<ManagerOption | null>(null);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    alternatePhone: '',
    department: '',
    departments: [] as string[],
    position: '',
    salary: '',
    hireDate: '',
    status: 'active',
    tier: '',
    manager: '',
    workLocation: '',
    projectAssignment: '',
    reportingAuthority: '',
    qualification: '',
    employmentCategory: '',
    dateOfBirth: '',
    dateOfRelieving: '',
    bankDetails: {
      accountNumber: '',
      bankName: '',
      ifscCode: ''
    },
    statutory: {
      uanNumber: ''
    },
    address: {
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: ''
    },
    emergencyContact: {
      name: '',
      relationship: '',
      phone: ''
    },
    skills: ''
  });

  useEffect(() => {
    fetchDepartments();
    fetchLeaders();
    if (employeeId) {
      fetchEmployee();
    }
  }, [employeeId]);

  const fetchDepartments = async () => {
    try {
      const response = await departmentApi.getAll();
      setDepartments(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching departments:', error);
      setDepartments([]); // Ensure departments is always an array
    }
  };

  const fetchLeaders = async () => {
    try {
      const response = await employeesAPI.getAll({ tier: 'management,team_leader', status: 'active', limit: 200 });
      setLeaders(Array.isArray(response?.data) ? response.data : []);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to load team leaders and management",
        variant: "destructive",
      });
    }
  };

  const fetchEmployee = async () => {
    try {
      setFetchLoading(true);
      const employee = await employeesAPI.getEmployee(employeeId);
      setCurrentManager(employee.manager && typeof employee.manager === 'object' ? employee.manager : null);
      
      setFormData({
        firstName: employee.firstName || '',
        lastName: employee.lastName || '',
        email: employee.email || '',
        phone: employee.phone || '',
        alternatePhone: employee.alternatePhone || '',
        department: employee.department || '',
        departments: employee.departments || [],
        position: employee.position || '',
        salary: employee.salary?.toString() || '',
        hireDate: employee.hireDate ? new Date(employee.hireDate).toISOString().split('T')[0] : '',
        status: employee.status || 'active',
        tier: employee.tier || '',
        manager: idOf(employee.manager),
        workLocation: employee.workLocation || '',
        projectAssignment: employee.projectAssignment || '',
        reportingAuthority: employee.reportingAuthority || '',
        qualification: employee.qualification || '',
        employmentCategory: employee.employmentCategory || '',
        dateOfBirth: employee.dateOfBirth ? new Date(employee.dateOfBirth).toISOString().split('T')[0] : '',
        dateOfRelieving: employee.dateOfRelieving ? new Date(employee.dateOfRelieving).toISOString().split('T')[0] : '',
        // Absent from the response unless the viewer holds employees.view_bank_details
        bankDetails: {
          accountNumber: employee.bankDetails?.accountNumber || '',
          bankName: employee.bankDetails?.bankName || '',
          ifscCode: employee.bankDetails?.ifscCode || ''
        },
        statutory: {
          uanNumber: employee.statutory?.uanNumber || ''
        },
        address: {
          street: employee.address?.street || '',
          city: employee.address?.city || '',
          state: employee.address?.state || '',
          zipCode: employee.address?.zipCode || '',
          country: employee.address?.country || ''
        },
        emergencyContact: {
          name: employee.emergencyContact?.name || '',
          relationship: employee.emergencyContact?.relationship || '',
          phone: employee.emergencyContact?.phone || ''
        },
        skills: employee.skills?.join(', ') || ''
      });
    } catch (error: any) {
      console.error('Error fetching employee:', error);
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to fetch employee details",
        variant: "destructive",
      });
    } finally {
      setFetchLoading(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    if (field.includes('.')) {
      const [parent, child] = field.split('.');
      setFormData(prev => ({
        ...prev,
        [parent]: {
          ...prev[parent as keyof typeof prev] as any,
          [child]: value
        }
      }));
    } else {
      setFormData(prev => ({ ...prev, [field]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const submitData: Record<string, any> = {
        ...formData,
        skills: formData.skills.split(',').map(skill => skill.trim()).filter(Boolean),
        // Empty clears the reporting line
        tier: formData.tier || null,
        manager: formData.manager || null
      };

      // Salary only travels when it holds a real figure. parseFloat('') is NaN,
      // which serialises to null and would wipe the stored value, and the mere
      // presence of the key trips the employees.edit_salary gate server-side.
      const salary = parseFloat(formData.salary);
      if (Number.isFinite(salary)) {
        submitData.salary = salary;
      } else {
        delete submitData.salary;
      }

      // Blank optional fields are omitted rather than stored as empty strings,
      // so an unset date never reaches Mongoose as ''.
      for (const key of ['workLocation', 'projectAssignment', 'reportingAuthority',
        'qualification', 'employmentCategory', 'dateOfBirth', 'dateOfRelieving', 'alternatePhone']) {
        if (!submitData[key]) delete submitData[key];
      }
      // Never echo back banking fields the viewer could not load — the server
      // strips them without employees.view_bank_details, and sending the blanks
      // would either trip the permission gate or wipe stored values.
      if (!canEditBank) {
        delete submitData.bankDetails;
        delete submitData.statutory;
      } else {
        for (const group of ['bankDetails', 'statutory']) {
          const values = Object.values(submitData[group] as Record<string, string>).filter(Boolean);
          if (!values.length) delete submitData[group];
        }
      }

      await employeesAPI.updateEmployee(employeeId, submitData);
      
      toast({
        title: "Success",
        description: "Employee updated successfully",
      });
      
      router.push('/dashboard/hr/employees');
    } catch (error: any) {
      console.error('Error updating employee:', error);
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to update employee",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (fetchLoading) {
    return (
        <div className="p-6 space-y-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/hr/employees">
              <Button variant="outline" size="sm">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div>
              <Skeleton className="h-9 w-64" />
              <Skeleton className="h-5 w-48 mt-2" />
            </div>
          </div>

          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[...Array(8)].map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
    );
  }

  const managerOptions = [
    ...(currentManager && !leaders.some(l => l._id === currentManager._id) ? [currentManager] : []),
    ...leaders,
  ].filter(m => m._id !== employeeId);

  return (
      <div className="p-6 space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/hr/employees">
            <Button variant="outline" size="sm">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold">Edit Employee</h1>
            <p className="text-gray-600">Update employee information</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    value={formData.firstName}
                    onChange={(e) => handleInputChange('firstName', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    value={formData.lastName}
                    onChange={(e) => handleInputChange('lastName', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    value={formData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="alternatePhone">Alternate Phone</Label>
                  <Input
                    id="alternatePhone"
                    value={formData.alternatePhone}
                    onChange={(e) => handleInputChange('alternatePhone', e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Employment Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Label htmlFor="departments">Departments (Optional - Select multiple if overseeing multiple departments)</Label>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2 mb-2">
                      {formData.departments.map((dept, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded text-sm">
                          {dept}
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({
                              ...prev,
                              departments: prev.departments.filter((_, i) => i !== idx)
                            }))}
                            className="hover:text-red-600"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <Select onValueChange={(value) => {
                      if (!formData.departments.includes(value)) {
                        setFormData(prev => ({
                          ...prev,
                          departments: [...prev.departments, value]
                        }));
                      }
                    }}>
                      <SelectTrigger>
                        <SelectValue placeholder="Add department" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.isArray(departments) && departments.filter(dept => !formData.departments.includes(dept.name)).map((dept) => (
                          <SelectItem key={dept._id} value={dept.name}>
                            {dept.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="position">Position</Label>
                  <Input
                    id="position"
                    value={formData.position}
                    onChange={(e) => handleInputChange('position', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="salary">Salary</Label>
                  <Input
                    id="salary"
                    type="number"
                    value={formData.salary}
                    onChange={(e) => handleInputChange('salary', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="hireDate">Hire Date</Label>
                  <Input
                    id="hireDate"
                    type="date"
                    value={formData.hireDate}
                    onChange={(e) => handleInputChange('hireDate', e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="status">Status</Label>
                  <Select onValueChange={(value) => handleInputChange('status', value)} value={formData.status}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="terminated">Terminated</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="skills">Skills (comma-separated)</Label>
                  <Input
                    id="skills"
                    value={formData.skills}
                    onChange={(e) => handleInputChange('skills', e.target.value)}
                    placeholder="JavaScript, React, Node.js"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Posting &amp; HR Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="workLocation">Work Location</Label>
                  <Input
                    id="workLocation"
                    list="org-locations"
                    value={formData.workLocation}
                    onChange={(e) => handleInputChange('workLocation', e.target.value)}
                    placeholder="e.g. Ahmedabad Office"
                  />
                  <LocationDatalist id="org-locations" />
                </div>
                <div>
                  <Label htmlFor="projectAssignment">Project / Posting</Label>
                  <Input
                    id="projectAssignment"
                    value={formData.projectAssignment}
                    onChange={(e) => handleInputChange('projectAssignment', e.target.value)}
                    placeholder="e.g. VMC Water Supply Project"
                  />
                </div>
                <div>
                  <Label htmlFor="reportingAuthority">Reporting Authority</Label>
                  <Input
                    id="reportingAuthority"
                    value={formData.reportingAuthority}
                    onChange={(e) => handleInputChange('reportingAuthority', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="qualification">Qualification</Label>
                  <Input
                    id="qualification"
                    value={formData.qualification}
                    onChange={(e) => handleInputChange('qualification', e.target.value)}
                    placeholder="e.g. BE Civil"
                  />
                </div>
                <div>
                  <Label htmlFor="employmentCategory">Employment Type</Label>
                  <Select
                    value={formData.employmentCategory}
                    onValueChange={(value) => handleInputChange('employmentCategory', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {EMPLOYMENT_CATEGORIES.map((category) => (
                        <SelectItem key={category} value={category}>{category}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="dateOfBirth">Date of Birth</Label>
                  <Input
                    id="dateOfBirth"
                    type="date"
                    value={formData.dateOfBirth}
                    onChange={(e) => handleInputChange('dateOfBirth', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="dateOfRelieving">Date of Relieving</Label>
                  <Input
                    id="dateOfRelieving"
                    type="date"
                    value={formData.dateOfRelieving}
                    onChange={(e) => handleInputChange('dateOfRelieving', e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {canViewBank && (
            <Card>
              <CardHeader>
                <CardTitle>Bank &amp; Statutory Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="bankName">Bank Name</Label>
                    <Input
                      id="bankName"
                      value={formData.bankDetails.bankName}
                      onChange={(e) => handleInputChange('bankDetails.bankName', e.target.value)}
                      disabled={!canEditBank}
                    />
                  </div>
                  <div>
                    <Label htmlFor="accountNumber">Account Number</Label>
                    <Input
                      id="accountNumber"
                      value={formData.bankDetails.accountNumber}
                      onChange={(e) => handleInputChange('bankDetails.accountNumber', e.target.value)}
                      disabled={!canEditBank}
                    />
                  </div>
                  <div>
                    <Label htmlFor="ifscCode">IFSC Code</Label>
                    <Input
                      id="ifscCode"
                      value={formData.bankDetails.ifscCode}
                      onChange={(e) => handleInputChange('bankDetails.ifscCode', e.target.value)}
                      disabled={!canEditBank}
                    />
                  </div>
                  <div>
                    <Label htmlFor="uanNumber">UAN Number</Label>
                    <Input
                      id="uanNumber"
                      value={formData.statutory.uanNumber}
                      onChange={(e) => handleInputChange('statutory.uanNumber', e.target.value)}
                      disabled={!canEditBank}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Reporting Line</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Team members report to a team leader; team leaders and office staff report to management.
                Attendance, leave and site approvals follow this line. Only office staff are marked late.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="tier">Tier</Label>
                  <Select
                    value={formData.tier || 'none'}
                    onValueChange={(value) => handleInputChange('tier', value === 'none' ? '' : value)}
                  >
                    <SelectTrigger id="tier">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      {Object.entries(TIER_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="manager">Reports to</Label>
                  <Select
                    value={formData.manager || 'none'}
                    onValueChange={(value) => handleInputChange('manager', value === 'none' ? '' : value)}
                  >
                    <SelectTrigger id="manager">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No one</SelectItem>
                      {managerOptions.map((m) => (
                        <SelectItem key={m._id} value={m._id}>
                          {`${m.firstName} ${m.lastName}`}{m.tier ? ` · ${TIER_LABELS[m.tier] ?? m.tier}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Address</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Label htmlFor="street">Street Address</Label>
                  <Input
                    id="street"
                    value={formData.address.street}
                    onChange={(e) => handleInputChange('address.street', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={formData.address.city}
                    onChange={(e) => handleInputChange('address.city', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="state">State</Label>
                  <Input
                    id="state"
                    value={formData.address.state}
                    onChange={(e) => handleInputChange('address.state', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="zipCode">Zip Code</Label>
                  <Input
                    id="zipCode"
                    value={formData.address.zipCode}
                    onChange={(e) => handleInputChange('address.zipCode', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="country">Country</Label>
                  <Input
                    id="country"
                    value={formData.address.country}
                    onChange={(e) => handleInputChange('address.country', e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Emergency Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="emergencyName">Name</Label>
                  <Input
                    id="emergencyName"
                    value={formData.emergencyContact.name}
                    onChange={(e) => handleInputChange('emergencyContact.name', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="relationship">Relationship</Label>
                  <Input
                    id="relationship"
                    value={formData.emergencyContact.relationship}
                    onChange={(e) => handleInputChange('emergencyContact.relationship', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="emergencyPhone">Phone</Label>
                  <Input
                    id="emergencyPhone"
                    value={formData.emergencyContact.phone}
                    onChange={(e) => handleInputChange('emergencyContact.phone', e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-4">
            <Link href="/dashboard/hr/employees">
              <Button variant="outline">Cancel</Button>
            </Link>
            <Button type="submit" disabled={loading}>
              <Save className="w-4 h-4 mr-2" />
              {loading ? 'Updating...' : 'Update Employee'}
            </Button>
          </div>
        </form>
      </div>
    
  );
}