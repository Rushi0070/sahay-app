"use client";

import { Activity, BarChart3, CloudCog, DoorOpen, Gauge, Sparkles } from "lucide-react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

const TABS = [
  { id: "overview", label: "Mission", icon: Gauge },
  { id: "applications", label: "Pipeline", icon: BarChart3 },
  { id: "sync", label: "Sync Lab", icon: CloudCog },
  { id: "leetcode", label: "Practice", icon: Sparkles },
];

export default function TopBar({ user, activeTab, onTabChange, onSignOut }) {
  const userName = user?.email ? user.email.split("@")[0] : "crew-member";

  return (
    <header className="sticky top-4 z-50 px-3 sm:px-4 lg:px-6">
      <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 rounded-2xl glass-panel px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg border border-blue-300/45 bg-blue-500/16">
            <Activity className="h-4.5 w-4.5 text-blue-100" />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-slate-500">SyncApply</p>
            <p className="text-sm font-semibold text-slate-100">Crew Command Center</p>
          </div>
        </div>

        <nav className="hidden items-center gap-1 rounded-xl border border-slate-700/55 bg-slate-900/70 p-1 md:flex">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                  isActive
                    ? "border border-blue-300/45 bg-blue-500/18 text-blue-100"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <select
          value={activeTab}
          onChange={(event) => onTabChange(event.target.value)}
          className="rounded-lg border border-slate-700/55 bg-slate-900/70 px-2 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-slate-100 md:hidden"
        >
          {TABS.map((tab) => (
            <option key={tab.id} value={tab.id} className="bg-slate-900">
              {tab.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <Badge variant="muted" className="hidden lg:inline-flex">
            signed in as {userName}
          </Badge>
          <Button variant="secondary" size="sm" onClick={onSignOut}>
            <DoorOpen className="h-3.5 w-3.5" />
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}
