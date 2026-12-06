"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BriefcaseBusiness, CheckCircle2, Circle, Clock3, FolderKanban,
  FileText, ListTodo, Loader2, Plus, Search, Trash2, X, CalendarDays,
  ChevronDown, ChevronRight, WalletCards, RefreshCw
} from "lucide-react";

import BusinessMilestones from "./BusinessMilestones";
import BusinessTeamPanel from "./BusinessTeamPanel";

type Assignee = {
  id: string;
  name: string | null;
  email: string | null;
  imageUrl: string | null;
  role: string;
};

type Task = {
  id: string;
  title: string;
  status: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  assigneeId: string | null;
  assignee: {
    id: string;
    name: string | null;
    email: string | null;
    imageUrl: string | null;
  } | null;
  dueDate: string | null;
  createdAt: string;
};

type Project = {
  id: string;
  name: string;
  status: string;
  workspaceId: string;
  createdAt: string;
  tasks: Task[];
};

type Workspace = {
  id: string;
  name: string;
  description: string | null;
  role: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
  isOwner: boolean;
  createdAt?: string;
  projects?: Project[];
};

const projectStatuses = ["ACTIVE", "COMPLETED", "ON_HOLD", "ARCHIVED"];
const taskStatuses = ["TODO", "IN_PROGRESS", "DONE", "BLOCKED"];

function statusLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function dateLabel(value: string | null) {
  if (!value) return "No due date";
  return new Intl.DateTimeFormat("en", {
    day: "numeric", month: "short", year: "numeric"
  }).format(new Date(value));
}

