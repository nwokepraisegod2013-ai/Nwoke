"use client";
import { useEffect, useState } from "react";
import { Activity, BrainCircuit, FileText, Folder, RefreshCw } from "lucide-react";

type Stats = { totalNotes: number; favorites: number; aiRequests: number; folders: number; activity: { date: string; activity: number }[]; recentActivity: { id: string; type: string; createdAt: string }[] };
export default function AnalyticsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [updated, setUpdated] = useState(new Date());
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = async () => {
      try { const r = await fetch("/api/analytics", { cache: "no-store" }); if (!r.ok) throw new Error("Unable to load analytics"); const d = await r.json(); if (live) { setStats(d); setUpdated(new Date()); setError(""); } }
      catch (e) { if (live) setError(e instanceof Error ? e.message : "Analytics unavailable"); }
    };
    void load(); const timer = setInterval(load, 10000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  const max = Math.max(1, ...(stats?.activity.map(x => x.activity) || [1]));
  return <div className="page-wrap"><header className="page-header"><div><div className="eyebrow">WORKSPACE INSIGHTS</div><h1>Analytics</h1><p>Understand how your workspace is being used.</p></div><span className="live-pill"><i/> Live · refreshes every 10 seconds</span></header>
    {error && <p className="error-text">{error}</p>}
    {!stats ? <p className="muted">Loading analytics…</p> : <>
      <div className="stats-grid">
        <Stat icon={<FileText/>} label="Total notes" value={stats.totalNotes}/>
        <Stat icon={<Activity/>} label="Favorites" value={stats.favorites}/>
        <Stat icon={<BrainCircuit/>} label="AI requests" value={stats.aiRequests}/>
        <Stat icon={<Folder/>} label="Folders" value={stats.folders}/>
      </div>
      <section className="analytics-card"><div className="section-heading"><div><h2>Workspace activity</h2><p>Recorded actions over the last 7 days</p></div><RefreshCw size={16}/></div><div className="chart">{stats.activity.map(d => <div className="chart-col" key={d.date}><div className="bar-track"><div className="bar" style={{ height: `${Math.max(4, d.activity / max * 100)}%` }} title={`${d.activity} activities`}/></div><small>{new Date(d.date).toLocaleDateString(undefined, { weekday: "short" })}</small><b>{d.activity}</b></div>)}</div></section>
      <p className="muted updated-at">Last updated {updated.toLocaleTimeString()}</p>
    </>}
  </div>;
}
function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) { return <div className="stat-card"><div className="stat-icon">{icon}</div><span>{label}</span><strong>{value}</strong></div>; }
