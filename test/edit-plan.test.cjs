const test=require('node:test'),assert=require('node:assert/strict');
const {createEditPlan,applyEditPlan,lineDiff}=require('../src/edit-plan');
const {sections,extractWhole}=require('../src/whole-note');
test('replacement plan captures immutable content and only applies after source validation',()=>{
 const message={content:'新内容',reference:{filePath:'a.md',text:'原文',from:{line:0,ch:0},to:{line:0,ch:2}}},plan=createEditPlan(message);message.content='后来变了';message.reference.from.line=9;let writes=0,value='原文';const editor={getRange:()=>value,replaceRange:t=>{writes++;value=t;}};
 assert.equal(writes,0);applyEditPlan(editor,plan);assert.equal(value,'新内容');assert.equal(plan.from.line,0);assert.equal(writes,1);assert.throws(()=>applyEditPlan(editor,plan),/已变化/);assert.equal(writes,1);
});
test('line diff faithfully reconstructs both source texts, including blank lines and large fallback',()=>{
 for(const [a,b] of [['a\n旧文\n尾\n','a\n新文\n尾\n'],['','新文'],['<script>\n中文','<img onerror=x>\n中文'],[Array.from({length:600},(_,i)=>'a'+i).join('\n'),Array.from({length:600},(_,i)=>'b'+i).join('\n')]]){const diff=lineDiff(a,b);assert.equal(diff.filter(x=>x.type!=='add').map(x=>x.text).join('\n'),a);assert.equal(diff.filter(x=>x.type!=='remove').map(x=>x.text).join('\n'),b);}
});
test('whole-note and unique chapter reads use latest text and reject ambiguous, missing, oversized or empty content',()=>{
 const text='# A\n最新内容\n## 子节\n子内容\n```md\n# 假标题\n```\n# B\n其他',items=sections(text);assert.equal(items.length,3);assert.equal(extractWhole(text,{sectionKey:items[0].key}),'# A\n最新内容\n## 子节\n子内容\n```md\n# 假标题\n```');assert.match(extractWhole(text.replace('最新内容','再次修改'),{sectionKey:items[0].key}),/再次修改/);assert.throws(()=>extractWhole('# A\n一\n# A\n二',{sectionKey:items[0].key}),/同名/);assert.throws(()=>extractWhole('# B\n二',{sectionKey:items[0].key}),/章节已变化/);assert.throws(()=>extractWhole('长'.repeat(100001)),/未截断/);assert.throws(()=>extractWhole('  '),/为空/);
});
