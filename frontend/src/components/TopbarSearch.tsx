'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, Search, UserCheck } from 'lucide-react';
import api from '@/lib/api/api';
import { useDebounce } from '@/lib/hooks/useDebounce';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface SearchPage {
  path: string;
  name: string;
  icon: React.ElementType;
}

interface SearchResult {
  key: string;
  href: string;
  title: string;
  detail: string;
  icon: React.ElementType;
}

interface TopbarSearchProps {
  /** Menu pages this user can open. */
  pages: SearchPage[];
  canSearchProjects: boolean;
  canSearchEmployees: boolean;
  autoFocus?: boolean;
  onNavigate?: () => void;
  className?: string;
}

const PER_GROUP = 5;
const MIN_LENGTH = 2;

export default function TopbarSearch({ pages, canSearchProjects, canSearchEmployees, autoFocus, onNavigate, className }: TopbarSearchProps) {
  const router = useRouter();
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const term = useDebounce(query.trim(), 300);
  const active = term.length >= MIN_LENGTH;

  const projects = useQuery({
    queryKey: ['topbar-search', 'projects', term],
    enabled: active && canSearchProjects,
    queryFn: async (): Promise<SearchResult[]> => {
      const { data } = await api.get<{ data: { _id: string; name: string; status?: string }[] }>('/projects', { params: { q: term, page: 1, limit: PER_GROUP } });
      return data.data.map(p => ({ key: `project-${p._id}`, href: `/dashboard/projects/${p._id}`, title: p.name, detail: 'Project', icon: Briefcase }));
    },
  });
  const employees = useQuery({
    queryKey: ['topbar-search', 'employees', term],
    enabled: active && canSearchEmployees,
    queryFn: async (): Promise<SearchResult[]> => {
      const { data } = await api.get<{ data: { _id: string; firstName?: string; lastName?: string; position?: string }[] }>('/employees', { params: { search: term, page: 1, limit: PER_GROUP } });
      return data.data.map(e => ({
        key: `employee-${e._id}`,
        href: `/dashboard/hr/employees/${e._id}`,
        title: [e.firstName, e.lastName].filter(Boolean).join(' '),
        detail: e.position || 'Employee',
        icon: UserCheck,
      }));
    },
  });

  const pageResults: SearchResult[] = active
    ? pages
        .filter(page => page.name.toLowerCase().includes(term.toLowerCase()))
        .slice(0, PER_GROUP)
        .map(page => ({ key: `page-${page.path}`, href: page.path, title: page.name, detail: 'Page', icon: page.icon }))
    : [];
  const results = [...pageResults, ...(active ? projects.data ?? [] : []), ...(active ? employees.data ?? [] : [])];
  const loading = projects.isFetching || employees.isFetching;
  const failed = projects.isError || employees.isError;
  const showList = open && active;

  useEffect(() => setSelected(0), [term]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (result: SearchResult) => {
    setOpen(false);
    setQuery('');
    onNavigate?.();
    router.push(result.href);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (showList) event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault();
      setSelected(index => (index + 1) % results.length);
    } else if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault();
      setSelected(index => (index - 1 + results.length) % results.length);
    } else if (event.key === 'Enter' && showList && results[selected]) {
      event.preventDefault();
      go(results[selected]);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        role="combobox"
        aria-label="Search pages, projects and employees"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results[selected] ? `${listId}-${selected}` : undefined}
        placeholder="Search pages, projects, employees..."
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        onChange={event => { setQuery(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        className="h-11 rounded-full border-border/70 pl-11 shadow-sm"
      />
      {showList && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg">
          <ul id={listId} role="listbox" aria-label="Search results" className="max-h-96 overflow-y-auto p-2">
            {results.map((result, index) => (
              <li
                key={result.key}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selected}
                onMouseEnter={() => setSelected(index)}
                onClick={() => go(result)}
                className={cn('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2', index === selected && 'bg-accent text-accent-foreground')}
              >
                <result.icon className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{result.title}</span>
                <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">{result.detail}</span>
              </li>
            ))}
          </ul>
          {(loading || failed || results.length === 0) && (
            <p role="status" className="px-5 pb-4 pt-1 text-sm text-muted-foreground">
              {loading ? 'Searching...' : failed ? 'Some results could not be loaded.' : `Nothing found for "${term}"`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