export default function BusinessManager() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceDescription, setWorkspaceDescription] = useState("");
  const [editingWorkspace, setEditingWorkspace] = useState<string | null>(null);
  const [editWorkspaceName, setEditWorkspaceName] = useState("");
  const [editWorkspaceDescription, setEditWorkspaceDescription] = useState("");
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);

  const [projectWorkspace, setProjectWorkspace] = useState("");
  const [projectName, setProjectName] = useState("");
  const [editingProject, setEditingProject] = useState<string | null>(null);
  const [editProjectName, setEditProjectName] = useState("");

  const [taskProject, setTaskProject] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [editingTask, setEditingTask] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskDueDate, setEditTaskDueDate] = useState("");
  const [editTaskPriority, setEditTaskPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [editTaskAssigneeId, setEditTaskAssigneeId] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [assigneesByWorkspace, setAssigneesByWorkspace] = useState<Record<string, Assignee[]>>({});

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showProjectForm, setShowProjectForm] = useState<string | null>(null);
  const [showTaskForm, setShowTaskForm] = useState<string | null>(null);

  const request = useCallback(async (url: string, options?: RequestInit) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
        ...options?.headers,
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The request could not be completed.");
    return data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [workspaceData, projectData] = await Promise.all([
        request("/api/business"),
        request("/api/business/projects"),
      ]);
      const nextWorkspaces: Workspace[] = workspaceData.workspaces || [];
      const nextProjects: Project[] = projectData.projects || [];

      const assigneeEntries = await Promise.all(
        nextWorkspaces.map(async workspace => {
          if (!["OWNER", "ADMIN", "MANAGER"].includes(workspace.role)) {
            return [workspace.id, []] as const;
          }

          const data = await request(
            `/api/business/assignees?workspaceId=${encodeURIComponent(workspace.id)}`
          );

          return [workspace.id, (data.assignees || []) as Assignee[]] as const;
        })
      );

      setAssigneesByWorkspace(Object.fromEntries(assigneeEntries));
      setWorkspaces(nextWorkspaces);
      setProjects(nextProjects);

      setExpanded(previous => {
        const next = { ...previous };
        nextWorkspaces.forEach(workspace => {
          if (next[workspace.id] === undefined) next[workspace.id] = true;
        });
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load business data.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  const allTasks = useMemo(() => projects.flatMap(project => project.tasks || []), [projects]);
  const completedTasks = allTasks.filter(task => task.status === "DONE").length;
  const overdueTasks = allTasks.filter(task =>
    task.dueDate &&
    new Date(task.dueDate).getTime() < new Date(new Date().toDateString()).getTime() &&
    task.status !== "DONE"
  ).length;

  const filteredWorkspaces = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return workspaces;

    return workspaces.map(workspace => {
      const workspaceProjects = projects.filter(project => project.workspaceId === workspace.id);
      const matches = workspaceProjects.filter(project =>
        project.name.toLowerCase().includes(query) ||
        project.tasks.some(task => task.title.toLowerCase().includes(query))
      );

      if (
        workspace.name.toLowerCase().includes(query) ||
        (workspace.description || "").toLowerCase().includes(query)
      ) return workspace;

      return matches.length ? { ...workspace, projects: matches } : null;
    }).filter((workspace): workspace is Workspace => workspace !== null);
  }, [workspaces, projects, search]);

  async function createWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceName.trim()) return;
    setSaving(true);
    setError("");
    try {
      await request("/api/business", {
        method: "POST",
        body: JSON.stringify({
          name: workspaceName.trim(),
          description: workspaceDescription.trim(),
        }),
      });
      setWorkspaceName("");
      setWorkspaceDescription("");
      setShowWorkspaceForm(false);
      setNotice("Workspace created successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create workspace.");
    } finally {
      setSaving(false);
    }
  }

  async function updateWorkspace(e: React.FormEvent) {
    e.preventDefault();

    if (!editingWorkspace || !editWorkspaceName.trim()) return;

    setSaving(true);
    setError("");

    try {
      await request(`/api/business/${editingWorkspace}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editWorkspaceName.trim(),
          description: editWorkspaceDescription.trim(),
        }),
      });

      setEditingWorkspace(null);
      setNotice("Workspace updated successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update workspace.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteWorkspace(id: string, name: string) {
    if (!window.confirm(
      `Delete "${name}" and all its projects and tasks? This cannot be undone.`
    )) return;

    setError("");

    try {
      await request(`/api/business/${id}`, { method: "DELETE" });
      setNotice("Workspace and its projects and tasks deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete workspace.");
    }
  }

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!projectName.trim() || !projectWorkspace) return;
    setSaving(true);
    setError("");
    try {
      await request("/api/business/projects", {
        method: "POST",
        body: JSON.stringify({
          name: projectName.trim(),
          workspaceId: projectWorkspace,
        }),
      });
      setProjectName("");
      setShowProjectForm(null);
      setNotice("Project created successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create project.");
    } finally {
      setSaving(false);
    }
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim() || !taskProject) return;
    setSaving(true);
    setError("");
    try {
      await request("/api/business/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: taskTitle.trim(),
          projectId: taskProject,
          priority: taskPriority,
          assigneeId: taskAssigneeId || null,
          dueDate: taskDueDate
            ? new Date(`${taskDueDate}T12:00:00`).toISOString()
            : null,
        }),
      });
      setTaskTitle("");
      setTaskDueDate("");
      setTaskPriority("MEDIUM");
      setTaskAssigneeId("");
      setShowTaskForm(null);
      setNotice("Task created successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create task.");
    } finally {
      setSaving(false);
    }
  }

  async function saveProject(e: React.FormEvent) {
    e.preventDefault();

    if (!editingProject || !editProjectName.trim()) return;

    setSaving(true);
    setError("");

    try {
      await request(`/api/business/projects/${editingProject}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editProjectName.trim() }),
      });

      setEditingProject(null);
      setNotice("Project name updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update project.");
    } finally {
      setSaving(false);
    }
  }

  async function saveTask(e: React.FormEvent) {
    e.preventDefault();

    if (!editingTask || !editTaskTitle.trim()) return;

    setSaving(true);
    setError("");

    try {
      await request(`/api/business/tasks/${editingTask}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTaskTitle.trim(),
          priority: editTaskPriority,
          assigneeId: editTaskAssigneeId || null,
          dueDate: editTaskDueDate
            ? new Date(`${editTaskDueDate}T12:00:00`).toISOString()
            : null,
        }),
      });

      setEditingTask(null);
      setNotice("Task updated successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update task.");
    } finally {
      setSaving(false);
    }
  }

  async function updateProject(id: string, status: string) {
    setError("");
    try {
      await request(`/api/business/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice("Project status updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update project.");
    }
  }

  async function updateTask(id: string, status: string) {
    setError("");
    try {
      await request(`/api/business/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice("Task status updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update task.");
    }
  }

  async function deleteProject(id: string) {
    if (!window.confirm("Delete this project and all its tasks? This cannot be undone.")) return;
    setError("");
    try {
      await request(`/api/business/projects/${id}`, { method: "DELETE" });
      setNotice("Project and its tasks deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete project.");
    }
  }

  async function deleteTask(id: string) {
    if (!window.confirm("Delete this task?")) return;
    setError("");
    try {
      await request(`/api/business/tasks/${id}`, { method: "DELETE" });
      setNotice("Task deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete task.");
    }
  }

  function toggleWorkspace(id: string) {
    setExpanded(previous => ({ ...previous, [id]: !previous[id] }));
  }

  return (
    <div className="page-wrap business-manager">
      <header className="page-header business-page-header">
        <div>
          <div className="eyebrow">PLAN. EXECUTE. GROW.</div>
          <h1>Business hub</h1>
          <p>Manage your workspaces, projects, tasks and business priorities.</p>
        </div>
        <div className="business-header-actions">
          <button className="button button-secondary" type="button" onClick={() => void load()}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button className="button" type="button" onClick={() => setShowWorkspaceForm(value => !value)}>
            <Plus size={16} /> New workspace
          </button>
        </div>
      </header>

      {error && <div className="business-alert business-alert-error" role="alert">{error}</div>}
      {notice && (
        <div className="business-alert business-alert-success">
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss"><X size={15}/></button>
        </div>
      )}

      {showWorkspaceForm && (
        <form className="business-create-panel" onSubmit={createWorkspace}>
          <div className="business-panel-heading">
            <div><h2>Create a workspace</h2><p>Set up a dedicated space for a business or team.</p></div>
            <button className="business-icon-button" type="button" onClick={() => setShowWorkspaceForm(false)} aria-label="Close"><X size={18}/></button>
          </div>
          <div className="business-form-grid">
            <label>Workspace name
              <input value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} placeholder="e.g. Nwoke Studio" maxLength={100} required />
            </label>
            <label>Description
              <input value={workspaceDescription} onChange={e => setWorkspaceDescription(e.target.value)} placeholder="What is this workspace for?" maxLength={500} />
            </label>
          </div>
          <button className="button" disabled={saving}>{saving ? "Creating..." : "Create workspace"}</button>
        </form>
      )}

      <section className="business-stats-grid">
        <div className="business-stat-card">
          <span className="business-stat-icon blue"><BriefcaseBusiness size={19}/></span>
          <div><span>Workspaces</span><strong>{workspaces.length}</strong></div>
        </div>
        <div className="business-stat-card">
          <span className="business-stat-icon violet"><FolderKanban size={19}/></span>
          <div><span>Projects</span><strong>{projects.length}</strong></div>
        </div>
        <div className="business-stat-card">
          <span className="business-stat-icon green"><ListTodo size={19}/></span>
          <div><span>Tasks completed</span><strong>{completedTasks}<small> / {allTasks.length}</small></strong></div>
        </div>
        <div className="business-stat-card">
          <span className="business-stat-icon amber"><Clock3 size={19}/></span>
          <div><span>Overdue tasks</span><strong>{overdueTasks}</strong></div>
        </div>
      </section>

      <div className="business-content-heading">
        <div><h2>Your workspaces</h2><p>Organize projects and track execution.</p></div>
        <label className="business-search">
          <Search size={17}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workspaces, projects, tasks..." />
        </label>
      </div>

      {loading ? (
        <div className="business-loading"><Loader2 className="business-spinner" size={24}/> Loading your business workspace...</div>
      ) : filteredWorkspaces.length === 0 ? (
        <div className="business-empty">
          <span className="business-empty-icon"><BriefcaseBusiness size={28}/></span>
          <h2>{search ? "No matching results" : "Make space for your business"}</h2>
          <p>{search ? "Try another search term." : "Create your first workspace, then add projects and tasks to organize your operations."}</p>
          {!search && <button className="button" type="button" onClick={() => setShowWorkspaceForm(true)}><Plus size={16}/> Create workspace</button>}
        </div>
      ) : (
        <div className="business-workspace-list">
          {filteredWorkspaces.map(workspace => {
            const workspaceProjects = workspace.projects ||
              projects.filter(project => project.workspaceId === workspace.id);
            const workspaceTasks = workspaceProjects.flatMap(project => project.tasks || []);
            const done = workspaceTasks.filter(task => task.status === "DONE").length;
            const canEditWorkspace = workspace.role === "OWNER" || workspace.role === "ADMIN";
            const canDeleteWorkspace = workspace.isOwner;
            const canManageProjects =
              workspace.role === "OWNER" ||
              workspace.role === "ADMIN" ||
              workspace.role === "MANAGER";
            const workspaceAssignees = assigneesByWorkspace[workspace.id] || [];

            return (
              <section className="business-workspace-card" key={workspace.id}>
                <div className="business-workspace-heading">
                  <button className="business-collapse-button" type="button" onClick={() => toggleWorkspace(workspace.id)}>
                    {expanded[workspace.id] ? <ChevronDown size={19}/> : <ChevronRight size={19}/>}
                  </button>
                  <span className="business-workspace-icon"><BriefcaseBusiness size={20}/></span>
                  <div className="business-workspace-title">
                    <h3>{workspace.name}</h3>
                     <span className="business-role-badge">{statusLabel(workspace.role)}</span>
                    <p>{workspace.description || "Business workspace"} Â· {workspaceProjects.length} projects Â· {workspaceTasks.length} tasks</p>
                  </div>
                  {canEditWorkspace && (<button
                    className="button button-secondary business-small-button"
                    type="button"
                    onClick={() => {
                      setEditingWorkspace(workspace.id);
                      setEditWorkspaceName(workspace.name);
                      setEditWorkspaceDescription(workspace.description || "");
                    }}
                  >
                    Edit
                  </button>)}
                  {canDeleteWorkspace && (<button
                    className="business-icon-button business-delete-button"
                    type="button"
                    onClick={() => void deleteWorkspace(workspace.id, workspace.name)}
                    aria-label={`Delete ${workspace.name}`}
                    title="Delete workspace"
                  >
                    <Trash2 size={16}/>
                  </button>)}
                  {canManageProjects && (<button className="button button-secondary business-add-button" type="button" onClick={() => {
                    setProjectWorkspace(workspace.id);
                    setShowProjectForm(workspace.id);
                  }}><Plus size={15}/> Add project</button>)}
                  <Link
                    className="button button-secondary business-small-button"
                    href={`/workspace/finance?workspaceId=${encodeURIComponent(workspace.id)}`}
                  >
                    <WalletCards size={15}/> Open workspace finance
                  </Link>
                </div>

                {expanded[workspace.id] && (
                  <div className="business-workspace-body">
                    {canEditWorkspace && editingWorkspace === workspace.id && (
                      <form className="business-inline-form" onSubmit={updateWorkspace}>
                        <label>Workspace name
                          <input
                            autoFocus
                            value={editWorkspaceName}
                            onChange={e => setEditWorkspaceName(e.target.value)}
                            maxLength={100}
                            required
                          />
                        </label>
                        <label>Description
                          <input
                            value={editWorkspaceDescription}
                            onChange={e => setEditWorkspaceDescription(e.target.value)}
                            maxLength={500}
                            placeholder="Workspace description"
                          />
                        </label>
                        <button className="button" disabled={saving}>
                          {saving ? "Saving..." : "Save changes"}
                        </button>
                        <button
                          className="button button-secondary"
                          type="button"
                          onClick={() => setEditingWorkspace(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    )}

                    {workspaceTasks.length > 0 && (
                      <div className="business-progress-line">
                        <span>Task completion</span>
                        <strong>{Math.round((done / workspaceTasks.length) * 100)}%</strong>
                        <div className="business-progress-track"><span style={{ width: `${(done / workspaceTasks.length) * 100}%` }}/></div>
                      </div>
                    )}
                    {(workspace.role === "OWNER" || workspace.role === "ADMIN") && (
                      <BusinessTeamPanel
                        workspaceId={workspace.id}
                        actorRole={workspace.role}
                      />
                    )}

                    {canManageProjects && showProjectForm === workspace.id && (
                      <form className="business-inline-form" onSubmit={createProject}>
                        <label>Project name
                          <input autoFocus value={projectName} onChange={e => setProjectName(e.target.value)} placeholder="Enter project name" maxLength={120} required/>
                        </label>
                        <button className="button" disabled={saving}>{saving ? "Saving..." : "Add project"}</button>
                        <button className="business-icon-button" type="button" onClick={() => setShowProjectForm(null)} aria-label="Cancel"><X size={17}/></button>
                      </form>
                    )}

                    {workspaceProjects.length === 0 ? (
                      <div className="business-no-projects">
                        <FolderKanban size={20}/>
                        <span>No projects yet. Add a project to get started.</span>
                      </div>
                    ) : workspaceProjects.map(project => (
                      <article className="business-project-card" key={project.id}>
                        <div className="business-project-heading">
                          <span className="business-project-symbol"><FolderKanban size={18}/></span>
                          <div className="business-project-name">
                            <h4>{project.name}</h4>
                            <span>{project.tasks.length} tasks</span>
                          </div>
                          {canManageProjects && (<button
                            className="button button-secondary business-small-button"
                            type="button"
                            onClick={() => {
                              setEditingProject(project.id);
                              setEditProjectName(project.name);
                            }}
                          >
                            Edit
                          </button>)}
                          {canManageProjects ? (
  <select aria-label={`Status for ${project.name}`} value={project.status} onChange={e => void updateProject(project.id, e.target.value)}>
    {projectStatuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
  </select>
) : (
  <span className="business-readonly-status">{statusLabel(project.status)}</span>
)}
                          {canManageProjects && (<button className="business-icon-button business-delete-button" type="button" onClick={() => void deleteProject(project.id)} aria-label={`Delete ${project.name}`}><Trash2 size={16}/></button>)}
                          {canManageProjects && (<button className="button button-secondary business-small-button" type="button" onClick={() => {
                            setTaskProject(project.id);
                            setTaskPriority("MEDIUM");
                            setTaskAssigneeId("");
                            setShowTaskForm(project.id);
                          }}><Plus size={14}/> Add task</button>)}
                          <Link
                            className="button button-secondary business-small-button"
                            href={`/workspace/business/projects/${project.id}/notes`}
                          >
                            <FileText size={14}/> Notes
                          </Link>
                        </div>

                        {canManageProjects && editingProject === project.id && (
                          <form className="business-inline-form" onSubmit={saveProject}>
                            <label>Project name
                              <input
                                autoFocus
                                value={editProjectName}
                                onChange={e => setEditProjectName(e.target.value)}
                                maxLength={120}
                                required
                              />
                            </label>
                            <button className="button" disabled={saving}>
                              {saving ? "Saving..." : "Save project"}
                            </button>
                            <button
                              className="button button-secondary"
                              type="button"
                              onClick={() => setEditingProject(null)}
                            >
                              Cancel
                            </button>
                          </form>
                        )}

                        {canManageProjects && showTaskForm === project.id && (
                          <form className="business-inline-form business-task-form" onSubmit={createTask}>
                            <label>Task title
                              <input autoFocus value={taskTitle} onChange={e => setTaskTitle(e.target.value)} placeholder="What needs to be done?" maxLength={200} required/>
                            </label>
                            <label>Due date
                              <input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)}/>
                            </label>
                            <label>Priority
                              <select value={taskPriority} onChange={e => setTaskPriority(e.target.value as typeof taskPriority)}>
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                                <option value="URGENT">Urgent</option>
                              </select>
                            </label>
                            <label>Assign to
                              <select value={taskAssigneeId} onChange={e => setTaskAssigneeId(e.target.value)}>
                                <option value="">Unassigned</option>
                                {workspaceAssignees.map(person => (
                                  <option key={person.id} value={person.id}>
                                    {person.name || person.email || "Workspace member"}{person.role === "OWNER" ? " (Owner)" : ""}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button className="button" disabled={saving}>{saving ? "Saving..." : "Add task"}</button>
                            <button className="business-icon-button" type="button" onClick={() => setShowTaskForm(null)} aria-label="Cancel"><X size={17}/></button>
                          </form>
                        )}

                        <BusinessMilestones projectId={project.id} canManage={canManageProjects} />

                        {project.tasks.length > 0 && (
                          <div className="business-task-list">
                            {project.tasks.map(task => (
                              <div className="business-task-row" key={task.id}>
                                <span className={`business-task-check ${task.status === "DONE" ? "is-done" : ""}`}>
                                  {task.status === "DONE" ? <CheckCircle2 size={18}/> : <Circle size={18}/>}
                                </span>
                                {canManageProjects && editingTask === task.id ? (
                                  <form className="business-inline-form business-task-form" onSubmit={saveTask}>
                                    <label>Task title
                                      <input
                                        autoFocus
                                        value={editTaskTitle}
                                        onChange={e => setEditTaskTitle(e.target.value)}
                                        maxLength={200}
                                        required
                                      />
                                    </label>
                                    <label>Due date
                                      <input
                                        type="date"
                                        value={editTaskDueDate}
                                        onChange={e => setEditTaskDueDate(e.target.value)}
                                      />
                                    </label>
                                    <label>Priority
                                      <select
                                        value={editTaskPriority}
                                        onChange={e => setEditTaskPriority(e.target.value as typeof editTaskPriority)}
                                      >
                                        <option value="LOW">Low</option>
                                        <option value="MEDIUM">Medium</option>
                                        <option value="HIGH">High</option>
                                        <option value="URGENT">Urgent</option>
                                      </select>
                                    </label>
                                    <label>Assign to
                                      <select
                                        value={editTaskAssigneeId}
                                        onChange={e => setEditTaskAssigneeId(e.target.value)}
                                      >
                                        <option value="">Unassigned</option>
                                        {workspaceAssignees.map(person => (
                                          <option key={person.id} value={person.id}>
                                            {person.name || person.email || "Workspace member"}{person.role === "OWNER" ? " (Owner)" : ""}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <button className="button" disabled={saving}>
                                      {saving ? "Saving..." : "Save"}
                                    </button>
                                    <button
                                      className="button button-secondary"
                                      type="button"
                                      onClick={() => setEditingTask(null)}
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <>
                                    <span className={`business-task-title ${task.status === "DONE" ? "is-done" : ""}`}>{task.title}</span>
                                    <span className={`business-task-priority priority-${task.priority.toLowerCase()}`}>
                                      {statusLabel(task.priority)}
                                    </span>
                                    <span className="business-task-assignee" title={task.assignee?.email || undefined}>
                                      {task.assignee?.name || task.assignee?.email || "Unassigned"}
                                    </span>
                                    <span className="business-task-date"><CalendarDays size={13}/>{dateLabel(task.dueDate)}</span>
                                    {canManageProjects && (<button
                                      className="button button-secondary business-small-button"
                                      type="button"
                                      onClick={() => {
                                        setEditingTask(task.id);
                                        setEditTaskTitle(task.title);
                                        setEditTaskDueDate(task.dueDate ? task.dueDate.slice(0, 10) : "");
                                        setEditTaskPriority(task.priority || "MEDIUM");
                                        setEditTaskAssigneeId(task.assigneeId || "");
                                      }}
                                    >
                                      Edit
                                    </button>)}
                                  </>
                                )}
                                {canManageProjects ? (
  <>
    <select aria-label={`Status for ${task.title}`} value={task.status} onChange={e => void updateTask(task.id, e.target.value)}>
      {taskStatuses.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
    </select>
    <button className="business-icon-button business-delete-button" type="button" onClick={() => void deleteTask(task.id)} aria-label={`Delete ${task.title}`}><Trash2 size={15}/></button>
  </>
) : (
  <span className="business-readonly-status">{statusLabel(task.status)}</span>
)}
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <div className="business-finance-link">
        <div className="business-finance-icon"><WalletCards size={21}/></div>
        <div><strong>Business financial intelligence</strong><p>Track income, expenses, budgets and cash flow alongside your business operations.</p></div>
        <Link href="/workspace/finance">Open finance <ChevronRight size={16}/></Link>
      </div>
    </div>
  );
}
