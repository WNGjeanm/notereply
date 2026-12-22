const test=require('node:test'),assert=require('node:assert/strict');
const {buildMessages,DEFAULTS}=require('../src/core');
const pair=(reference,attachments=[])=>[{role:'user',content:'此前问题',reference,attachments},{role:'assistant',content:'此前回答',status:'done'}];
const bytes=s=>new TextEncoder().encode(s);
test('same note text and attachments appear once while historical questions still reference their material',async()=>{
 const ref={filePath:'材料.md',text:'UNIQUE_SOURCE_重要业务约束'},a={id:'a',kind:'text',name:'材料.md',storagePath:'NoteReply/attachments/a.txt'};let loads=0;
 const messages=await buildMessages(DEFAULTS,pair(ref,[a]),{role:'user',content:'继续比较',reference:ref,attachments:[a]},async()=>{loads++;return bytes(ref.text);});
 assert.equal(loads,1);assert.equal(JSON.stringify(messages).split(ref.text).length-1,1);assert.equal(messages.length,4);assert.equal(messages.contextInfo.historyIncluded,1);assert.equal(messages.contextInfo.materials.length,1);assert.equal(messages.contextInfo.deduplicated,3);assert.match(JSON.stringify(messages[1]),/资料 M1/);
});
test('different versions of the same file stay distinct and source names remain visible',async()=>{
 const messages=await buildMessages(DEFAULTS,pair({filePath:'a.md',text:'旧版约束'}),{role:'user',content:'比较两个版本',reference:{filePath:'a.md',text:'新版约束'}},async()=>{});
 assert.match(JSON.stringify(messages),/旧版约束/);assert.match(JSON.stringify(messages),/新版约束/);assert.equal(messages.contextInfo.materials.length,2);
});
test('history attachment text participates in the budget and rounds are omitted whole with an explanation',async()=>{
 const history=[...pair(null,[{kind:'text',name:'巨大历史附件'}]),...pair(null)];let loads=0;
 const messages=await buildMessages(DEFAULTS,history,{role:'user',content:'本轮必须完整'},async()=>{loads++;return bytes('很长'.repeat(5000));},{textChars:3000,historyChars:1000});
 assert.equal(loads,1);assert.equal(messages.contextInfo.historyIncluded,1);assert.equal(messages.contextInfo.historyOmitted,1);assert.equal(messages.length,4);assert.match(messages[0].content,/未发送更早/);assert.match(JSON.stringify(messages),/本轮必须完整/);assert(!JSON.stringify(messages).includes('很长'));assert(messages.contextInfo.textChars<=3000);
});
test('oversized current material fails without silent truncation',async()=>{
 await assert.rejects(()=>buildMessages(DEFAULTS,[],{role:'user',content:'当前问题',attachments:[{kind:'text',name:'大文件'}]},async()=>bytes('长'.repeat(4000)),{textChars:3000}),/未截断/);
});
test('duplicate historical images are sent once, counted once, and retain their source marker',async()=>{
 const a={id:'image',kind:'image',name:'图.png',mime:'image/png'},messages=await buildMessages(DEFAULTS,pair(null,[a]),{role:'user',content:'继续看图',attachments:[a]},async()=>new Uint8Array(4),{imageBytes:5});
 assert.equal(JSON.stringify(messages).split('data:image/png;base64,').length-1,1);assert.equal(messages.contextInfo.imageBytes,4);assert.equal(messages.contextInfo.historyIncluded,1);
 await assert.rejects(()=>buildMessages(DEFAULTS,[],{role:'user',content:'图',attachments:[a]},async()=>new Uint8Array(6),{imageBytes:5}),/图片合计/);
});
test('missing old attachment is disclosed without losing the current question',async()=>{
 const messages=await buildMessages(DEFAULTS,pair(null,[{kind:'text',name:'丢失.txt'}]),{role:'user',content:'本轮'},async()=>{throw Error('缺失');});assert.equal(messages.contextInfo.historyOmitted,1);assert.match(messages[0].content,/历史附件不可用/);
});
