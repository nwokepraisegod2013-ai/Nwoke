import Link from "next/link";
import { ArrowRight, BrainCircuit, FileText, BarChart3, BriefcaseBusiness } from "lucide-react";

export default function Home() {
  return <main className="landing">
    <nav className="topbar"><Link className="brand" href="/">Nwoke</Link><div className="navlinks"><Link href="/sign-in">Sign in</Link><Link className="button small" href="/sign-up">Get started <ArrowRight size={15}/></Link></div></nav>
    <section className="hero">
      <div className="eyebrow"><span className="pulse"/> YOUR NOTES. YOUR IDEAS. YOUR BUSINESS.</div>
      <h1>Think clearly.<br/><em>Build boldly.</em></h1>
      <p>Nwoke brings intelligent notes, Gemini AI, research, analytics and business planning into one focused workspace.</p>
      <div className="hero-actions"><Link className="button" href="/sign-up">Create your workspace <ArrowRight size={17}/></Link><Link className="text-link" href="/sign-in">I already have an account</Link></div>
      <div className="preview">
        <div className="preview-side"><b>Nwoke</b><small>WORKSPACE</small><div className="active">â–¤ &nbsp; All notes</div><div>â˜† &nbsp; Favorites</div><div>â–§ &nbsp; Folders</div><div>â—· &nbsp; Recent</div><small>BUSINESS</small><div>â–¦ &nbsp; Overview</div><div>â—« &nbsp; Projects</div><div>âŒ &nbsp; Analytics</div></div>
        <div className="preview-main"><div className="preview-head">Untitled thoughts <span>Saved just now</span></div><h2>Ideas become reality<br/>when you write them down.</h2><p>Welcome to your intelligent workspace. Capture your thoughts, organize your work, and use AI to move ideas forward.</p><div className="ai-card"><BrainCircuit size={18}/><div><b>Ask Nwoke AI</b><small>Summarize, rewrite, brainstorm or explore an ideaâ€¦</small></div></div></div>
      </div>
    </section>
    <section className="features"><div><FileText/><h3>Intelligent notes</h3><p>A powerful rich-text editor with autosave, folders, versions and sharing.</p></div><div><BrainCircuit/><h3>Gemini AI</h3><p>Rewrite, summarize, explain, brainstorm and work with your notes.</p></div><div><BarChart3/><h3>Live analytics</h3><p>Understand note activity, productivity and workspace engagement.</p></div><div><BriefcaseBusiness/><h3>Business workspace</h3><p>Keep projects, tasks and operational thinking alongside your notes.</p></div></section>
    <footer>Â© {new Date().getFullYear()} Nwoke. A workspace for ideas and execution.</footer>
  </main>;
}

