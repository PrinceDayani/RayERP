'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SocketProvider, useSocketContext } from '@/contexts/socket/SocketContext';
import { getContacts, deleteContact, createContact, Contact, getContactStats, ContactStats, ContactFilterParams } from '@/lib/api/index';
import { SectionLoader } from '@/components/PageLoader';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Phone,
  Mail,
  Filter,
  Download,
  Upload,
  X,
  RefreshCw,
  Users,
  Building2,
  Tag,
  FileText,
  AlertTriangle,
  MapPin,
  TrendingUp,
  Briefcase,
  Star,
  ArrowRight,
  MoreVertical,
  SlidersHorizontal
} from 'lucide-react';

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";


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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Papa from 'papaparse';
import PageHeader from '@/components/PageHeader';
import StatCard, { StatChange } from '@/components/StatCard';
import { monthlyTotals } from '@/lib/utils/monthlyTotals';
import ContactsDiagnostic from '@/components/ContactsDiagnostic';

type FilterOptions = {
  tags: string[];
  company: string[];
  departments: Array<string | { _id: string; name: string }>;
  roles: string[];
  contactTypes: string[];
  priorities: string[];
  statuses: string[];
  industries: string[];
};

const CONTACT_TYPE_COLORS: Record<string, string> = {
  company: 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400',
  personal: 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400',
  vendor: 'bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-400',
  client: 'bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-400',
  partner: 'bg-pink-100 text-pink-800 dark:bg-pink-900/20 dark:text-pink-400',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400',
  medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400',
  high: 'bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-400',
  critical: 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-400',
};

const VISIBILITY_COLORS: Record<string, string> = {
  universal: 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400',
  departmental: 'bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-400',
  personal: 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-400',
};

export default function ContactsPage() {
  return (
    <SocketProvider>
      <ContactsView />
    </SocketProvider>
  );
}

