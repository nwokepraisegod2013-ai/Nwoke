import { UserProfile } from "@clerk/nextjs";
export default function SettingsPage() { return <div className="page-wrap"><div className="eyebrow">PREFERENCES</div><h1>Settings</h1><p className="muted">Manage your account and profile.</p><UserProfile/></div>; }
