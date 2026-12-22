const test=require('node:test'),assert=require('node:assert/strict');
const {TopicStore,equalBytes}=require('../src/storage'),{MemoryAdapter}=require('./memory-adapter.cjs');
function fixture(){const adapter=new MemoryAdapter(),legacy={schemaVersion:1,secretId:'secret-reference',settings:{historyRounds:5,bubbleFontSize:14},activeTopicId:'one',topics:[{id:'one',title:'一个话题',titleCustom:true,createdAt:'2026-01-01',messages:[{id:'u',role:'user',content:'问题',attachments:[{id:'image',name:'图片.png',storagePath:'.obsidian/plugins/test/attachments/image.img'}]},{id:'a',role:'assistant',content:'回答',reasoning:'思考',bad:true,status:'done'}],draft:{text:'草稿',attachments:[]}},{id:'two',title:'另一个话题',createdAt:'2026-01-02',messages:[{id:'u2',role:'user',content:'另一问'}],draft:{text:'另一草稿',attachments:[]}}]};
 const plugin={manifest:{id:'test'},app:{vault:{configDir:'.obsidian',adapter}},saved:null,async saveData(data){this.saved=structuredClone(data);}};
 adapter.entries.set('.obsidian/plugins/test/attachments',null);adapter.entries.set('.obsidian/plugins/test/attachments/image.img',Uint8Array.from([0,1,128,255]));adapter.entries.set('.obsidian/plugins/test/attachments/orphan.txt','未引用也保留');return {plugin,adapter,legacy};}
