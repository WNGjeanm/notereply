// Compare JSON values, not formatting or property order written by a sync client.
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const ak=Object.keys(a),bk=Object.keys(b);return ak.length===bk.length&&ak.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
// Only independent changes may be combined. Competing edits/deletions fail closed.
function merge(base,local,remote){
 if(same(local,remote)||same(base,remote))return local;
 if(same(base,local))return remote;
 if(object(base)&&object(local)&&object(remote)){
  const result={};for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
   const value=merge(base[key],local[key],remote[key]);if(value!==undefined)Object.defineProperty(result,key,{value,writable:true,enumerable:true,configurable:true});
  }return result;
 }
 throw Error('同一字段存在不同修改');
}
function mergeText(base,local,remote){return JSON.stringify(merge(JSON.parse(base),JSON.parse(local),JSON.parse(remote)));}
function equivalent(a,b){if(a===b)return true;try{return same(JSON.parse(a),JSON.parse(b));}catch{return false;}}
// Keep live message objects referenced by a streaming request or reader window.
function reconcile(target,value){
 for(const key of Object.keys(target))if(!Object.hasOwn(value,key))delete target[key];
 for(const [key,next] of Object.entries(value)){
  if(same(target[key],next))continue;
  if(object(target[key])&&object(next))reconcile(target[key],next);
  else Object.defineProperty(target,key,{value:next,writable:true,enumerable:true,configurable:true});
 }
}
module.exports={same,merge,mergeText,equivalent,reconcile};
