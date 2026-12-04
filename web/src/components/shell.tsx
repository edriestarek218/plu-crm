"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef } from "react";
import { Bell, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronDown, CircleDollarSign, Headphones, LayoutDashboard, ListChecks, Menu, Pin, Search, Settings, SlidersHorizontal, Users, X } from "lucide-react";
import { logoutAction, setDirectionAction, setSidebarAction } from "@/app/actions";

export type ShellLink = { href:string; label:string; workspace:string };
const icons = {Dashboard:LayoutDashboard,"My Work":ListChecks,Customers:Building2,Sales:BriefcaseBusiness,Service:Headphones,Finance:CircleDollarSign,Reports:ChartNoAxesCombined,Employees:Users,Settings,Studio:SlidersHorizontal};
const arabic:Record<string,string>={Dashboard:"لوحة المعلومات","My Work":"عملي",Customers:"العملاء",Sales:"المبيعات",Service:"خدمة العملاء",Finance:"المالية",Reports:"التقارير",Employees:"الموظفون",Settings:"الإعدادات",Studio:"الاستوديو",Contacts:"جهات الاتصال",Leads:"الفرص",Pipeline:"مسار المبيعات",Tasks:"المهام","Follow-ups":"المتابعات",Inbox:"صندوق الوارد",Tickets:"التذاكر",Channels:"القنوات",Notifications:"الإشعارات",Analytics:"التحليلات",Operations:"العمليات",Access:"الصلاحيات",Supervision:"الإشراف",Organization:"المؤسسة","Sales operations":"عمليات المبيعات","Order references":"مراجع الطلبات",Evidence:"الأدلة",Handover:"التسليم",Targets:"الأهداف","Sales invoices":"فواتير المبيعات",Exceptions:"الاستثناءات","Missing invoices":"الفواتير الناقصة",Reconciliation:"التسوية",Signoff:"الاعتماد",Chocolate:"الشوكولاتة","Financial reports":"التقارير المالية","Data exchange":"تبادل البيانات",Columns:"الأعمدة",Equations:"المعادلات",Coverage:"التغطية"};

