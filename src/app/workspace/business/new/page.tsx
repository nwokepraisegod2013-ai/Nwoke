"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function NewBusinessWorkspace() {
  const [name, setName] = useState(""); const [description, setDescription] = useState(""); const [error, setError] = useState(""); const router = useRouter();
  async function submit(e: React.FormEvent) { e.preventDefault(); const r = await fetch("/api/business", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, description }) }); const d = await r.json(); if (!r.ok) setError(d.error || "Could not create workspace"); else router.push("/workspace/business"); }
  return <div className="page-wrap narrow"><div className="eyebrow">BUSINESS HUB</div><h1>New business workspace</h1><p className="muted">Create a place to organize your business projects.</p><form className="form-card" onSubmit={submit}><label>Workspace name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Nwoke Studio"/></label><label>Description<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this workspace for?"/></label>{error && <p className="error-text">{error}</p>}<button className="button">Create workspace</button></form></div>;
}
