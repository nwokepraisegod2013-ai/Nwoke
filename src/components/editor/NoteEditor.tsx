"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Bold, Italic, Underline as UnderlineIcon, List, ListOrdered, Quote, Code, Heading1, Heading2, Undo, Redo, Sparkles, Share2, Save, LoaderCircle, Highlighter, Search, WandSparkles } from "lucide-react";

type NoteData = { id: string; title: string; content: Record<string, unknown>; plainText: string };
type Action = "Improve writing" | "Summarize" | "Explain" | "Continue writing" | "Generate ideas" | "Translate to French";

export default function NoteEditor({ initialNote }: { initialNote: NoteData }) {
  const [title, setTitle] = useState(initialNote.title);
  const [saveState, setSaveState] = useState("Saved");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit, Underline, Highlight, TaskList, TaskItem.configure({ nested: true }), Placeholder.configure({ placeholder: "Start writing your thoughts… Select text to explore AI actions." })],
    content: initialNote.content,
    editorProps: { attributes: { class: "tiptap" } },
    onSelectionUpdate: ({ editor }) => setSelection(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, " ")),
    onUpdate: () => setSaveState("Unsaved changes"),
  });

  const save = useCallback(async () => {
    if (!editor) return;
    setSaveState("Saving…");
    const content = editor.getJSON();
    const plainText = editor.getText();
    const response = await fetch(`/api/notes/${initialNote.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, content, plainText }) });
    setSaveState(response.ok ? "Saved" : "Save failed");
  }, [editor, initialNote.id, title]);

  useEffect(() => {
    const timer = setTimeout(() => { if (saveState === "Unsaved changes") void save(); }, 900);
    return () => clearTimeout(timer);
  }, [saveState, save]);

  const runAI = async (prompt: string) => {
    if (!editor) return;
    setBusy(true); setAiAnswer("");
    try {
      const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, context: editor.getText() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI request failed");
      setAiAnswer(data.answer);
    } catch (e) { setAiAnswer(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  };

  const applyAnswer = () => {
    if (!editor || !aiAnswer) return;
    if (selection) editor.chain().focus().insertContent(aiAnswer).run();
    else editor.chain().focus().insertContentAt(editor.state.doc.content.size - 1, `\n${aiAnswer}`).run();
    setAiAnswer(""); setSaveState("Unsaved changes");
  };

  const toolbar = [
    { label: "H1", icon: <Heading1 size={16}/>, action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run() },
    { label: "H2", icon: <Heading2 size={16}/>, action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "Bold", icon: <Bold size={16}/>, action: () => editor?.chain().focus().toggleBold().run() },
    { label: "Italic", icon: <Italic size={16}/>, action: () => editor?.chain().focus().toggleItalic().run() },
    { label: "Underline", icon: <UnderlineIcon size={16}/>, action: () => editor?.chain().focus().toggleUnderline().run() },
    { label: "Bullet list", icon: <List size={16}/>, action: () => editor?.chain().focus().toggleBulletList().run() },
    { label: "Numbered list", icon: <ListOrdered size={16}/>, action: () => editor?.chain().focus().toggleOrderedList().run() },
    { label: "Quote", icon: <Quote size={16}/>, action: () => editor?.chain().focus().toggleBlockquote().run() },
    { label: "Code", icon: <Code size={16}/>, action: () => editor?.chain().focus().toggleCodeBlock().run() },
    { label: "Undo", icon: <Undo size={16}/>, action: () => editor?.chain().focus().undo().run() },
    { label: "Redo", icon: <Redo size={16}/>, action: () => editor?.chain().focus().redo().run() },
  ];

  return <div className="editor-layout">
    <div className="editor-column">
      <div className="editor-topline"><span>MY NOTES / DOCUMENT</span><div className="save-indicator"><Save size={13}/>{saveState}</div></div>
      <div className="editor-actions"><button className="tool-button" onClick={() => setAiOpen(!aiOpen)}><Sparkles size={15}/> Ask Nwoke AI</button><button className="tool-button" onClick={async () => { const r = await fetch(`/api/notes/${initialNote.id}/share`, { method: "POST" }); const d = await r.json(); if (r.ok) { await navigator.clipboard.writeText(d.url); alert("Share link copied."); } else alert(d.error); }}><Share2 size={15}/> Share</button></div>
      <input className="note-title" value={title} onChange={e => { setTitle(e.target.value); setSaveState("Unsaved changes"); }} placeholder="Untitled note"/>
      <div className="format-toolbar">{toolbar.map(item => <button key={item.label} title={item.label} onClick={item.action}>{item.icon}</button>)}<span className="toolbar-divider"/><button title="Highlight" onClick={() => editor?.chain().focus().toggleHighlight().run()}><Highlighter size={16}/></button></div>
      <EditorContent editor={editor}/>
      <div className="editor-footer"><span>{editor?.getText().length ?? 0} characters</span><span>{editor?.getText().trim() ? editor.getText().trim().split(/\s+/).length : 0} words</span><span>Private note</span></div>
      {selection && <div className="selection-tools"><span>Selected: “{selection.slice(0, 65)}”</span><button onClick={() => { setAiOpen(true); setAiPrompt(`Explain this selected text: ${selection}`); }}> <WandSparkles size={14}/> Ask AI</button><button onClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent(selection)}`, "_blank", "noopener,noreferrer")}><Search size={14}/> Research</button></div>}
    </div>
    {aiOpen && <aside className="ai-panel"><div className="ai-panel-head"><div><Sparkles size={17}/> <b>Nwoke AI</b></div><button onClick={() => setAiOpen(false)}>×</button></div><p className="muted">Your writing assistant, powered by Gemini.</p><div className="ai-presets">{(["Improve writing", "Summarize", "Explain", "Continue writing", "Generate ideas"] as Action[]).map(a => <button key={a} onClick={() => { setAiPrompt(a); void runAI(a); }}>{a}</button>)}</div><textarea value={aiPrompt} onChange={e => setAiPrompt(e.target.value)} placeholder="Ask anything about this note…"/><button className="button ai-send" disabled={busy || !aiPrompt.trim()} onClick={() => void runAI(aiPrompt)}>{busy ? <LoaderCircle className="spin" size={16}/> : <Sparkles size={16}/>} Generate</button>{aiAnswer && <div className="ai-answer"><b>AI response</b><p>{aiAnswer}</p><button className="button small" onClick={applyAnswer}>Insert into note</button></div>}</aside>}
  </div>;
}
