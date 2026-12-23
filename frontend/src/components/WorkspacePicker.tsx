"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { api, type User } from "@/lib/api";
import { useLocale } from "@/lib/locale";

type Team = { id: string; name: string; kind: "university" | "organization"; status: "active" | "invited"; role: string; department: string; plan: string | null };
type Workspaces = { current: string | null; items: Team[] };
const copy = {
  en: { title:"Workspace", personal:"Personal", university:"University", organization:"Institution", accept:"Join", decline:"Decline", invite:"Invite a SORES member", department:"Department", sent:"Invitation added to their dashboard.", roles:["Student","Lecturer","Researcher","Team lead"], email:"Member email", error:"Unable to load workspaces" },
  so: { title:"Goobta shaqada", personal:"Shaqsi", university:"Jaamacad", organization:"Hay’ad", accept:"Ku biir", decline:"Diid", invite:"Casuum xubin SORES ah", department:"Waaxda", sent:"Casuumaaddu waxay ka muuqanaysaa akoonka xubinta.", roles:["Arday","Macallin","Cilmi-baare","Hoggaamiye"], email:"Iimaylka xubinta", error:"Goobaha shaqada lama helin" },
  ar: { title:"مساحة العمل", personal:"شخصي", university:"جامعة", organization:"مؤسسة", accept:"انضم", decline:"رفض", invite:"دعوة عضو في SORES", department:"القسم", sent:"أُضيفت الدعوة إلى لوحة العضو.", roles:["طالب","محاضر","باحث","قائد الفريق"], email:"بريد العضو", error:"تعذر تحميل مساحات العمل" },
};

