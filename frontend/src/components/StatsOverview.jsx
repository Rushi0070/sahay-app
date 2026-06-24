import { Briefcase, Clock3, Handshake, TrendingUp, Users } from "lucide-react";
import { Badge } from "./ui/badge";

export default function StatsOverview({ applications }) {
  const total = applications.length;
  const interviews = applications.filter((app) => app.status === "interview").length;
  const offers = applications.filter((app) => app.status === "offer").length;
  const rejected = applications.filter((app) => app.status === "rejected").length;
  const responseRate = total > 0 ? Math.round(((interviews + offers) / total) * 100) : 0;

  const cards = [
    {
      key: "total",
      label: "Total tracked",
      value: total,
      subtitle: "All opportunities",
      icon: Briefcase,
      badge: "default",
    },
    {
      key: "interview",
      label: "Interviews",
      value: interviews,
      subtitle: "Active conversations",
      icon: Users,
      badge: "cyan",
    },
    {
      key: "offers",
      label: "Offers",
      value: offers,
      subtitle: "Strong outcomes",
      icon: Handshake,
      badge: "green",
    },
    {
      key: "response-rate",
      label: "Response rate",
      value: `${responseRate}%`,
      subtitle: "Interview + offer ratio",
      icon: TrendingUp,
      badge: "muted",
    },
    {
      key: "rejected",
      label: "Closed",
      value: rejected,
      subtitle: "Useful signal",
      icon: Clock3,
      badge: "muted",
    },
  ];

  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {cards.map((card) => (
        <article
          key={card.key}
          className="relative overflow-hidden rounded-2xl border border-slate-700/55 bg-slate-950/64 p-4"
        >
          <div className="absolute right-2 top-2 h-16 w-16 rounded-full bg-blue-500/7 blur-2xl" />
          <div className="relative z-10 flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-500">{card.label}</p>
            <Badge variant={card.badge} className="px-2 py-0.5 text-[10px] tracking-[0.08em]">
              <card.icon className="h-3 w-3" />
            </Badge>
          </div>
          <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-100">{card.value}</p>
          <p className="mt-1 text-xs text-slate-500">{card.subtitle}</p>
        </article>
      ))}
    </section>
  );
}
