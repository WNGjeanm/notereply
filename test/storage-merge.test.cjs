const test=require('node:test'),assert=require('node:assert/strict');
const {same,merge}=require('../src/storage-merge');
test('three-way merge accepts formatting and independent fields, rejects competing changes and deletion',()=>{
 assert(same({a:1,b:2},{b:2,a:1}));assert.deepEqual(merge({a:1,b:2},{a:3,b:2},{a:1,b:4}),{a:3,b:4});
 assert.throws(()=>merge({a:'old'},{a:'local'},{a:'remote'}));assert.throws(()=>merge({a:{b:1}},{},{a:{b:2}}));
 assert.throws(()=>merge({messages:[1]},{messages:[1,2]},{messages:[1,3]}));
});
