"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Compass,
  Loader2,
  Settings,
  Sparkles,
  Users,
  Waves,
} from "lucide-react";
import { dailySync, getApplications, setupGmailWatch } from "./lib/api";
import ApplicationCard from "./components/ApplicationCard";
import ApplicationPipeline from "./components/ApplicationPipeline";
import LeetCodeSection from "./components/LeetCodeSection";
import StatsOverview from "./components/StatsOverview";
import SyncPanel from "./components/SyncPanel";
import TopBar from "./components/TopBar";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";

const AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000;

const TAB_TRANSITION = {
  initial: { opacity: 0, y: 10, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -8, filter: "blur(3px)" },
};

const SIDE_NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "leetcode", label: "Practice Radar", icon: Sparkles },
  { id: "applications", label: "Pipeline", icon: BarChart3 },
  { id: "sync", label: "Sync Lab", icon: Waves },
  { id: "crew", label: "Crew Dashboard", icon: Users, disabled: true },
  { id: "settings", label: "Settings", icon: Settings, disabled: true },
];

function FocusTimer() {
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((current) => {
        if (current <= 1) {
          setRunning(false);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  const progress = Math.round(((25 * 60 - secondsLeft) / (25 * 60)) * 100);

  return (
    <Card className="bg-slate-950/64">
      <CardHeader>
        <Badge variant="cyan" className="w-fit">
          <Activity className="h-3 w-3" />
          focus timer
        </Badge>
        <CardTitle className="mt-3">Deep work sprint</CardTitle>
        <CardDescription>Short bursts keep execution sharp and measurable.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-4xl font-semibold tracking-tight text-slate-100">
          {minutes}:{seconds}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
            animate={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setRunning((value) => !value)}>
            {running ? "Pause" : "Start"}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setRunning(false);
              setSecondsLeft(25 * 60);
            }}
          >
            Reset
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SideNavigation({ activeTab, onTabChange }) {
  return (
    <aside className="space-y-3 rounded-2xl glass-panel p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Control</p>
      <nav className="space-y-1.5">
        {SIDE_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => !item.disabled && onTabChange(item.id)}
              disabled={item.disabled}
              className={`w-full rounded-lg px-3 py-2.5 text-left text-sm transition ${
                isActive
                  ? "border border-blue-300/40 bg-blue-500/16 text-blue-100"
                  : "border border-transparent text-slate-400 hover:bg-slate-900/70 hover:text-slate-200"
              } ${item.disabled ? "cursor-not-allowed opacity-50" : ""}`}
            >
              <span className="inline-flex items-center gap-2">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
      <div className="rounded-xl border border-slate-700/55 bg-slate-900/72 p-3">
        <p className="text-xs uppercase tracking-[0.15em] text-slate-500">Crew sync</p>
        <p className="mt-2 text-3xl font-semibold text-blue-200">92%</p>
        <p className="mt-1 text-xs text-slate-500">All systems aligned</p>
      </div>
    </aside>
  );
}

function OverviewTab({ applications, userName, loadingApps, autoSyncStatus }) {
  const recentApps = applications.slice(0, 6);

  return (
    <section className="space-y-4">
      <Card className="relative overflow-hidden bg-slate-950/62">
        <div className="dashboard-wave pointer-events-none" />
        <CardHeader className="relative z-10">
          <Badge className="w-fit">
            <Sparkles className="h-3 w-3" />
            overview
          </Badge>
          <CardTitle className="mt-3 text-4xl hero-display">
            Make every prep
            {" "}
            <span className="text-gradient-blue">count.</span>
          </CardTitle>
          <CardDescription className="max-w-2xl text-base">
            Real-time insights to help your crew practice smarter and perform better. Welcome back,
            {" "}
            {userName}.
          </CardDescription>
        </CardHeader>
        <CardContent className="relative z-10 flex flex-wrap items-center gap-2">
          <Button variant="secondary">
            View crew dashboard
          </Button>
          {autoSyncStatus === "syncing" && (
            <Badge variant="cyan">
              <Loader2 className="h-3 w-3 animate-spin" />
              syncing
            </Badge>
          )}
          {autoSyncStatus === "done" && (
            <Badge variant="green">up to date</Badge>
          )}
        </CardContent>
      </Card>

      {loadingApps && applications.length === 0 ? (
        <Card className="bg-slate-950/62">
          <CardContent className="p-8 text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-300" />
            <p className="mt-3 text-sm text-slate-400">Loading applications...</p>
          </CardContent>
        </Card>
      ) : (
        <StatsOverview applications={applications} />
      )}

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card className="bg-slate-950/62">
          <CardHeader>
            <Badge variant="muted" className="w-fit">recent movement</Badge>
            <CardTitle className="mt-2">Latest application updates</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentApps.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-700/55 p-6 text-sm text-slate-500">
                No applications yet. Open Sync Lab to import your first records.
              </p>
            ) : (
              recentApps.map((application, index) => (
                <ApplicationCard
                  key={application.id || index}
                  application={application}
                  variant="row"
                />
              ))
            )}
          </CardContent>
        </Card>

        <FocusTimer />
      </div>
    </section>
  );
}

function TabContainer({ badge, title, description, children }) {
  return (
    <section className="space-y-4">
      <Card className="bg-slate-950/62">
        <CardHeader>
          <Badge variant="muted" className="w-fit">{badge}</Badge>
          <CardTitle className="mt-2 text-3xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
      </Card>
      {children}
    </section>
  );
}

export default function Dashboard({
  user,
  providerToken,
  providerRefreshToken,
  onSignOut,
}) {
  const [applications, setApplications] = useState([]);
  const [error, setError] = useState(null);
  const [loadingApps, setLoadingApps] = useState(true);
  const [autoSyncStatus, setAutoSyncStatus] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const hasAutoSynced = useRef(false);

  const noToken = !providerToken;
  const userName = user?.email ? user.email.split("@")[0] : "there";

  const loadApplications = async () => {
    setLoadingApps(true);
    try {
      const apps = await getApplications();
      setApplications(apps);
      setError(null);
    } catch (loadError) {
      console.error("Failed to load applications:", loadError);
      setError(
        "Could not load applications. Is the backend running at " +
          (process.env.NEXT_PUBLIC_API_URL || process.env.VITE_API_URL || "http://localhost:8000") +
          "?",
      );
    } finally {
      setLoadingApps(false);
    }
  };

  useEffect(() => {
    loadApplications();
  }, []);

  useEffect(() => {
    if (!providerToken || hasAutoSynced.current) return undefined;
    hasAutoSynced.current = true;

    const runAutoSync = async () => {
      try {
        setAutoSyncStatus("syncing");
        await dailySync(providerToken);
        await loadApplications();
        setAutoSyncStatus("done");
      } catch (syncError) {
        console.warn("Auto-sync failed (non-fatal):", syncError.message);
        setAutoSyncStatus(null);
      }
    };

    runAutoSync();

    if (providerRefreshToken) {
      setupGmailWatch(providerToken, providerRefreshToken).catch((watchError) => {
        console.warn("Gmail watch setup failed (non-fatal):", watchError.message);
      });
    }

    const interval = setInterval(() => {
      dailySync(providerToken)
        .then(() => loadApplications())
        .catch((intervalError) => {
          console.warn("Periodic sync failed:", intervalError.message);
        });
    }, AUTO_SYNC_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [providerToken, providerRefreshToken]);

  return (
    <div className="min-h-screen pb-6 pt-2">
      <TopBar
        user={user}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onSignOut={onSignOut}
      />

      <main className="mx-auto mt-3 w-full max-w-[1400px] px-3 sm:px-4 lg:px-6">
        {(error || noToken) && (
          <div className="mb-4 rounded-xl border border-rose-300/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {noToken && "Gmail token not available. Sign out and sign back in to reconnect."}
            {noToken && error && " "}
            {error && error}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
          <SideNavigation activeTab={activeTab} onTabChange={setActiveTab} />

          <div>
            <AnimatePresence mode="wait">
              {activeTab === "overview" && (
                <motion.div
                  key="overview"
                  variants={TAB_TRANSITION}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={{ duration: 0.32 }}
                >
                  <OverviewTab
                    applications={applications}
                    userName={userName}
                    loadingApps={loadingApps}
                    autoSyncStatus={autoSyncStatus}
                  />
                </motion.div>
              )}

              {activeTab === "applications" && (
                <motion.div
                  key="applications"
                  variants={TAB_TRANSITION}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={{ duration: 0.32 }}
                >
                  <TabContainer
                    badge="pipeline"
                    title="Track your opportunities like a system"
                    description="Search and monitor every application stage with better clarity and speed."
                  >
                    <ApplicationPipeline applications={applications} />
                  </TabContainer>
                </motion.div>
              )}

              {activeTab === "sync" && (
                <motion.div
                  key="sync"
                  variants={TAB_TRANSITION}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={{ duration: 0.32 }}
                >
                  <TabContainer
                    badge="sync lab"
                    title="Keep your workspace fresh automatically"
                    description="Use bulk import once, then rely on daily catch-up for consistent updates."
                  >
                    <SyncPanel
                      providerToken={providerToken}
                      onSyncComplete={loadApplications}
                      disabled={noToken}
                    />
                  </TabContainer>
                </motion.div>
              )}

              {activeTab === "leetcode" && (
                <motion.div
                  key="leetcode"
                  variants={TAB_TRANSITION}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={{ duration: 0.32 }}
                >
                  <TabContainer
                    badge="practice"
                    title="Practice signal and consistency"
                    description="Measure interview prep cadence and improve confidence over time."
                  >
                    <LeetCodeSection />
                  </TabContainer>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
}
