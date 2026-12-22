function createEditPlan(message){
 const ref=message.reference;if(!ref?.text||!ref.from||!ref.to)throw Error('替换需要来自编辑模式的笔记选区，请重新选中文字后提问。');
 return {filePath:ref.filePath,from:{...ref.from},to:{...ref.to},expectedText:ref.text,newText:String(message.content),intent:'替换原选区'};
}
function applyEditPlan(editor,plan){
 if(editor.getRange(plan.from,plan.to)!==plan.expectedText)throw Error('原选区内容或位置已变化，未替换任何内容。请重新选取原文后提问。');
 editor.replaceRange(plan.newText,plan.from,plan.to);
}
// Bounded line diff; very large changes fall back to matching prefix/suffix.
function lineDiff(before,after){
 const a=before.split('\n'),b=after.split('\n'),ops=[];let start=0,endA=a.length,endB=b.length;
 while(start<endA&&start<endB&&a[start]===b[start]){ops.push({type:'same',text:a[start++]});}
 while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
 const left=a.slice(start,endA),right=b.slice(start,endB);
 if((left.length+1)*(right.length+1)<=200000){
  const rows=Array.from({length:left.length+1},()=>new Uint32Array(right.length+1));
  for(let i=left.length-1;i>=0;i--)for(let j=right.length-1;j>=0;j--)rows[i][j]=left[i]===right[j]?rows[i+1][j+1]+1:Math.max(rows[i+1][j],rows[i][j+1]);
  let i=0,j=0;while(i<left.length||j<right.length){if(i<left.length&&j<right.length&&left[i]===right[j]){ops.push({type:'same',text:left[i++]});j++;}else if(i<left.length&&(j===right.length||rows[i+1][j]>=rows[i][j+1]))ops.push({type:'remove',text:left[i++]});else ops.push({type:'add',text:right[j++]});}
 }else{for(const text of left)ops.push({type:'remove',text});for(const text of right)ops.push({type:'add',text});}
 for(let i=endA;i<a.length;i++)ops.push({type:'same',text:a[i]});return ops;
}
module.exports={createEditPlan,applyEditPlan,lineDiff};
