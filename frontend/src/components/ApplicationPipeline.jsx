"use client";

import { useMemo, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import ApplicationCard from "./ApplicationCard";
import { Badge } from "./ui/badge";

const COLUMNS = [
  {
    id: "applied",
    label: "Applied",
    statuses: ["applied", "pending"],
    tone: "muted",
  },
  {
    id: "interview",
    label: "Interview",
    statuses: ["interview"],
    tone: "cyan",
  },
  {
    id: "offer",
    label: "Offer",
    statuses: ["offer"],
    tone: "green",
  },
  {
    id: "rejected",
    label: "Rejected",
    statuses: ["rejected"],
    tone: "muted",
  },
];

export default function ApplicationPipeline({ applications }) {
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return applications;
    const query = searchQuery.toLowerCase();
    return applications.filter((app) => {
      const company = (app.company_name || "").toLowerCase();
      const title = (app.job_title || "").toLowerCase();
      return company.includes(query) || title.includes(query);
    });
  }, [applications, searchQuery]);

  const columnData = useMemo(
    () =>
      COLUMNS.map((column) => ({
        ...column,
        apps: filtered.filter((app) => column.statuses.includes(app.status || "pending")),
      })),
    [filtered],
  );

  if (applications.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-700/55 bg-slate-950/65 p-10 text-center">
        <p className="text-sm text-slate-400">
          No applications yet. Open <strong className="text-slate-200">Sync Lab</strong> to import
          your Gmail records.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-slate-700/55 bg-slate-900/72 px-3 py-2">
          <Search className="h-4 w-4 text-slate-500" />
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search by company or role"
            className="w-[220px] bg-transparent text-sm text-slate-100 outline-none sm:w-[300px]"
          />
        </div>
        <Badge variant="cyan">
          <Sparkles className="h-3 w-3" />
          {filtered.length} visible
        </Badge>
      </div>

      <div className="grid gap-4 xl:grid-cols-4">
        {columnData.map((column) => (
          <article
            key={column.id}
            className="rounded-2xl border border-slate-700/55 bg-slate-950/65 p-3"
          >
            <div className="mb-3 flex items-center justify-between rounded-xl border border-slate-700/55 bg-slate-900/72 px-3 py-2">
              <p className="text-sm font-semibold text-slate-200">{column.label}</p>
              <Badge variant={column.tone}>{column.apps.length}</Badge>
            </div>
            <div className="space-y-2.5">
              {column.apps.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-700/55 px-3 py-7 text-center text-xs text-slate-500">
                  No entries
                </div>
              ) : (
                column.apps.map((app, index) => (
                  <ApplicationCard
                    key={app.id || `${column.id}-${index}`}
                    application={app}
                  />
                ))
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
