import React, { useEffect, useMemo, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { marked } from "marked";
import { FileText, Folder, Plus, Search, History, LogOut, RotateCcw, GitCompare, Trash2, Save, X, BookOpen } from "lucide-react";

const API = "/api";
const getToken = () => localStorage.getItem("doctrack_token");
async function request(path, options = {}) {
  const res = await fetch(API + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}), ...(options.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}
function Auth({ onAuth }) {
  const [mode, setMode] = useState("login"), [name, setName] = useState(""), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault(); setError("");
    try {
      const data = await request(`/auth/${mode}`, { method: "POST", body: JSON.stringify({ name, email, password }) });
      localStorage.setItem("doctrack_token", data.token); onAuth(data.user);
    } catch (err) { setError(err.message); }
  }
  return <div className="auth-wrap"><form className="auth-card" onSubmit={submit}>
    <div className="brand-mark"><BookOpen size={24}/></div><h1>DocTrack</h1><p className="muted">Your team's notes, organized and versioned.</p>
    <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
    {mode === "register" && <input placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} required />}
    <input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required />
    <input type="password" placeholder="Password (minimum 6 characters)" value={password} onChange={e=>setPassword(e.target.value)} minLength="6" required />
    {error && <div className="error">{error}</div>}
    <button className="primary full">{mode === "login" ? "Log in" : "Create account"}</button>
    <p className="switch">{mode === "login" ? "New to DocTrack?" : "Already registered?"} <button type="button" className="link" onClick={()=>setMode(mode==="login"?"register":"login")}>{mode==="login"?"Create an account":"Log in"}</button></p>
  </form></div>;
}
function App() {
  const [user,setUser]=useState(null), [docs,setDocs]=useState([]), [folders,setFolders]=useState([]);
  const [selected,setSelected]=useState(null), [title,setTitle]=useState(""), [content,setContent]=useState("");
  const [folderId,setFolderId]=useState(""), [query,setQuery]=useState(""), [versions,setVersions]=useState([]);
  const [showHistory,setShowHistory]=useState(false), [compareA,setCompareA]=useState(""), [compareB,setCompareB]=useState("");
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(""), [error,setError]=useState("");
  useEffect(()=>{ if(getToken()) request("/me").then(d=>setUser(d.user)).catch(()=>localStorage.removeItem("doctrack_token")); },[]);
  useEffect(()=>{ if(user) refresh(); },[user,query]);
  async function refresh(){ try { const [d,f]=await Promise.all([request(`/documents?q=${encodeURIComponent(query)}`),request("/folders")]); setDocs(d); setFolders(f); } catch(e){setError(e.message);} }
  function notify(text){setMessage(text);setTimeout(()=>setMessage(""),2500);}
  async function openDoc(id){try{const d=await request(`/documents/${id}`);setSelected(d);setTitle(d.title);setContent(d.content);setFolderId(d.folder_id?String(d.folder_id):"");setShowHistory(false);}catch(e){setError(e.message);}}
  function newDoc(){setSelected(null);setTitle("Untitled document");setContent("# New document\\n\\nStart writing in Markdown...");setFolderId("");setShowHistory(false);}
  async function saveDoc(){setBusy(true);setError("");try{
    const payload={title:title.trim()||"Untitled document",content,folder_id:folderId||null};
    const d=selected?await request(`/documents/${selected.id}`,{method:"PUT",body:JSON.stringify(payload)}):await request("/documents",{method:"POST",body:JSON.stringify(payload)});
    setSelected(d);setTitle(d.title);await refresh();notify("Saved successfully. A version snapshot was created.");
  }catch(e){setError(e.message);}finally{setBusy(false);}}
  async function createFolder(){const name=prompt("Folder name:");if(!name?.trim())return;try{await request("/folders",{method:"POST",body:JSON.stringify({name})});await refresh();notify("Folder created.");}catch(e){setError(e.message);}}
  async function loadHistory(){if(!selected)return;try{const v=await request(`/documents/${selected.id}/versions`);setVersions(v);setShowHistory(true);if(v.length>1){setCompareA(String(v[1].id));setCompareB(String(v[0].id));}}catch(e){setError(e.message);}}
  async function restore(id){if(!confirm("Restore this version? The current content will be preserved as an earlier version."))return;try{const d=await request(`/documents/${selected.id}/restore/${id}`,{method:"POST"});setSelected(d);setTitle(d.title);setContent(d.content);await loadHistory();await refresh();notify("Version restored as a new version.");}catch(e){setError(e.message);}}
  async function deleteDoc(id){if(!confirm("Delete this document and its version history?"))return;try{await request(`/documents/${id}`,{method:"DELETE"});if(selected?.id===id)newDoc();await refresh();notify("Document deleted.");}catch(e){setError(e.message);}}
  const a=versions.find(v=>String(v.id)===compareA), b=versions.find(v=>String(v.id)===compareB);
  const diff=useMemo(()=>{if(!a||!b)return[];const aa=a.content.split(/(\s+)/),bb=b.content.split(/(\s+)/);let out=[],i=0,j=0;while(i<aa.length||j<bb.length){if(aa[i]===bb[j]){out.push({t:aa[i]||"",k:"same"});i++;j++;}else if(j<bb.length&&(!aa.slice(i+1).includes(bb[j])||i>=aa.length)){out.push({t:bb[j],k:"add"});j++;}else{out.push({t:aa[i]||"",k:"del"});i++;}}return out;},[a,b]);
  function logout(){localStorage.removeItem("doctrack_token");setUser(null);setSelected(null);}
  if(!user)return <Auth onAuth={setUser}/>;
  return <div className="app-shell">
    <aside className="sidebar"><div className="logo"><span className="brand-mark"><BookOpen size={21}/></span><span>DocTrack</span></div>
      <div className="workspace-label">WORKSPACE</div><button className="side-action" onClick={newDoc}><Plus size={17}/> New document</button><button className="side-action" onClick={createFolder}><Folder size={17}/> New folder</button>
      <div className="workspace-label list-label">FOLDERS</div>{folders.map(f=><div className="folder-row" key={f.id}><Folder size={15}/>{f.name}</div>)}
      <div className="sidebar-bottom"><div className="avatar">{user.name?.[0]?.toUpperCase()}</div><div className="user-meta"><b>{user.name}</b><small>{user.email}</small></div><button className="icon-btn" title="Log out" onClick={logout}><LogOut size={17}/></button></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><div className="eyebrow">PERSONAL WORKSPACE</div><h2>Documents</h2></div><div className="search-box"><Search size={17}/><input placeholder="Search documents..." value={query} onChange={e=>setQuery(e.target.value)}/></div></header>
      <div className="content-grid">
        <section className="document-list"><div className="section-head"><h3>All documents <span className="count">{docs.length}</span></h3><button className="small-primary" onClick={newDoc}><Plus size={15}/> New</button></div>
          {docs.length===0?<div className="empty-list"><FileText size={28}/><b>No documents yet</b><span>Create your first Markdown note.</span></div>:docs.map(d=><button className={`doc-row ${selected?.id===d.id?"active":""}`} key={d.id} onClick={()=>openDoc(d.id)}><FileText size={18}/><span className="doc-info"><b>{d.title}</b><small>{d.folder_name||"Unfiled"} · {new Date(d.updated_at+"Z").toLocaleDateString()}</small></span></button>)}
        </section>
        <section className="editor-panel">
          {selected!==null||title?<><div className="editor-heading"><div className="title-area"><input className="title-input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Document title"/><select value={folderId} onChange={e=>setFolderId(e.target.value)}><option value="">No folder</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></div><div className="editor-actions"><button className="outline-btn" onClick={loadHistory} disabled={!selected}><History size={16}/> History</button><button className="primary" onClick={saveDoc} disabled={busy}><Save size={16}/> {busy?"Saving...":"Save"}</button>{selected&&<button className="icon-btn danger" title="Delete document" onClick={()=>deleteDoc(selected.id)}><Trash2 size={17}/></button>}</div></div>
          {error&&<div className="error inline-error">{error}<button onClick={()=>setError("")}><X size={14}/></button></div>}
          <div className="work-area"><div className="editor-column"><div className="pane-label">MARKDOWN EDITOR</div><CodeMirror value={content} height="430px" extensions={[markdown()]} onChange={setContent} basicSetup={{lineNumbers:true,foldGutter:true}}/></div><div className="preview-column"><div className="pane-label">LIVE PREVIEW</div><article className="markdown-preview" dangerouslySetInnerHTML={{__html:marked.parse(content||"")}}/></div></div>
          {showHistory&&<div className="history-panel"><div className="history-title"><div><h3><History size={18}/> Version history</h3><p>Each save creates a version snapshot.</p></div><button className="icon-btn" onClick={()=>setShowHistory(false)}><X size={18}/></button></div>
            <div className="history-layout"><div className="version-list">{versions.map(v=><div className="version-row" key={v.id}><div><b>Version {v.version_number}</b><small>{new Date(v.created_at+"Z").toLocaleString()}</small><small>{v.title}</small></div><button className="outline-btn" onClick={()=>restore(v.id)}><RotateCcw size={14}/> Restore</button></div>)}</div>
              <div className="compare-box"><h4><GitCompare size={16}/> Compare versions</h4><div className="select-row"><label>Older<select value={compareA} onChange={e=>setCompareA(e.target.value)}>{versions.map(v=><option key={v.id} value={v.id}>V{v.version_number}</option>)}</select></label><label>Newer<select value={compareB} onChange={e=>setCompareB(e.target.value)}>{versions.map(v=><option key={v.id} value={v.id}>V{v.version_number}</option>)}</select></label></div><div className="diff-view">{diff.length?diff.map((x,i)=><span key={i} className={`diff-${x.k}`}>{x.t}</span>):"Select two versions to compare."}</div><div className="diff-legend"><span className="diff-add">Added</span><span className="diff-del">Removed</span></div></div></div>
          </div>}</>:<div className="welcome"><div className="welcome-icon"><BookOpen size={32}/></div><h2>Your team's knowledge, in one place.</h2><p>Create a document to start writing. Every save is preserved in version history.</p><button className="primary" onClick={newDoc}><Plus size={17}/> Create your first document</button></div>}
        </section>
      </div>
      {message&&<div className="toast">{message}</div>}
    </main>
  </div>;
}
export default App;
