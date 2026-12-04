import Link from "next/link";
import { crmActivity, PERIOD_PRESETS, type ActivityFilters } from "@/server/analytics/crm-activity";
import { describeChange } from "@/server/analytics/change";
import type { Session } from "@/server/access";

export async function ActivityOverview({session,filters}:{session:Session; filters:ActivityFilters}){
  const report=await crmActivity(session,filters);
  if(!report) return null;
  const formatter=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:report.zone});
  const start=Date.parse(formatter.format(report.current.start));
  const last=Date.parse(formatter.format(new Date(report.current.end.getTime()-1)));
  const days=Math.round((last-start)/86400000)+1;
  const peak=Math.max(1,...report.cards.flatMap(c=>c.points.map(p=>p.count)));
  const events=report.cards.flatMap(c=>c.recent.map(r=>({...r,href:c.href+"/"+r.id,label:c.label}))).sort((a,b)=>b.at.getTime()-a.at.getTime()).slice(0,5);
  return <section className="activity" aria-label="Period and activity">
    <form className="period-tools"><label>Period<select name="range" defaultValue={report.key}>{PERIOD_PRESETS.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
    <details open={report.key==="custom"||undefined}><summary>Custom dates</summary><div><label>From<input name="from" type="date" defaultValue={filters.from}/></label><label>Through<input type="date" name="to" defaultValue={filters.to}/></label></div></details>
    {report.canFilter && <><label>Department<select name="department" defaultValue={filters.department}><option value="">All departments</option>{report.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Employee<select name="employee" defaultValue={filters.employee}><option value="">All employees</option>{report.employees.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></>}
    <button className="primary">Apply</button></form>
    {report.error ? <p role="alert">{report.error}</p> : <>
    <div className="activity-grid"><article className="activity-chart"><h2>Customer and lead activity</h2><p>{report.current.label} · {report.zone} · compared with {report.previous.label.toLowerCase()}</p>
    <div className="activity-totals">{report.cards.map((c,i)=>{const change=describeChange(c.value,c.previous);return <div key={c.href}><Link href={c.href}><i style={{background:i?"#d8bd83":"#a7ceaf"}}/>{c.label}</Link><strong>{c.value}</strong><small title={change.detail}>{change.direction==="none"?"% change n/a":(change.direction==="up"?"↑ ":change.direction==="down"?"↓ ":"")+change.label} · previous period {c.previous}</small></div>})}</div>
    {report.cards.some(c=>c.value>0) ? <><svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label={"Daily record creation. Peak daily count "+peak}>{[20,55,90].map(y=><path key={y} d={`M 0 ${y} H 600`} stroke="#ffffff28"/>)}{report.cards.map((c,i)=>{
      return <g key={c.href} fill={i?"#d8bd83":"#a7ceaf"}>{c.points.map(p=>{const index=Math.round((Date.parse(p.day)-start)/86400000);const width=600/days;const h=p.count/peak*80;return <rect key={p.day} x={index*width+i*width/2} y={90-h} width={Math.max(.7,width*.43)} height={h}><title>{p.day} · {c.label} · {p.count}</title></rect>})}</g>})}</svg><div className="chart-dates"><span>{formatter.format(report.current.start)}</span><span>{formatter.format(new Date(report.current.end.getTime()-1))}</span></div></> : <p className="chart-empty">No new records in this period.</p>}</article>
    <article className="recent"><h2>Recent activity</h2>{events.length?events.map(r=><Link key={r.href} href={r.href}><b>{r.name}</b><small>{r.label} · {formatter.format(r.at)}</small></Link>):<p>New customers and leads will appear here when recorded.</p>}</article></div></>}</section>;
}