export function WorkspacePicker({user}:{user:User}) {
  const {locale} = useLocale();
  const c = copy[locale];
  const [data,setData] = useState<Workspaces>();
  const [error,setError] = useState("");
  useEffect(() => {
    api<Workspaces>("/workspaces").then(setData).catch(() => setError(c.error));
  }, [c.error]);
  function select(id:string) {
    sessionStorage.setItem("sores.workspace",id);
    sessionStorage.removeItem("sores.chat.pending");
    // A full navigation clears cached records from the previous workspace.
    window.location.replace(new URL("/dashboard", window.location.origin));
  }
  async function respond(id:string,action:"accept"|"decline") {
    try {
      await api("/workspaces",{method:"POST",body:JSON.stringify({id,action})});
      if(action==="accept") select(id);
      else setData(prev => prev && {...prev,items:prev.items.filter(item=>item.id!==id)});
    } catch(e) {setError(e instanceof Error? e.message:c.error);}
  }
  const team = data?.items.find(i=>i.id===data.current);
  return <div className="mx-1 rounded-xl border border-line bg-white p-3 text-sm">
    <label className="block text-xs font-medium text-muted">{c.title}
      <select className="mt-1 w-full truncate bg-white py-1 text-sm font-semibold text-primary" value={data?.current ?? "personal"} disabled={!data} onChange={e=>select(e.target.value)}>
        <option value="personal">{c.personal}</option>
        {data?.items.filter(i=>i.status==="active").map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
    </label>
    <p className="truncate text-xs text-accent">{team ? [c[team.kind],team.department,team.plan].filter(Boolean).join(" · ") : user.plan_usage?.plan}</p>
    {data?.items.filter(i=>i.status==="invited").map(i=><div key={i.id} className="mt-3 border-t border-line pt-2">
      <strong>{i.name}</strong><p>{i.department}</p>
      <button className="me-4 font-semibold text-accent" onClick={()=>respond(i.id,"accept")}>{c.accept}</button>
      <button className="text-muted" onClick={()=>respond(i.id,"decline")}>{c.decline}</button>
    </div>)}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function InviteMember() {
  const {locale} = useLocale();
  const c=copy[locale];
  const [notice,setNotice]=useState("");
  const [team,setTeam]=useState<Team>();
  useEffect(()=>{api<Workspaces>("/workspaces").then(d=>setTeam(d.items.find(i=>i.id===d.current))).catch(()=>setNotice(c.error));},[c.error]);
  const offset=team?.kind==="organization"?2:0;
  return <form className="mb-7 rounded-2xl border border-line bg-white p-5" onSubmit={async e=>{
    e.preventDefault();
    const form=e.currentTarget;
    try {
      await api("/workspaces",{method:"POST",body:JSON.stringify({action:"invite",...Object.fromEntries(new FormData(form))})});
      form.reset();setNotice(c.sent);
    } catch(err){setNotice(err instanceof Error ? err.message:c.error);}
  }}>
    <h2 className="font-display text-lg">{c.invite}</h2>
    <div className="mt-4 flex flex-wrap gap-3 [&>input]:min-w-0 [&>input]:flex-1 [&>input]:basis-44 [&>input]:rounded-xl [&>input]:border [&>input]:border-line [&>input]:p-3">
      <input type="email" name="email" placeholder={c.email} aria-label={c.email} required/>
      <input name="department" maxLength={120} aria-label={c.department} placeholder={c.department}/>
      <select name="role" aria-label={c.invite} className="rounded-xl border border-line px-3 py-2">
        <option value="student">{c.roles[offset]}</option><option value="lecturer">{c.roles[offset+1]}</option>
      </select>
      <button className="rounded-xl bg-accent px-5 py-3 text-white">{c.invite}</button>
    </div>
    <p role="status" className="mt-2 text-sm text-muted">{notice}</p>
  </form>;
}

type Member = {id:string; user:{full_name:string;email:string}; department:string;role:"admin"|"student"|"lecturer"};
type Roster = {count:number;next:string|null;previous:string|null;results:Member[]};

export function WorkspaceMembers() {
  const {locale}=useLocale();
  const c=copy[locale];
  const [page,setPage]=useState(1);
  const [members,setMembers]=useState<Roster>();
  const [error,setError]=useState("");
  const [filter,setFilter]=useState("");
  const [version,setVersion]=useState(0);
  const labels={
    en:["Team members","Search by member or department","Remove","Remove this member from the workspace?","Admin","Back","Next"],
    so:["Xubnaha kooxda","Raadi xubin ama waax","Ka saar","Xubintan ma ka saaraysaa goobta shaqada?","Maamule","Hore","Xiga"],
    ar:["أعضاء الفريق","ابحث عن عضو أو قسم","إزالة","هل تريد إزالة العضو من مساحة العمل؟","مسؤول","السابق","التالي"],
  }[locale];
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(()=>{
      api<Roster>("/institution/members?page="+page+"&search="+encodeURIComponent(filter))
        .then(d=>{if(active) setMembers(d);})
        .catch(()=>{if(active) setError(c.error);});
    },200);
    return ()=>{active=false;clearTimeout(timer);};
  },[page,filter,version,c.error]);
  async function update(id:string,role?:string) {
    if(!role && !window.confirm(labels[3])) return;
    try {
      await api("/institution/members/"+id,role?{method:"PATCH",body:JSON.stringify({role})}:{method:"DELETE"});
      setError("");setVersion(n=>n+1);
      if(!role && members?.results.length===1) setPage(n=>Math.max(1,n-1));
    } catch(e){setError(e instanceof Error?e.message:c.error);}
  }
  const {user}=useAuth();
  const offset=user?.institution?.kind==="organization"?2:0;
  return <section className="mb-7 rounded-2xl border border-line bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-lg">{labels[0]} · {members?.count ?? "…"}</h2>
      <input type="search" aria-label={labels[1]} placeholder={labels[1]} className="max-w-full rounded-xl border border-line px-3 py-2 text-sm" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}/>
    </div>
    {error && <p role="alert">{error}</p>}
    <ul className="mt-3 divide-y divide-line">{members?.results.map(m=>
      <li key={m.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
        <div className="min-w-0 flex-1 basis-52"><strong className="break-words">{m.user.full_name}</strong><p className="break-all text-muted">{m.user.email}</p></div>
        <span className="break-words">{m.department}</span>
        {m.role==="admin" ? <strong>{labels[4]}</strong> : <>
          <select aria-label={m.user.email} value={m.role} onChange={e=>update(m.id,e.target.value)} className="rounded-lg border border-line p-2">
            <option value="student">{c.roles[offset]}</option><option value="lecturer">{c.roles[offset+1]}</option>
          </select>
          <button className="text-red-700" onClick={()=>update(m.id)}>{labels[2]}</button>
        </>}
      </li>)}</ul>
    <div className="flex justify-between text-sm text-accent">
      {members?.previous && <button onClick={()=>setPage(page-1)}>{labels[5]}</button>}
      {members?.next && <button onClick={()=>setPage(page+1)}>{labels[6]}</button>}
    </div>
  </section>;
}
