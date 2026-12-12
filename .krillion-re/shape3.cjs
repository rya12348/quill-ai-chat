
const fs=require('fs');
const rv=JSON.parse(fs.readFileSync('.krillion-re/api/reveal_today.json','utf8'));
for(const p of rv.prompts){
  const hist={};
  for(const a of p.answers) hist[a.tier]=(hist[a.tier]||0)+1;
  console.log('\n== '+p.id+' '+p.text);
  console.log('   answers:',p.answers.length,'tiers:',JSON.stringify(hist));
  const byTier={};
  for(const a of p.answers){(byTier[a.tier]??=[]).push(a);}
  for(const t of ['krillion','deepcut','rare','schooler','tooclever','plankton']){
    const list=byTier[t]||[];
    if(!list.length) continue;
    console.log('   '+t+' ('+list.length+') e.g. '+list.slice(0,3).map(a=>a.answer+'/'+(a.aliases||[]).length+'al').join(' | '));
  }
  console.log('   keys of answer0:',Object.keys(p.answers[0]).join(','));
}
const p1=rv.prompts[0];
const soc=['Soccer','soccer','Football','association football','Eton wall game'];
for(const s of soc){
  const hit=p1.answers.find(a=>a.answer.toLowerCase()===s.toLowerCase()||(a.aliases||[]).some(x=>x.toLowerCase()===s.toLowerCase()));
  console.log('lookup',JSON.stringify(s),'->',hit?hit.answer+' ('+hit.tier+' '+hit.score+', '+hit.aliases.length+' aliases)':'MISS');
}