test('migration verifies every attachment, preserves all topic fields/drafts, and commits settings only',async()=>{
 const {plugin,adapter,legacy}=fixture(),original=JSON.stringify(legacy),store=new TopicStore(plugin),data=await store.open(legacy);
 assert.deepEqual(Object.keys(plugin.saved).sort(),['schemaVersion','secretId','settings','storage']);assert.equal(JSON.stringify(legacy),original);assert.equal(plugin.saved.secretId,'secret-reference');
 const migrated=JSON.parse(await adapter.read('NoteReply/topics/one.json'));const expected=structuredClone(legacy.topics[0]);expected.messages[0].attachments[0].storagePath='NoteReply/attachments/image.img';assert.deepEqual(migrated,expected);
 assert.deepEqual(JSON.parse(await adapter.read('NoteReply/topics/two.json')),legacy.topics[1]);assert.equal(data.topics[0]._loaded,true);assert.equal(data.topics[1]._loaded,false);assert.equal(data.topics[1].messages.length,0);
 assert(equalBytes(await adapter.readBinary('NoteReply/attachments/image.img'),Uint8Array.from([0,1,128,255])));assert.equal(new TextDecoder().decode(await adapter.readBinary('NoteReply/attachments/orphan.txt')),'未引用也保留');assert(!await adapter.exists('.obsidian/plugins/test/attachments'));
 const index=JSON.parse(await adapter.read('NoteReply/index.json'));assert.equal(await adapter.read(index.legacyBackup),original);assert(await adapter.exists(index.legacyAttachmentsBackup+'/orphan.txt'));
});
test('reopen reads only active topic and edits write no unrelated topic or unchanged settings',async()=>{
 const {plugin,adapter,legacy}=fixture();await new TopicStore(plugin).open(legacy);adapter.reads=[];adapter.writes=[];const store=new TopicStore(plugin),data=await store.open(plugin.saved);assert(!adapter.reads.includes('NoteReply/topics/two.json'));await store.save(data,[data.activeTopicId]);adapter.writes=[];data.topics[0].draft.text='新草稿';await store.save(data,['one']);assert(adapter.writes.some(x=>x.startsWith('NoteReply/topics/one.json')));assert(!adapter.writes.some(x=>x.startsWith('NoteReply/topics/two.json')));assert(!adapter.writes.includes('NoteReply/index.json'));await store.loadTopic(data,'two');assert.equal(data.topics[1].draft.text,'另一草稿');
});
test('missing or mismatched attachments stop migration before touching legacy settings or files',async()=>{
 for(const corrupt of [false,true]){const {plugin,adapter,legacy}=fixture();if(corrupt){adapter.entries.set('NoteReply/attachments',null);adapter.entries.set('NoteReply/attachments/image.img',Uint8Array.from([9]));}else adapter.entries.delete('.obsidian/plugins/test/attachments/image.img');await assert.rejects(()=>new TopicStore(plugin).open(legacy),/附件/);assert.equal(plugin.saved,null);assert(await adapter.exists('.obsidian/plugins/test/attachments'));assert(!await adapter.exists('NoteReply/index.json'));}
});
test('interrupted migration resumes matching source, and never overwrites a different source',async()=>{
 const {plugin,adapter,legacy}=fixture();const write=adapter.write.bind(adapter);let fail=true;adapter.write=async(p,t)=>{if(fail&&p==='NoteReply/topics/two.json.pending')throw Error('模拟断电');return write(p,t);};await assert.rejects(()=>new TopicStore(plugin).open(legacy),/断电/);assert.equal(plugin.saved,null);fail=false;await new TopicStore(plugin).open(legacy);assert(plugin.saved.storage);await assert.rejects(()=>new TopicStore(plugin).open({...legacy,activeTopicId:'two'}),/不同版本/);
});
test('competing field changes are preserved and failed target write retains last good data',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy);data.topics[0].draft.text='第一次';await store.save(data,['one']);const path='NoteReply/topics/one.json',good=await adapter.read(path),write=adapter.write.bind(adapter);adapter.write=async(p,t)=>{if(p===path)throw Error('模拟写入失败');return write(p,t);};data.topics[0].draft.text='第二次';await assert.rejects(()=>store.save(data,['one']),/失败/);assert.equal(await adapter.read(path),good);adapter.write=write;const remote=JSON.parse(good);remote.draft.text='不同的同步草稿';const remoteText=JSON.stringify(remote);adapter.entries.set(path,remoteText);await assert.rejects(()=>store.save(data,['one']),/磁盘记录/);assert.equal(await adapter.read(path),remoteText);
 const copies=(await adapter.list('NoteReply/conflicts')).files;await assert.rejects(()=>store.save(data,['one']),/磁盘记录/);assert.deepEqual((await adapter.list('NoteReply/conflicts')).files,copies,'Repeated retries do not multiply identical conflict copies');
});
test('corrupt primary topic is restored from last verified previous copy without creating an empty thread',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy);data.topics[0].draft.text='第二版';await store.save(data,['one']);adapter.entries.set('NoteReply/topics/one.json','{损坏');const reopened=await new TopicStore(plugin).open(plugin.saved);assert.equal(reopened.topics[0].draft.text,'草稿');assert.equal(reopened.topics[0].messages.length,2);
});
test('a missing index is rebuilt from real topic files; an orphaned complete topic is recovered',async()=>{
 const {plugin,adapter,legacy}=fixture();await new TopicStore(plugin).open(legacy);adapter.entries.delete('NoteReply/index.json');const store=new TopicStore(plugin),data=await store.open(plugin.saved);assert.equal(data.topics.length,2);assert.equal(data.topics[0].messages.length,2);
 const orphan={id:'recovered',title:'中断前的新话题',messages:[{role:'user',content:'不能丢失的问题'}],draft:{text:'未保存到索引的草稿'}};adapter.entries.set('NoteReply/topics/recovered.json',JSON.stringify(orphan));const after=await new TopicStore(plugin).open(plugin.saved);assert(after.topics.some(t=>t.id==='recovered'));assert.equal(JSON.parse(await adapter.read('NoteReply/topics/recovered.json')).draft.text,orphan.draft.text);
});
test('failed settings commit leaves legacy attachments intact and resumes safely after retry',async()=>{
 const {plugin,adapter,legacy}=fixture();plugin.saveData=async()=>{throw Error('配置不可写');};await assert.rejects(()=>new TopicStore(plugin).open(legacy),/不可写/);assert(await adapter.exists('.obsidian/plugins/test/attachments/image.img'));plugin.saveData=async data=>{plugin.saved=structuredClone(data);};await new TopicStore(plugin).open(legacy);assert.equal(plugin.saved.schemaVersion,2);assert(!await adapter.exists('.obsidian/plugins/test/attachments'));
});

