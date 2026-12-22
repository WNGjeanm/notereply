const MAX_WHOLE_CHARS=100000;
function sections(text){
 const lines=text.split('\n'),headings=[];let fence=null,offset=0,parents=[];
 for(const line of lines){const mark=/^\s{0,3}(`{3,}|~{3,})/.exec(line);if(mark){if(!fence)fence={char:mark[1][0],length:mark[1].length};else if(mark[1][0]===fence.char&&mark[1].length>=fence.length)fence=null;}
  if(!fence){const h=/^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);if(h){const level=h[1].length,title=h[2];while(parents.length&&parents.at(-1).level>=level)parents.pop();parents.push({level,title});headings.push({level,title,key:JSON.stringify(parents.map(p=>p.title)),label:parents.map(p=>p.title).join(' / '),start:offset});}}
  offset+=line.length+1;
 }
 return headings.map((h,i)=>{const next=headings.slice(i+1).find(x=>x.level<=h.level);return {...h,text:text.slice(h.start,next?.start??text.length).replace(/\n$/,'')};});
}
function extractWhole(text,choice){
 if(choice?.sectionKey){const matches=sections(text).filter(s=>s.key===choice.sectionKey);if(matches.length!==1)throw Error('章节已变化或存在同名章节，请重新点击“当前笔记”选择。');text=matches[0].text;}
 if(text.length>MAX_WHOLE_CHARS)throw Error('笔记或章节超过10万字符，请点击“当前笔记”选择较小章节；未截断正文。');
 if(!text.trim())throw Error('当前笔记或章节为空，请先输入内容。');return text;
}
module.exports={sections,extractWhole,MAX_WHOLE_CHARS};
