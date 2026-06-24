import { CalendarDays, Building2 } from "lucide-react";
import { Badge } from "./ui/badge";

const STATUS_CONFIG = {
  applied: {
    label: "Applied",
    dotClass: "bg-slate-300",
    badgeVariant: "muted",
  },
  pending: {
    label: "Pending",
    dotClass: "bg-slate-300",
    badgeVariant: "muted",
  },
  interview: {
    label: "Interview",
    dotClass: "bg-cyan-300",
    badgeVariant: "cyan",
  },
  offer: {
    label: "Offer",
    dotClass: "bg-lime-300",
    badgeVariant: "green",
  },
  rejected: {
    label: "Rejected",
    dotClass: "bg-rose-300",
    badgeVariant: "muted",
  },
};

function formatDate(dateString) {
  if (!dateString || dateString === "Recently") return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getCompanyInitial(companyName) {
  if (!companyName || companyName === "Unknown Company") return "?";
  return companyName.charAt(0).toUpperCase();
}

export default function ApplicationCard({ application, variant = "card" }) {
  const company = application.company_name || "Unknown Company";
  const title = application.job_title || "Job Application";
  const status = application.status || "pending";
  const date = formatDate(application.applied_date);
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.pending;

  if (variant === "row") {
    return (
      <article className="group rounded-xl border border-slate-700/55 bg-slate-950/58 px-4 py-3 transition hover:border-blue-300/32 hover:bg-slate-900/68">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${config.dotClass}`} />
              <p className="truncate text-sm font-semibold text-slate-100">{company}</p>
            </div>
            <p className="mt-1 truncate text-sm text-slate-400">{title}</p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={config.badgeVariant}>{config.label}</Badge>
            {date && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <CalendarDays className="h-3.5 w-3.5" />
                {date}
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  const initial = getCompanyInitial(company);

  return (
    <article className="group rounded-xl border border-slate-700/55 bg-slate-950/56 p-4 transition hover:-translate-y-0.5 hover:border-blue-300/36 hover:bg-slate-900/70">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg border border-slate-600/60 bg-slate-900/84 text-sm font-semibold text-slate-100">
          {initial}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-100">{company}</p>
          <p className="mt-1 line-clamp-2 text-sm text-slate-400">{title}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-700/45 pt-3">
        <Badge variant={config.badgeVariant}>
          <span className={`h-2 w-2 rounded-full ${config.dotClass}`} />
          {config.label}
        </Badge>
        {date ? (
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <CalendarDays className="h-3.5 w-3.5" />
            {date}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-slate-600">
            <Building2 className="h-3.5 w-3.5" />
            imported
          </span>
        )}
      </div>
    </article>
  );
}
