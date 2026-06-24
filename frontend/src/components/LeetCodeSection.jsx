"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { Activity, Flame, Loader2 } from "lucide-react";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

const USERNAME = "rushi_jhala";

const getDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function LeetCodeSection() {
  const chartRef = useRef(null);
  const containerRef = useRef(null);
  const chartInstanceRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ totalSubmissions: 0, activeDays: 0, maxDay: 0 });

  useEffect(() => {
    let resizeHandler = null;

    const initChart = (calendarData) => {
      if (!chartRef.current) return;

      const endDate = new Date();
      const calendars = [];
      const series = [];
      let leftOffset = 10;
      const monthLabels = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];

      for (let index = 0; index < 12; index += 1) {
        let year = endDate.getFullYear();
        let month = endDate.getMonth() - 11 + index;
        if (month < 0) {
          month += 12;
          year -= 1;
        }

        const monthStart = new Date(year, month, 1);
        const monthEnd = new Date(year, month + 1, 0);
        const dayOffset = monthStart.getDay();
        const weekCount = Math.ceil((monthEnd.getDate() + dayOffset) / 7);

        calendars.push({
          top: 20,
          left: leftOffset,
          cellSize: [14, 14],
          range: [getDateKey(monthStart), getDateKey(monthEnd)],
          splitLine: { show: false },
          yearLabel: { show: false },
          dayLabel: { show: false },
          monthLabel: {
            nameMap: monthLabels,
            fontSize: 11,
            color: "#90a5cc",
            position: "start",
            margin: 8,
          },
          itemStyle: {
            color: "#111c2e",
            borderWidth: 2,
            borderColor: "#081124",
          },
        });

        series.push({
          type: "heatmap",
          coordinateSystem: "calendar",
          calendarIndex: index,
          data: [],
          itemStyle: {
            borderRadius: 3,
            borderColor: "#081124",
            borderWidth: 2,
          },
        });

        leftOffset += weekCount * 14 + 12;
      }

      if (containerRef.current) {
        containerRef.current.style.width = `${leftOffset + 18}px`;
      }

      const startDate = new Date(endDate.getFullYear(), endDate.getMonth() - 11, 1);
      const lastDate = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0);
      const chartData = [];
      const chartMap = new Map();

      let cursor = new Date(startDate);
      while (cursor <= lastDate) {
        const key = getDateKey(cursor);
        const entry = [key, 0];
        chartData.push(entry);
        chartMap.set(key, entry);
        cursor.setDate(cursor.getDate() + 1);
      }

      let totalSubmissions = 0;
      let activeDays = 0;
      let maxDay = 0;

      Object.entries(calendarData).forEach(([unixTime, count]) => {
        const date = new Date(Number(unixTime) * 1000);
        const key = getDateKey(date);
        const row = chartMap.get(key);
        if (row) {
          row[1] = count;
          totalSubmissions += count;
          if (count > 0) activeDays += 1;
          if (count > maxDay) maxDay = count;
        }
      });

      setStats({ totalSubmissions, activeDays, maxDay });

      series.forEach((item) => {
        item.data = chartData;
      });

      const chart = echarts.init(chartRef.current);
      chartInstanceRef.current = chart;
      chart.setOption({
        backgroundColor: "transparent",
        tooltip: {
          position: "top",
          formatter: (params) => `${params.data[1]} submissions on ${params.data[0]}`,
          backgroundColor: "#0b1324",
          textStyle: { color: "#e8f0ff", fontSize: 12 },
          borderColor: "rgba(130, 173, 255, 0.4)",
          borderWidth: 1,
          padding: [8, 12],
        },
        visualMap: {
          type: "piecewise",
          show: false,
          pieces: [
            { min: 12, color: "#2ddd7e" },
            { min: 7, max: 11, color: "#22c55e" },
            { min: 3, max: 6, color: "#57d4ff" },
            { min: 1, max: 2, color: "#4d82ff" },
            { value: 0, color: "#1e2a44" },
          ],
        },
        calendar: calendars,
        series,
      });

      resizeHandler = () => chart.resize();
      window.addEventListener("resize", resizeHandler);
    };

    fetch(`https://alfa-leetcode-api.onrender.com/${USERNAME}/calendar`)
      .then((response) => response.json())
      .then((data) => {
        let calendarData = data.submissionCalendar;
        if (typeof calendarData === "string") {
          calendarData = JSON.parse(calendarData);
        }
        setError(null);
        initChart(calendarData || {});
      })
      .catch((fetchError) => {
        console.error("LeetCode data fetch failed:", fetchError);
        setError("Could not load LeetCode activity.");
      })
      .finally(() => setLoading(false));

    return () => {
      if (resizeHandler) {
        window.removeEventListener("resize", resizeHandler);
      }
      chartInstanceRef.current?.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  const consistencyScore = useMemo(() => {
    if (stats.activeDays === 0) return 0;
    return Math.min(100, Math.round((stats.activeDays / 365) * 100 * 4));
  }, [stats.activeDays]);

  if (error) {
    return (
      <Card className="bg-slate-950/65">
        <CardContent className="p-8 text-center text-sm text-slate-400">{error}</CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-slate-950/65">
      <CardHeader>
        <Badge variant="cyan" className="w-fit">
          <Activity className="h-3 w-3" />
          practice signal
        </Badge>
        <CardTitle className="mt-3 text-2xl">Consistency builds confidence</CardTitle>
        <CardDescription>
          Track your interview-prep rhythm across the last 12 months.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-700/55 bg-slate-900/72 p-3">
            <p className="text-xs uppercase tracking-[0.15em] text-slate-500">Total submissions</p>
            <p className="mt-1 text-2xl font-semibold text-slate-100">{stats.totalSubmissions}</p>
          </div>
          <div className="rounded-xl border border-slate-700/55 bg-slate-900/72 p-3">
            <p className="text-xs uppercase tracking-[0.15em] text-slate-500">Active days</p>
            <p className="mt-1 text-2xl font-semibold text-cyan-200">{stats.activeDays}</p>
          </div>
          <div className="rounded-xl border border-slate-700/55 bg-slate-900/72 p-3">
            <p className="text-xs uppercase tracking-[0.15em] text-slate-500">Consistency score</p>
            <p className="mt-1 text-2xl font-semibold text-lime-200">{consistencyScore}%</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-700/55 bg-slate-900/72 p-3">
          <div ref={containerRef} style={{ minHeight: 210 }}>
            <div ref={chartRef} style={{ height: 210 }} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant="muted">
            <Flame className="h-3 w-3 text-orange-300" />
            max {stats.maxDay} submissions/day
          </Badge>
          {loading && (
            <Badge variant="muted">
              <Loader2 className="h-3 w-3 animate-spin" />
              loading activity
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
