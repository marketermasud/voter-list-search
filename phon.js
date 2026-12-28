// উচ্চারণভিত্তিক নাম মেলানো — app.js, admin-slip.js ও functions/ সবাই এটাই ব্যবহার করে
/* ================= phonetic search (unchanged core) ================= */
export const TITLES=/(^|\s)(মোঃ|মোহাঃ|মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|মোসাম্মাত|মোছাম্মাৎ|মোহাম্মদ|মোহাম্মাদ|মুহাম্মদ|মৃত|মরহুম|মরহুমা|হাজী|আলহাজ্ব|ডাঃ|মিসেস|শ্রী|শ্রীমতি|মো\.|মোছা\.)(?=\s|$)/g;
export const FEM_SUFFIX=/(খাতুন|খাতুল|বেগম|নেছা|নেসা|বিবি|খানম|বানু|ভানু)/g;
export function core(s){return (s||'').replace(TITLES,' ').replace(/\s+/g,' ').trim();}
export function ph(s){
  s=core(s).normalize('NFC');
  s=s.replace(/য়|য়/g,'\u0001').replace(/ড়|ঢ়|ড়|ঢ়/g,'র');
  s=s.replace(/[ঁ়ঃ‌‍]/g,'').replace(/্য/g,'').replace(/র্/g,'র');
  s=s.replace(/ক্ষ/g,'খ').replace(/জ্ঞ/g,'গ');
  s=s.replace(/্/g,'');
  const m={'ী':'ি','ূ':'ু','ঈ':'ই','ঊ':'উ','ণ':'ন','ড়':'র','ঢ়':'র','য':'জ','শ':'স','ষ':'স','ছ':'স','ৎ':'ত','ঘ':'গ','ঝ':'জ','ঢ':'ড','ধ':'দ','ভ':'ব','ফ':'প','ঠ':'ট','থ':'ত','খ':'ক','ঋ':'রি','ঐ':'ওই','ঔ':'ওউ'};
  s=s.replace(/./g,c=>m[c]??c);
  s=s.replace(/\u0001/g,'য').replace(/(.)\1+/g,'$1');
  return s.replace(/[^ঀ-৿0-9\s]/g,'').replace(/\s+/g,' ').trim();
}
export function lev(a,b,max){ if(a===b) return 0; const la=a.length, lb=b.length; if(Math.abs(la-lb)>max) return max+1;
  let prev=new Array(lb+1); for(let j=0;j<=lb;j++) prev[j]=j;
  for(let i=1;i<=la;i++){ const cur=[i]; let best=i; const ca=a.charCodeAt(i-1);
    for(let j=1;j<=lb;j++){ const v=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(ca===b.charCodeAt(j-1)?0:1)); cur.push(v); if(v<best) best=v; }
    if(best>max) return max+1; prev=cur; }
  return prev[lb]; }
export function sim(qp,tp){
  if(!qp||!tp) return 0;
  if(tp===qp) return 1;
  if(tp.includes(qp)) return .93;
  const qt=qp.split(' '), tt=tp.split(' ');
  let sum=0;
  for(const q of qt){ let best=0;
    for(const t of tt){ if(t===q){best=1;break;}
      if(t.startsWith(q)&&q.length>=2){best=Math.max(best,.9);continue;}
      const mx=q.length<=3?1:(q.length<=6?2:3); const d=lev(q,t,mx);
      if(d<=mx) best=Math.max(best,1-d/Math.max(q.length,t.length)*1.1);
    }
    sum+=best; }
  return Math.max(0,sum/qt.length);
}
// symmetric version for comparing two stored names (both directions must agree)
export const sim2 = (a,b) => Math.min(sim(a,b), sim(b,a));

/* ================= স্লিপ সার্চের সূচি ================= */
// শব্দের প্রথম দুটি ব্যঞ্জন/স্বরবর্ণ — কার-চিহ্নের বানানভেদ এতে বাদ যায়
export const skel = t => t.replace(/[^অ-হৎয়]/g,'').slice(0,2) || t.slice(0,2);
export const skels = p => [...new Set(p.split(' ').filter(Boolean).map(skel))];
export const toEn = s => String(s??'').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
export const toBn = s => String(s??'').replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);
