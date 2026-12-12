
const fs=require('fs');
const rv=JSON.parse(fs.readFileSync('.krillion-re/api/reveal_today.json','utf8'));
const pop=JSON.parse(fs.readFileSync('.krillion-re/api/pop_today.json','utf8'));
for(const p of rv.prompts){
  const counts=pop.prompts[p.id]||{};
  let total=0; for(const v of Object.values(counts)) total+=v;
  const rows=p.answers.map(a=>({a:a.answer,t:a.tier,c:counts[a.answer]??null}));
  const withC=rows.filter(r=>r.c!==null);
  console.log('\n== '+p.id+' answers='+rows.length+' withCount='+withC.length+' totalSubs='+total);
  const byT={};
  for(const r of withC){(byT[r.t]??=[]).push(r);}
  for(const t of ['plankton','tooclever','schooler','rare','deepcut','krillion']){
    const l=byT[t]; if(!l) continue;
    l.sort((x,y)=>y.c-x.c);
    console.log('  '+t.padEnd(9),'n='+String(l.length).padStart(6),'count range',l[0].c+'..'+l[l.length-1].c,
      'share%',(100*l.reduce((s,r)=>s+r.c,0)/total).toFixed(2));
  }
  // rank-position hypothesis: sort all by count desc, print cumulative share at tier boundaries
  withC.sort((x,y)=>y.c-x.c);
  let cum=0; const marks=[];
  let prev=null;
  for(const r of withC){ cum+=r.c; if(r.t!==prev){marks.push({t:r.t,atRank:marks.reduce((s,m)=>s,0),cumShare:(cum/total).toFixed(4),count:r.c}); prev=r.t;} }
  console.log('  boundary cumshares:',JSON.stringify(marks));
}
