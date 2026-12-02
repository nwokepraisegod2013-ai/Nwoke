import Link from "next/link";
import { BriefcaseBusiness, CheckCircle2, FolderKanban, Plus } from "lucide-react";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export default async function BusinessPage() {
  const user = await getAppUser(); if (!user) return null;
  const workspaces = await prisma.businessWorkspace.findMany({ where: { ownerId: user.id }, include: { projects: { include: { tasks: true } } }, orderBy: { createdAt: "desc" } });
  const projects = workspaces.flatMap(w => w.projects);
  const tasks = projects.flatMap(p => p.tasks);
  return <div className="page-wrap"><header className="page-header"><div><div className="eyebrow">PLAN. EXECUTE. GROW.</div><h1>Business hub</h1><p>A focused area for your business operations and projects.</p></div><Link className="button" href="/workspace/business/new"><Plus size={16}/> New workspace</Link></header>
    <div className="stats-grid"><div className="stat-card"><FolderKanban/><span>Projects</span><strong>{projects.length}</strong></div><div className="stat-card"><CheckCircle2/><span>Tasks</span><strong>{tasks.length}</strong></div><div className="stat-card"><BriefcaseBusiness/><span>Workspaces</span><strong>{workspaces.length}</strong></div></div>
    {workspaces.length ? workspaces.map(w => <section className="analytics-card" key={w.id}><h2>{w.name}</h2><p className="muted">{w.description || "Business workspace"}</p>{w.projects.map(p => <div className="project-row" key={p.id}><b>{p.name}</b><span>{p.tasks.length} tasks · {p.status}</span></div>)}</section>) : <div className="empty-state"><BriefcaseBusiness size={34}/><h2>Make space for your business</h2><p>Create a workspace to organize projects and tasks.</p><Link className="button" href="/workspace/business/new">Create business workspace</Link></div>}
  </div>;
}
