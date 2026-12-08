"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/projects/ui/primitives";

const PAGES = [
  { id: "boq", label: "BOQ & progress" },
  { id: "measurements", label: "Measurements" },
  { id: "ra-bills", label: "RA bills" },
  { id: "work-orders", label: "Work orders" },
  { id: "subcontract", label: "Subcontract" },
] as const;

export type ContractsPage = typeof PAGES[number]["id"];

/** Header of the project contract pages, with links between them and back to the project. */
export function ContractsHeader({
  projectId, projectName, current, title, description, actions, stats,
}: {
  projectId: string;
  projectName?: string;
  current: ContractsPage;
  title: React.ReactNode;
  description?: string;
  actions?: React.ReactNode;
  stats?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        back={{ onClick: () => router.push(`/dashboard/projects/${projectId}`), label: projectName || "Project" }}
        actions={actions}
        stats={stats}
      />
      <nav className="flex items-center gap-1 overflow-x-auto border-b bg-muted/30 px-6 py-1.5" aria-label="Contract pages">
        {PAGES.map(page => (
          <Link
            key={page.id}
            href={`/dashboard/projects/${projectId}/${page.id}`}
            className={cn(
              "shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              page.id === current ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            {page.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
