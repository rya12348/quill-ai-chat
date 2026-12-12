const fs=require('fs'),path=require('path');
const dir='.krillion-re/chunks';
const want=['17747','37812','12260','17335'];
for(const f of fs.readdirSync(dir)){const s=fs.readFileSync(path.join(dir,f),'utf8');
  for(const id of want){
    const re=new RegExp('[,\\\\]'+id+'[,:]','g');let m;
    while((m=re.exec(s))){
      if(m.index<50) continue;
      console.log('\n##### '+f+' module '+id+' @'+m.index);
      console.log(s.slice(m.index, m.index+1100).replace(/\s+/g,' '));
    }}}