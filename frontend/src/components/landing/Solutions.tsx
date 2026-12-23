"use client";
import { BookIcon, FileIcon, ChartIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
export const kinds = ["individual","university","industries"] as const;
export type Audience = typeof kinds[number];
export const audienceOrder = [1, 0, 2] as const;
const icons = [FileIcon, BookIcon, ChartIcon];
export const words = {
  en: {
    title: "How will you use SORES?", labels: ["Individual","University","Industries"],
    info: ["Personal research, surveys and writing", "Student projects, supervision and approvals", "Research teams, surveys and shared billing"],
  },
  so: {
    title: "Sideed u adeegsanaysaa SORES?", labels: ["Qof gaar ah","Jaamacad","Shirkadaha"],
    info: ["Cilmi-baaris, xog ururin iyo qoraal kuu gaar ah", "Daraasadaha ardayda, kormeerka iyo ansixinta", "Kooxaha cilmi-baarista, sahanno iyo lacag-bixin dhexe"],
  },
  ar: {
    title: "كيف ستستخدم SORES؟", labels: ["فرد","جامعة","القطاعات الصناعية"],
    info: ["الأبحاث الشخصية والاستبيانات والكتابة", "مشاريع الطلاب والإشراف والموافقات", "فرق البحث والاستبيانات والفوترة المركزية"],
  },
};

export function Solutions() {
  const {locale}=useLocale();
  const c=words[locale];
  return <details className="group relative" onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;
  }} onKeyDown={e=>{
    if(e.key==="Escape" && e.currentTarget.open){
      e.stopPropagation();
      e.currentTarget.open=false;
      e.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 py-3 font-medium hover:text-accent min-[1220px]:px-0 min-[1220px]:text-sm [&::-webkit-details-marker]:hidden">
      {({en:"Solutions",so:"Adeegyada",ar:"الحلول"})[locale]}
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 transition-transform group-open:rotate-180"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
    </summary>
    <div className="step-enter rounded-2xl border border-line bg-white p-2 min-[1220px]:absolute min-[1220px]:start-0 min-[1220px]:top-full min-[1220px]:mt-3 min-[1220px]:w-96 min-[1220px]:shadow-lift">
      {audienceOrder.map(i=>{
        const kind = kinds[i];
        const Icon=icons[i];
        return <a key={kind} href={"/pricing?for=" + kind} className="flex gap-3 rounded-xl p-3 text-sm hover:bg-page">
          <Icon className="size-6 shrink-0 text-accent"/>
          <span><strong>{c.labels[i]}</strong><span className="mt-1 block text-muted">{c.info[i]}</span></span>
        </a>;
      })}
    </div>
  </details>;
}