test('formatting-only sync changes are not conflicts and target writes never remove or rename the live file',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy),path='NoteReply/topics/one.json';
 const target=JSON.parse(await adapter.read(path));adapter.entries.set(path,JSON.stringify(Object.fromEntries(Object.entries(target).reverse()),null,2));
 const remove=adapter.remove.bind(adapter),rename=adapter.rename.bind(adapter);adapter.remove=async p=>{assert.notEqual(p,path);return remove(p);};adapter.rename=async(a,b)=>{assert.notEqual(b,path);return rename(a,b);};
 data.topics[0].draft.text='仍能保存';await store.save(data,['one']);assert.equal(JSON.parse(await adapter.read(path)).draft.text,'仍能保存');
});
test('independent synced draft and local messages merge without losing live message references',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy),path='NoteReply/topics/one.json';
 const remote=JSON.parse(await adapter.read(path));remote.draft.text='同步来的草稿';adapter.entries.set(path,JSON.stringify(remote));
 const message={id:'new-answer',role:'assistant',content:'新回答'};data.topics[0].messages.push(message);await store.save(data,['one']);
 assert.equal(data.topics[0].draft.text,'同步来的草稿');assert.equal(data.topics[0].messages.at(-1),message);assert.deepEqual(JSON.parse(await adapter.read(path)),JSON.parse(JSON.stringify(data.topics[0])));
});
test('sync clients conflict filenames cannot break startup and are never mistaken for another topic',async()=>{
 const {plugin,adapter,legacy}=fixture();await new TopicStore(plugin).open(legacy);const raw=await adapter.read('NoteReply/topics/one.json');
 adapter.entries.set('NoteReply/topics/one-冲突-Win11.json',raw);adapter.entries.set('NoteReply/topics/one-conflict-Win11.json',raw);
 const data=await new TopicStore(plugin).open(plugin.saved);assert.equal(data.topics.length,2);assert.equal(await adapter.read('NoteReply/topics/one-冲突-Win11.json'),raw);
});
test('external change during staged write is preserved, even before replacing the target',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy),path='NoteReply/topics/one.json';
 const remote=JSON.parse(await adapter.read(path));remote.draft.text='在暂存期间到达的同步记录';const raw=JSON.stringify(remote),write=adapter.write.bind(adapter);
 adapter.write=async(p,t)=>{await write(p,t);if(p===path+'.pending')adapter.entries.set(path,raw);};data.topics[0].draft.text='本地新草稿';await assert.rejects(()=>store.save(data,['one']),/磁盘记录/);assert.equal(await adapter.read(path),raw);
});
test('typing while an independent sync merge is staged remains in memory and is saved on the queued flush',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy),path='NoteReply/topics/one.json';
 const remote=JSON.parse(await adapter.read(path));remote.title='远端名称';adapter.entries.set(path,JSON.stringify(remote));const write=adapter.write.bind(adapter);let changed=false;
 adapter.write=async(p,t)=>{await write(p,t);if(p===path+'.pending'&&!changed){changed=true;data.topics[0].draft.text='暂存期间继续输入';}};data.topics[0].draft.text='刚开始输入';await store.save(data,['one']);assert.equal(data.topics[0].draft.text,'暂存期间继续输入');assert.equal(data.topics[0].title,'远端名称');await store.save(data,[]);assert.equal(JSON.parse(await adapter.read(path)).draft.text,'暂存期间继续输入');
});

test('edits arriving during a synced merge of the same field remain dirty and recoverable',async()=>{
 const {plugin,adapter,legacy}=fixture(),store=new TopicStore(plugin),data=await store.open(legacy),path='NoteReply/topics/one.json';
 const remote=JSON.parse(await adapter.read(path));remote.draft.text='同步草稿';adapter.entries.set(path,JSON.stringify(remote));const write=adapter.write.bind(adapter);let changed=false;
 adapter.write=async(p,t)=>{await write(p,t);if(p===path+'.pending'&&!changed){changed=true;data.topics[0].draft.text='保存途中输入';}};
 data.topics[0].title='本地标题';await assert.rejects(()=>store.save(data,['one']),/磁盘记录/);assert(store.dirty.has('one'));assert.equal(data.topics[0].draft.text,'保存途中输入');const copies=(await adapter.list('NoteReply/conflicts')).files;assert(copies.some(p=>JSON.parse(adapter.entries.get(p)).draft.text==='保存途中输入'));
});
