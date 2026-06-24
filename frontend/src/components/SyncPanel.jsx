"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Clock9,
  DatabaseZap,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { bulkSync, dailySync } from "../lib/api";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

function ProgressBar({ current, total, label }) {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
        <span>{label}</span>
        <span>{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
          initial={{ width: "0%" }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.25 }}
        />
      </div>
    </div>
  );
}

function BulkSyncCard({ providerToken, onSyncComplete, disabled }) {
  const [sinceDate, setSinceDate] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);

  const progressBarData = useMemo(() => {
    if (!progress) return null;
    if (progress.stage === "fetching") {
      return {
        current: progress.current || 0,
        total: progress.total || 1,
        label: "Fetching emails",
      };
    }
    if (progress.stage === "analyzing") {
      return {
        current: progress.current_batch || 0,
        total: progress.total_batches || 1,
        label: "Analyzing batches",
      };
    }
    return null;
  }, [progress]);

  const handleBulkSync = async () => {
    if (!providerToken || !sinceDate) return;
    setRunning(true);
    setProgress({
      stage: "scanning",
      message: "Starting historical import...",
      saved: 0,
      skipped: 0,
      errors: 0,
    });

    try {
      await bulkSync(providerToken, sinceDate, (event) => {
        setProgress((previous) => ({ ...previous, ...event }));
      });
      onSyncComplete();
    } catch (error) {
      setProgress((previous) => ({
        ...previous,
        stage: "error",
        message: error.message || "Bulk sync failed.",
      }));
    } finally {
      setRunning(false);
    }
  };

  const isError = progress?.stage === "error";
  const isDone = progress?.stage === "complete";

  return (
    <Card className="bg-slate-950/66">
      <CardHeader>
        <Badge variant="cyan" className="w-fit">
          <DatabaseZap className="h-3 w-3" />
          bulk backfill
        </Badge>
        <CardTitle className="mt-3 text-2xl">Import historical data</CardTitle>
        <CardDescription>
          Scan older inbox entries and build your full application timeline.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block">
            <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-slate-500">
              Start date
            </span>
            <input
              type="date"
              value={sinceDate}
              onChange={(event) => setSinceDate(event.target.value)}
              disabled={running || disabled}
              className="w-full rounded-xl border border-slate-700/55 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 outline-none [color-scheme:dark] disabled:opacity-50"
            />
          </label>

          <Button
            onClick={handleBulkSync}
            disabled={running || disabled || !sinceDate}
            className="sm:min-w-[146px]"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Importing
              </>
            ) : (
              <>
                <ArrowDownToLine className="h-4 w-4" />
                Start import
              </>
            )}
          </Button>
        </div>

        <AnimatePresence>
          {progress && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mt-4 rounded-xl border border-slate-700/55 bg-slate-900/72 p-4"
            >
              <p className={`text-sm ${isError ? "text-rose-300" : isDone ? "text-lime-300" : "text-slate-200"}`}>
                {progress.message}
              </p>

              {(progress.stage === "analyzing" || isDone) && (
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-400">
                  <span>{progress.saved || 0} saved</span>
                  <span>{progress.skipped || 0} skipped</span>
                  {(progress.errors || 0) > 0 && <span>{progress.errors} errors</span>}
                </div>
              )}

              {progressBarData && (
                <div className="mt-3">
                  <ProgressBar
                    current={progressBarData.current}
                    total={progressBarData.total}
                    label={progressBarData.label}
                  />
                </div>
              )}

              {!running && (
                <button
                  onClick={() => setProgress(null)}
                  className="mt-3 text-xs uppercase tracking-[0.14em] text-slate-500 transition hover:text-slate-300"
                >
                  Dismiss
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
}

function DailySyncCard({ providerToken, onSyncComplete, disabled }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const runDailySync = async () => {
    if (!providerToken) return;
    setRunning(true);
    setResult(null);
    try {
      const response = await dailySync(providerToken);
      setResult(response);
      onSyncComplete();
    } catch (error) {
      setResult({ success: false, message: error.message || "Daily sync failed." });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="bg-slate-950/66">
      <CardHeader>
        <Badge variant="green" className="w-fit">
          <Clock9 className="h-3 w-3" />
          daily catch-up
        </Badge>
        <CardTitle className="mt-3 text-2xl">Sync recent inbox activity</CardTitle>
        <CardDescription>
          Lightweight refresh for the last 48 hours. Use this as your default routine.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button onClick={runDailySync} disabled={running || disabled}>
          {running ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Syncing...
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" />
              Run daily sync
            </>
          )}
        </Button>

        <AnimatePresence>
          {result && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-xl border border-slate-700/55 bg-slate-900/72 p-4"
            >
              <p className={`text-sm ${result.success ? "text-lime-300" : "text-rose-300"}`}>
                {result.message}
              </p>
              {result.success && (
                <span className="mt-2 inline-flex items-center gap-1 text-xs text-slate-400">
                  <CheckCircle2 className="h-3.5 w-3.5 text-lime-300" />
                  {result.saved || 0} new applications
                </span>
              )}
              {!result.success && (
                <span className="mt-2 inline-flex items-center gap-1 text-xs text-rose-300/90">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Check auth token and retry
                </span>
              )}
              <button
                onClick={() => setResult(null)}
                className="mt-3 block text-xs uppercase tracking-[0.14em] text-slate-500 transition hover:text-slate-300"
              >
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
}

export default function SyncPanel({ providerToken, onSyncComplete, disabled }) {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-700/55 bg-slate-950/65 p-4 text-sm text-slate-400">
        <p className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-blue-300" />
          Bulk import once, then rely on daily sync for smooth automatic maintenance.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <BulkSyncCard
          providerToken={providerToken}
          onSyncComplete={onSyncComplete}
          disabled={disabled}
        />
        <DailySyncCard
          providerToken={providerToken}
          onSyncComplete={onSyncComplete}
          disabled={disabled}
        />
      </div>
    </section>
  );
}