function ContactsView() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    tags: [], company: [], departments: [], roles: [], contactTypes: [],
    priorities: [], statuses: [], industries: []
  });
  const [contactStats, setContactStats] = useState<ContactStats>({ total: 0, byType: [] });
  const [advancedFilters, setAdvancedFilters] = useState<ContactFilterParams>({});
  const [currentView, setCurrentView] = useState<'all' | 'company' | 'personal' | 'vendor' | 'client' | 'partner'>('all');
  const [activeFilters, setActiveFilters] = useState<{
    tags: string[],
    company: string[]
  }>({ tags: [], company: [] });
  const [contactToDelete, setContactToDelete] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [showBulkActions, setShowBulkActions] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { socket, isConnected } = useSocketContext();

  useEffect(() => {
    fetchContacts();
  }, []);

  // Real-time socket listeners with proper state updates
  useEffect(() => {
    if (!socket) return;

    const handleContactCreated = (newContact: Contact) => {
      setContacts(prev => {
        const exists = prev.some(c => c._id === newContact._id);
        return exists ? prev : [newContact, ...prev];
      });
      setAllContacts(prev => {
        const exists = prev.some(c => c._id === newContact._id);
        return exists ? prev : [newContact, ...prev];
      });
    };

    const handleContactUpdated = (updatedContact: Contact) => {
      setContacts(prev => {
        const exists = prev.some(c => c._id === updatedContact._id);
        if (exists) {
          return prev.map(c => c._id === updatedContact._id ? updatedContact : c);
        } else {
          // Contact became visible (e.g., changed to universal), add it
          return [updatedContact, ...prev];
        }
      });
      setAllContacts(prev => {
        const exists = prev.some(c => c._id === updatedContact._id);
        if (exists) {
          return prev.map(c => c._id === updatedContact._id ? updatedContact : c);
        } else {
          return [updatedContact, ...prev];
        }
      });
    };

    const handleContactDeleted = (contactId: string) => {
      setContacts(prev => prev.filter(c => c._id !== contactId));
      setAllContacts(prev => prev.filter(c => c._id !== contactId));
    };

    socket.on('contact:created', handleContactCreated);
    socket.on('contact:updated', handleContactUpdated);
    socket.on('contact:deleted', handleContactDeleted);

    return () => {
      socket.off('contact:created', handleContactCreated);
      socket.off('contact:updated', handleContactUpdated);
      socket.off('contact:deleted', handleContactDeleted);
    };
  }, [socket]);

  const fetchContacts = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const [contactsData, statsData] = await Promise.all([
        getContacts(),
        getContactStats()
      ]);

      setContacts(contactsData || []);
      setAllContacts(contactsData || []);
      setContactStats(statsData?.stats || { total: 0, byType: [] });

      // Set enhanced filter options with fallbacks
      setFilterOptions({
        tags: statsData?.filterOptions?.tags || [],
        company: statsData?.filterOptions?.companies || [],
        departments: statsData?.filterOptions?.departments || [],
        roles: statsData?.filterOptions?.roles || [],
        contactTypes: statsData?.filterOptions?.contactTypes || ['personal', 'company', 'vendor', 'client', 'partner'],
        priorities: statsData?.filterOptions?.priorities || ['low', 'medium', 'high', 'critical'],
        statuses: statsData?.filterOptions?.statuses || ['active', 'inactive', 'archived'],
        industries: statsData?.filterOptions?.industries || []
      });

    } catch (err: any) {
      console.error('Error fetching contacts:', err);

      // Provide more specific error messages
      if (err?.response?.status === 401) {
        setError('You are not authorized to view contacts. Please log in again.');
      } else if (err?.code === 'ERR_NETWORK' || err?.name === 'NetworkError') {
        setError('Network error. Please check your connection and server status.');
      } else {
        setError(err?.response?.data?.message || 'Failed to load contacts. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const refreshData = async () => {
    setIsRefreshing(true);
    await fetchContacts();
    setIsRefreshing(false);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    // Search is now handled by useEffect
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteContact(id);
      const updatedContacts = contacts.filter(contact => contact._id !== id);
      setContacts(updatedContacts);
      setAllContacts(allContacts.filter(contact => contact._id !== id));
      setSuccess('Contact deleted successfully');
      setContactToDelete(null);

      setTimeout(() => {
        setSuccess(null);
      }, 3000);
    } catch (err: any) {
      console.error('Error deleting contact:', err);

      if (err?.response?.status === 404) {
        setError('Contact not found. It may have already been deleted.');
      } else if (err?.response?.status === 401) {
        setError('You are not authorized to delete this contact.');
      } else {
        setError(err?.response?.data?.message || 'Failed to delete contact. Please try again.');
      }
    }
  };

  // Remove applyFilters function as it's now inline in useEffect

  const toggleFilter = (type: 'tags' | 'company', value: string) => {
    setActiveFilters(prev => {
      const currentFilters = [...prev[type]];
      const index = currentFilters.indexOf(value);

      if (index === -1) {
        currentFilters.push(value);
      } else {
        currentFilters.splice(index, 1);
      }

      return {
        ...prev,
        [type]: currentFilters
      };
    });
  };

  useEffect(() => {
    let filtered = allContacts;

    // Apply view filter first
    if (currentView !== 'all') {
      filtered = filtered.filter(c => (c.contactType || 'personal') === currentView);
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(c => {
        const name = c.name?.toLowerCase() || '';
        const email = c.email?.toLowerCase() || '';
        const phone = c.phone?.toLowerCase() || '';
        const company = c.company?.toLowerCase() || '';
        const department = typeof c.department === 'string' ? c.department?.toLowerCase() : (c.department?.name?.toLowerCase() || '');
        const role = c.role?.toLowerCase() || '';

        return name.includes(query) ||
          email.includes(query) ||
          phone.includes(query) ||
          company.includes(query) ||
          department.includes(query) ||
          role.includes(query);
      });
    }

    // Apply advanced filters
    if (advancedFilters.company) {
      filtered = filtered.filter(c => c.company?.toLowerCase().includes(advancedFilters.company!.toLowerCase()));
    }
    if (advancedFilters.department) {
      const deptId = typeof advancedFilters.department === 'string' ? advancedFilters.department : '';
      filtered = filtered.filter(c => {
        const contactDept = typeof c.department === 'object' ? c.department?._id : c.department;
        return contactDept === deptId;
      });
    }
    if (advancedFilters.role) {
      filtered = filtered.filter(c => c.role?.toLowerCase().includes(advancedFilters.role!.toLowerCase()));
    }
    if (advancedFilters.priority) {
      filtered = filtered.filter(c => (c.priority || 'medium') === advancedFilters.priority);
    }
    if (advancedFilters.status) {
      filtered = filtered.filter(c => (c.status || 'active') === advancedFilters.status);
    }
    if (advancedFilters.visibilityLevel) {
      filtered = filtered.filter(c => (c.visibilityLevel || 'personal') === advancedFilters.visibilityLevel);
    }

    // Apply legacy active filters inline to avoid dependency issues
    if (activeFilters.tags.length === 0 && activeFilters.company.length === 0) {
      setContacts(filtered);
      return;
    }

    const finalFiltered = filtered.filter(contact => {
      const companyMatch = activeFilters.company.length === 0 ||
        (contact.company && activeFilters.company.includes(contact.company));

      const tagMatch = activeFilters.tags.length === 0 ||
        (contact.tags && contact.tags.some(tag => activeFilters.tags.includes(tag)));

      return companyMatch && tagMatch;
    });

    setContacts(finalFiltered);
  }, [activeFilters, searchQuery, allContacts, currentView, advancedFilters]);

  const clearFilters = () => {
    setActiveFilters({ tags: [], company: [] });
    setAdvancedFilters({});
    setSearchQuery('');
    setCurrentView('all');
  };

  const getContactTypeStats = useMemo(() => {
    if (!Array.isArray(allContacts)) return {};
    return allContacts.reduce((acc, contact) => {
      const type = contact.contactType || 'personal';
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }, [allContacts]);

  // Each company dates from its earliest contact.
  const companyFirstSeen = useMemo(() => {
    const firstSeen = new Map<string, number>();
    for (const contact of allContacts) {
      if (!contact.company || !contact.createdAt) continue;
      const created = new Date(contact.createdAt).getTime();
      firstSeen.set(contact.company, Math.min(firstSeen.get(contact.company) ?? created, created));
    }
    return firstSeen;
  }, [allContacts]);
  const growth = useMemo(() => ({
    contacts: monthlyTotals(allContacts.map(contact => contact.createdAt)),
    companies: monthlyTotals([...companyFirstSeen.values()].map(time => new Date(time))),
    partners: monthlyTotals(allContacts.filter(contact => contact.contactType === 'partner').map(contact => contact.createdAt)),
  }), [allContacts, companyFirstSeen]);

  const exportContacts = () => {
    try {
      const dataToExport = contacts.map(contact => ({
        Name: contact.name,
        Email: contact.email || '',
        Phone: contact.phone,
        Company: contact.company || '',
        Position: contact.position || '',
        Address: contact.address || '',
        Notes: contact.notes || '',
        Tags: contact.tags ? contact.tags.join(', ') : ''
      }));

      const csv = Papa.unparse(dataToExport);

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `contacts_export_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setSuccess('Contacts exported successfully');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError('Failed to export contacts. Please try again.');
      console.error(err);
    }
  };

  const handleImportClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);

    if (file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
      setError('Please upload a CSV file');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const csvData = event.target?.result as string;

        Papa.parse<any>(csvData, {
          header: true,
          skipEmptyLines: true,
          complete: async (results) => {
            if (results.errors.length > 0) {
              setError(`Error parsing CSV: ${results.errors[0].message}`);
              return;
            }

            const importedContacts = results.data.map((row: any) => {
              const name = row.Name || row.name || row.NAME || '';
              const email = row.Email || row.email || row.EMAIL || '';
              const phone = row.Phone || row.phone || row.PHONE || '';
              const company = row.Company || row.company || row.COMPANY || '';
              const position = row.Position || row.position || row.POSITION || row.Title || row.title || '';
              const address = row.Address || row.address || row.ADDRESS || '';
              const notes = row.Notes || row.notes || row.NOTES || '';
              const tags = (row.Tags || row.tags || row.TAGS || '')
                .split(',')
                .map((tag: string) => tag.trim())
                .filter((tag: string) => tag !== '');

              if (!name || !phone) {
                throw new Error('Name and phone are required for all contacts');
              }

              return {
                name,
                email,
                phone,
                company,
                position,
                address,
                notes,
                tags
              };
            });

            let successCount = 0;
            let errorCount = 0;

            for (const contact of importedContacts) {
              try {
                await createContact(contact);
                successCount++;
              } catch (err) {
                console.error('Failed to import contact:', contact, err);
                errorCount++;
              }
            }

            const updatedContacts = await getContacts();
            setContacts(updatedContacts);
            setAllContacts(updatedContacts);

            if (errorCount > 0) {
              setError(`Imported ${successCount} contacts with ${errorCount} errors.`);
            } else {
              setSuccess(`Successfully imported ${successCount} contacts.`);
              setTimeout(() => setSuccess(null), 3000);
            }

            if (fileInputRef.current) {
              fileInputRef.current.value = '';
            }
          },
          error: (error: Error, file: File) => {
            setError(`Error parsing CSV: ${error.message}`);
          }
        });
      } catch (err: any) {
        setError(`Import failed: ${err.message}`);
        console.error(err);
      }
    };

    reader.readAsText(file);
  };

  const countActiveFilters = () => {
    return activeFilters.tags.length + activeFilters.company.length;
  };

  const toggleContactSelection = (contactId: string) => {
    setSelectedContacts(prev =>
      prev.includes(contactId)
        ? prev.filter(id => id !== contactId)
        : [...prev, contactId]
    );
  };

  const selectAllContacts = () => {
    if (selectedContacts.length === contacts.length) {
      setSelectedContacts([]);
    } else {
      setSelectedContacts(contacts.map(c => c._id!));
    }
  };

  const handleBulkDelete = async () => {
    if (window.confirm(`Delete ${selectedContacts.length} selected contacts?`)) {
      try {
        await Promise.all(selectedContacts.map(id => deleteContact(id)));
        const updatedContacts = contacts.filter(c => !selectedContacts.includes(c._id!));
        setContacts(updatedContacts);
        setAllContacts(allContacts.filter(c => !selectedContacts.includes(c._id!)));
        setSelectedContacts([]);
        setSuccess(`Successfully deleted ${selectedContacts.length} contacts`);
        setTimeout(() => setSuccess(null), 3000);
      } catch (err) {
        setError('Failed to delete some contacts. Please try again.');
      }
    }
  };

  const exportSelectedContacts = () => {
    const contactsToExport = contacts.filter(c => selectedContacts.includes(c._id!));
    if (contactsToExport.length === 0) return;

    const dataToExport = contactsToExport.map(contact => ({
      Name: contact.name,
      Email: contact.email || '',
      Phone: contact.phone,
      Company: contact.company || '',
      Position: contact.position || '',
      Address: contact.address || '',
      Notes: contact.notes || '',
      Tags: contact.tags ? contact.tags.join(', ') : ''
    }));

    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `selected_contacts_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setSuccess(`Exported ${contactsToExport.length} selected contacts`);
    setTimeout(() => setSuccess(null), 3000);
  };

  return (
    <div>
      <div className="max-w-[1600px] mx-auto p-2 md:p-4 space-y-6">
        <PageHeader
          title="Contacts"
          description="Manage your contact database with advanced filtering and search"
          className="pb-0"
          actions={<>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileUpload}
            />

            {selectedContacts.length > 0 && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={exportSelectedContacts}>
                  <Download className="mr-2 h-4 w-4" /> Export ({selectedContacts.length})
                </Button>
                <Button variant="destructive" size="sm" onClick={handleBulkDelete}>
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </Button>
              </div>
            )}

            <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Download className="mr-2 h-4 w-4" /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Export Options</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={exportContacts}>
                <FileText className="mr-2 h-4 w-4" />
                Export All to CSV
              </DropdownMenuItem>
              {selectedContacts.length > 0 && (
                <DropdownMenuItem onClick={exportSelectedContacts}>
                  <FileText className="mr-2 h-4 w-4" />
                  Export Selected ({selectedContacts.length})
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
            </DropdownMenu>

            <Button variant="outline" size="sm" onClick={handleImportClick}>
              <Upload className="mr-2 h-4 w-4" /> Import
            </Button>

            <div role="status" className="flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium shadow-sm">
              <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
              {isConnected ? 'Online' : 'Offline'}
            </div>
            <Button size="sm" onClick={() => router.push('/dashboard/contacts/new')}>
              <Plus className="mr-2 h-4 w-4" /> Add Contact
            </Button>
          </>}
        />

        {/* Contact Type Tabs */}
        <Tabs value={currentView} onValueChange={(value) => setCurrentView(value as any)} className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
          <TabsTrigger value="all" className="flex items-center gap-2 py-2">
            <Users className="h-4 w-4" />
            All ({allContacts.length})
          </TabsTrigger>
          <TabsTrigger value="company" className="flex items-center gap-2 py-2">
            <Building2 className="h-4 w-4" />
            Company ({getContactTypeStats.company || 0})
          </TabsTrigger>
          <TabsTrigger value="personal" className="flex items-center gap-2 py-2">
            <Users className="h-4 w-4" />
            Personal ({getContactTypeStats.personal || 0})
          </TabsTrigger>
          <TabsTrigger value="vendor" className="flex items-center gap-2 py-2">
            <Briefcase className="h-4 w-4" />
            Vendor ({getContactTypeStats.vendor || 0})
          </TabsTrigger>
          <TabsTrigger value="client" className="flex items-center gap-2 py-2">
            <Star className="h-4 w-4" />
            Client ({getContactTypeStats.client || 0})
          </TabsTrigger>
          <TabsTrigger value="partner" className="flex items-center gap-2 py-2">
            <TrendingUp className="h-4 w-4" />
            Partner ({getContactTypeStats.partner || 0})
          </TabsTrigger>
        </TabsList>

        </Tabs>

        {!isLoading && !error && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Users}
              tone="red"
              label="Total Contacts"
              value={allContacts.length}
              note={contacts.length !== allContacts.length ? `${contacts.length} shown` : <StatChange value={growth.contacts.changePct} />}
              series={growth.contacts.series}
              seriesLabel="Total contacts, last 6 months"
            />
            <StatCard icon={Building2} tone="violet" label="Companies" value={companyFirstSeen.size} note="Organizations" series={growth.companies.series} seriesLabel="Companies, last 6 months" />
            <StatCard icon={Tag} tone="amber" label="Unique Tags" value={new Set(filterOptions.tags).size} note="Categories" />
            <StatCard icon={TrendingUp} tone="green" label="Partners" value={getContactTypeStats.partner || 0} note={<StatChange value={growth.partners.changePct} />} series={growth.partners.series} seriesLabel="Partners, last 6 months" />
          </div>
        )}

        {/* Error/Success Alerts */}
        {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="flex justify-between items-center">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={() => setError(null)}>
              <X className="h-4 w-4" />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert className="mb-4 border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
          <AlertDescription className="flex justify-between items-center">
            <span>{success}</span>
            <Button variant="ghost" size="sm" onClick={() => setSuccess(null)}>
              <X className="h-4 w-4" />
            </Button>
          </AlertDescription>
        </Alert>
      )}

        {/* Selected Contacts Summary */}
        {selectedContacts.length > 0 && (
          <Card className="bg-card border border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/20 rounded-lg">
                  <Checkbox className="h-4 w-4 text-orange-600" checked />
                </div>
                <div>
                  <p className="font-medium text-foreground">
                    {selectedContacts.length} contact{selectedContacts.length > 1 ? 's' : ''} selected
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Choose an action to perform on selected contacts
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={exportSelectedContacts}>
                  <Download className="mr-2 h-4 w-4" /> Export
                </Button>
                <Button variant="destructive" size="sm" onClick={handleBulkDelete}>
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedContacts([])}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
          </Card>
        )}

        {/* Search and Filters */}
        <Card className="bg-card border border-border">
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3">
            {/* Search Bar */}
            <form onSubmit={handleSearch} className="flex-1">
              <div className="relative">
                <Input
                  type="text"
                  placeholder="Search contacts by name, email, phone, or company..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="text-muted-foreground h-4 w-4" />
                </div>
                <button type="submit" hidden>Search</button>
              </div>
            </form>

            {/* Advanced Filter Controls */}
            <div className="flex flex-wrap gap-2">
              {showAdvanced && <>
              <Select value={advancedFilters.company || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, company: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Company" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Companies</SelectItem>
                  {filterOptions.company.map(company => (
                    <SelectItem key={company} value={company}>{company}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              </>}
              <Select value={advancedFilters.department || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, department: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {filterOptions.departments.map(dept => (
                    <SelectItem key={typeof dept === 'string' ? dept : dept._id} value={typeof dept === 'string' ? dept : dept._id}>
                      {typeof dept === 'string' ? dept : dept.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {showAdvanced && <>
              <Select value={advancedFilters.role || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, role: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  {filterOptions.roles.map(role => (
                    <SelectItem key={role} value={role}>{role}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              </>}
              <Select value={advancedFilters.priority || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, priority: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>

              <Select value={advancedFilters.status || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, status: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>

              {showAdvanced && <>
              <Select value={advancedFilters.visibilityLevel || 'all'} onValueChange={(value) =>
                setAdvancedFilters(prev => ({ ...prev, visibilityLevel: value === 'all' ? undefined : value }))
              }>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Visibility" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Visibility</SelectItem>
                  <SelectItem value="universal">Universal</SelectItem>
                  <SelectItem value="departmental">Departmental</SelectItem>
                  <SelectItem value="personal">Personal</SelectItem>
                </SelectContent>
              </Select>
              </>}

              <Button variant="ghost" onClick={() => setShowAdvanced(!showAdvanced)} aria-expanded={showAdvanced} className="text-primary dark:text-rose-300">
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                {showAdvanced ? 'Hide' : 'Show'} Advanced Filters
              </Button>
              {(Object.values(advancedFilters).some(Boolean) || searchQuery) && (
                <Button variant="ghost" onClick={clearFilters}>
                  <X className="mr-2 h-4 w-4" /> Clear
                </Button>
              )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 md:ml-auto">
              {contacts.length > 0 && (
                <div
                  onClick={selectAllContacts}
                  className="flex items-center gap-2 h-8 px-3 border border-border bg-card shadow-sm hover:bg-accent hover:text-accent-foreground rounded-lg cursor-pointer transition-colors"
                >
                  <Checkbox
                    checked={selectedContacts.length === contacts.length && contacts.length > 0}
                  />
                  <span className="text-sm font-medium">Select All</span>
                </div>
              )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={refreshData}
                  disabled={isRefreshing}
                >
                  <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>

              <DropdownMenu open={showFilterMenu} onOpenChange={setShowFilterMenu}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Filter className="mr-2 h-4 w-4" />
                    Filters
                    {countActiveFilters() > 0 && (
                      <Badge className="ml-2 h-5 w-5 p-0 flex items-center justify-center text-xs">
                        {countActiveFilters()}
                      </Badge>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64 p-4">
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <h3 className="font-medium text-foreground">Filter Contacts</h3>
                      {countActiveFilters() > 0 && (
                        <Button variant="ghost" size="sm" onClick={clearFilters}>
                          Clear all
                        </Button>
                      )}
                    </div>

                    {/* Company Filter */}
                    {filterOptions.company.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Company</h4>
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {filterOptions.company.map((company) => (
                            <div key={company} className="flex items-center space-x-2">
                              <Checkbox
                                id={`company-${company}`}
                                checked={activeFilters.company.includes(company)}
                                onCheckedChange={() => toggleFilter('company', company)}
                              />
                              <label
                                htmlFor={`company-${company}`}
                                className="text-sm text-foreground cursor-pointer"
                              >
                                {company}
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Tags Filter */}
                    {filterOptions.tags.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium text-foreground mb-2">Tags</h4>
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {filterOptions.tags.map((tag) => (
                            <div key={tag} className="flex items-center space-x-2">
                              <Checkbox
                                id={`tag-${tag}`}
                                checked={activeFilters.tags.includes(tag)}
                                onCheckedChange={() => toggleFilter('tags', tag)}
                              />
                              <label
                                htmlFor={`tag-${tag}`}
                                className="text-sm text-foreground cursor-pointer"
                              >
                                {tag}
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            </div>
          </div>

          {/* Active Filters Display */}
          {countActiveFilters() > 0 && (
            <div className="flex flex-wrap gap-2 pt-4 border-t border-border">
              {activeFilters.company.map(company => (
                <Badge key={`company-${company}`} variant="secondary" className="flex items-center gap-1">
                  Company: {company}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-auto p-0 ml-1"
                    onClick={() => toggleFilter('company', company)}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}

              {activeFilters.tags.map(tag => (
                <Badge key={`tag-${tag}`} variant="secondary" className="flex items-center gap-1">
                  Tag: {tag}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-auto p-0 ml-1"
                    onClick={() => toggleFilter('tags', tag)}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </Badge>
              ))}

              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-6">
                Clear all filters
              </Button>
            </div>
          )}
        </CardHeader>
      </Card>

        {/* Loading State */}
        {isLoading ? (
          <SectionLoader text="Loading contacts..." />
        ) : error ? (
          <Card className="bg-card border border-border">
          <CardContent className="py-16">
            <div className="text-center">
              <div className="w-20 h-20 bg-red-100 dark:bg-red-900/20 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <AlertTriangle className="h-10 w-10 text-red-600 dark:text-red-400" />
              </div>
              <p className="text-xl font-semibold text-foreground mb-2">Error Loading Contacts</p>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                {error}
              </p>
              <div className="flex gap-3 justify-center mb-6">
                <Button onClick={refreshData}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Try Again
                </Button>
                <Button variant="outline" onClick={() => setError(null)}>
                  Dismiss
                </Button>
              </div>
              <ContactsDiagnostic />
            </div>
          </CardContent>
          </Card>
        ) : (
          <>
            {/* Contacts Grid */}
            {contacts.length === 0 ? (
              <Card className="bg-card border border-border">
              <CardContent className="py-16">
                <div className="text-center">
                  <div className="w-20 h-20 bg-gradient-to-br from-primary/20 to-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6">
                    <Users className="h-10 w-10 text-primary" />
                  </div>
                  <p className="text-xl font-semibold text-foreground mb-2">No contacts found</p>
                  <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                    {searchQuery || countActiveFilters() > 0
                      ? 'Try adjusting your search criteria or clearing filters to see more results'
                      : 'Get started by adding your first contact to build your network'
                    }
                  </p>
                  <Button onClick={() => router.push('/dashboard/contacts/new')}>
                    <Plus className="mr-2 h-4 w-4" /> Add Your First Contact
                  </Button>
                </div>
              </CardContent>
            </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {contacts.map((contact) => (
                  <Card
                    key={contact._id}
                    className={`flex flex-col p-5 transition-colors hover:border-primary/40 ${selectedContacts.includes(contact._id!) ? 'ring-2 ring-primary' : ''}`}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        className="mt-4"
                        aria-label={`Select ${contact.name}`}
                        checked={selectedContacts.includes(contact._id!)}
                        onCheckedChange={() => toggleContactSelection(contact._id!)}
                      />
                      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-semibold ${CONTACT_TYPE_COLORS[contact.contactType || 'personal'] || CONTACT_TYPE_COLORS.personal}`}>
                        {contact.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-semibold" title={contact.name}>{contact.name}</h3>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge className={`capitalize shadow-none ${CONTACT_TYPE_COLORS[contact.contactType || 'personal'] || CONTACT_TYPE_COLORS.personal}`}>
                            {contact.contactType || 'personal'}
                          </Badge>
                          <Badge className={`capitalize shadow-none ${PRIORITY_COLORS[contact.priority || 'medium'] || PRIORITY_COLORS.medium}`}>
                            {contact.priority || 'medium'}
                          </Badge>
                          {contact.visibilityLevel && (
                            <Badge className={`capitalize shadow-none ${VISIBILITY_COLORS[contact.visibilityLevel]}`}>{contact.visibilityLevel}</Badge>
                          )}
                          {contact.isCustomer && <Badge variant="outline">Customer</Badge>}
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Actions for ${contact.name}`}>
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => router.push(`/dashboard/contacts/edit/${contact._id}`)}>
                            <Edit2 className="mr-2 h-4 w-4" /> Edit
                          </DropdownMenuItem>
                          {contact.address && (
                            <DropdownMenuItem onClick={() => window.open(`https://maps.google.com/?q=${encodeURIComponent(contact.address || '')}`, '_blank', 'noopener')}>
                              <MapPin className="mr-2 h-4 w-4" /> Open in Maps
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setContactToDelete(contact._id!)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                      {(contact.company || contact.position) && (
                        <p className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 shrink-0" />
                          <span className="truncate">{[contact.company, contact.position].filter(Boolean).join(' · ')}</span>
                        </p>
                      )}
                      <p className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0" /><span className="truncate">{contact.phone}</span></p>
                      {contact.email && (
                        <p className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0" /><span className="truncate" title={contact.email}>{contact.email}</span></p>
                      )}
                    </div>

                    {contact.tags && contact.tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {contact.tags.slice(0, 3).map(tag => (
                          <button key={tag} type="button" onClick={() => toggleFilter('tags', tag)} className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium hover:bg-accent hover:text-accent-foreground">
                            {tag}
                          </button>
                        ))}
                        {contact.tags.length > 3 && <span className="px-1 py-0.5 text-xs text-muted-foreground">+{contact.tags.length - 3} more</span>}
                      </div>
                    )}

                    <div className="mt-auto flex items-center gap-2 pt-4">
                      <Button asChild variant="outline" size="icon" className="h-9 w-9 rounded-full">
                        <a href={`tel:${contact.phone}`} aria-label={`Call ${contact.name}`}><Phone className="h-4 w-4" /></a>
                      </Button>
                      {contact.email && (
                        <Button asChild variant="outline" size="icon" className="h-9 w-9 rounded-full">
                          <a href={`mailto:${contact.email}`} aria-label={`Email ${contact.name}`}><Mail className="h-4 w-4" /></a>
                        </Button>
                      )}
                      <Link href={`/dashboard/contacts/${contact._id}`} className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline dark:text-rose-300">
                        View Details <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!contactToDelete} onOpenChange={() => setContactToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Contact</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this contact? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => contactToDelete && handleDelete(contactToDelete)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