export function Shell({productName,organizationName,synthetic,userName,roleLabel,collapsed,rtl,links,children}:{
 productName:string;organizationName:string|null;synthetic:boolean;userName:string;roleLabel:string;collapsed:boolean;rtl:boolean;links:ShellLink[];children:React.ReactNode;
}) {
 const path=usePathname();
 const drawer=useRef<HTMLDialogElement>(null), profile=useRef<HTMLDialogElement>(null), search=useRef<HTMLDialogElement>(null);
 // A manual open/close choice is tied to the page it was made on, so navigating falls back to the active workspace without remounting.
 const [choice,setChoice]=useState<{path:string;name:string}|null>(null);
 const group=choice&&choice.path===path?choice.name:null;
 const setGroup=(name:string)=>setChoice({path,name});
 const [query,setQuery]=useState("");
 const local=(s:string)=>rtl?arabic[s]||s:s;
 const current=links.filter(l=>path===l.href||path.startsWith(l.href+"/")).sort((a,b)=>b.href.length-a.href.length)[0];
 const navLinks=links.filter(l=>l.href!=="/crm/notifications");
 const groups=[...new Set(navLinks.map(l=>l.workspace))];
 const matches=links.filter(l=>local(l.label).toLowerCase().includes(query.trim().toLowerCase()));
 const avatar=<b className="avatar">{userName.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("")}</b>;
 function navigation(mobile:boolean) {
   return <><div className="rail-brand"><b>{productName}</b><span>Powered by ScorTech</span></div>
   <nav aria-label="Workspaces">{groups.map(name=>{
     const items=navLinks.filter(l=>l.workspace===name);
     const Icon=icons[name as keyof typeof icons]||Settings;
     const open=(group??current?.workspace)===name;
     return <div key={name} className="rail-group" data-active={current?.workspace===name}>{items.length===1?
       <Link href={items[0].href} aria-current={current?.href===items[0].href?"page":undefined} title={local(name)} aria-label={local(name)} onClick={()=>drawer.current?.close()}><Icon/><span>{local(name)}</span></Link>:
       <><button aria-expanded={open} aria-label={local(name)} title={local(name)} onClick={()=>setGroup(open?"":name)}><Icon/><span>{local(name)}</span><ChevronDown className="caret"/></button>{open&&<div className="subnav">{items.map(l=><Link key={l.href} href={l.href} aria-current={current?.href===l.href?"page":undefined} onClick={()=>drawer.current?.close()}>{local(l.label)}</Link>)}</div>}</>}</div>
   })}</nav><div className="rail-foot">{mobile?<button onClick={()=>drawer.current?.close()} aria-label="Close"><X/><span>{rtl?"إغلاق":"Close"}</span></button>:<form action={setSidebarAction}><input type="hidden" name="return" value={path}/><input type="hidden" name="collapsed" value={String(!collapsed)}/><button title={collapsed?"Pin navigation":"Unpin navigation"}><Pin/><span>{collapsed?"Pin navigation":"Unpin navigation"}</span></button></form>}
   <button aria-label={userName} onClick={()=>{drawer.current?.close();profile.current?.showModal()}}>{avatar}<span>{userName}</span></button></div></>
 }
 return <div className="app-frame"><a className="skip-link" href="#workspace">Skip to content</a>
 <aside data-sidebar data-collapsed={collapsed} className="app-rail">{navigation(false)}</aside>
 <dialog ref={drawer} className="drawer app-rail" aria-label="Navigation">{navigation(true)}</dialog>
 <header className="app-bar"><button className="mobile-trigger" aria-label="Menu" onClick={()=>drawer.current?.showModal()}><Menu/></button>
 <nav aria-label="Breadcrumb"><span>{organizationName??productName}</span><i>/</i><strong>{local(current?.label??"Dashboard")}</strong></nav>
 <div className="bar-tools"><button title="Search workspaces" onClick={()=>{setQuery("");search.current?.showModal()}}><Search/><span>{rtl?"بحث":"Search"}</span></button>
 {links.some(l=>l.href==="/crm/notifications")&&<Link href="/crm/notifications" aria-label={local("Notifications")} title={local("Notifications")}><Bell/></Link>}
 <form action={setDirectionAction}><input type="hidden" name="return" value={path}/><input type="hidden" name="dir" value={rtl?"ltr":"rtl"}/><button>{rtl?"English":"العربية"}</button></form>
 <button aria-label={userName} onClick={()=>profile.current?.showModal()}>{avatar}</button></div></header>
 <div id="workspace" tabIndex={-1} className="workspace">{synthetic&&<small className="environment">{rtl?"بيئة تجريبية":"Demo workspace"}</small>}{children}</div>
 <dialog ref={profile} className="plu-dialog" aria-label="Profile"><div className="dialog-head"><h2>{userName}</h2><button onClick={()=>profile.current?.close()} aria-label="Close"><X/></button></div><p>{roleLabel} · {organizationName}</p><Link className="block mb-3 underline" href="/account/password" onClick={()=>profile.current?.close()}>{rtl?"تغيير كلمة المرور":"Change password"}</Link><form action={logoutAction}><button className="primary">{rtl?"تسجيل الخروج":"Sign out"}</button></form></dialog>
 <dialog ref={search} className="plu-dialog" aria-label="Search workspaces"><div className="dialog-head"><h2>{rtl?"بحث في مساحات العمل":"Find a workspace"}</h2><button onClick={()=>search.current?.close()} aria-label="Close"><X/></button></div><input aria-label="Search workspaces" autoFocus value={query} onChange={e=>setQuery(e.target.value)}/><div className="search-results">{matches.map(l=><Link key={l.href} href={l.href} onClick={()=>search.current?.close()}>{local(l.label)}<small>{local(l.workspace)}</small></Link>)}{!matches.length&&<p>{rtl?"لا توجد نتائج":"No matching workspaces."}</p>}</div></dialog></div>
}

