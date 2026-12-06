/* WO38. Separate, opt-in team library. No score writes, no legacy routes.
   Migration is EXPLICIT; this module never creates tables on a request. */
export const PITCH_SECTIONS = ['script', 'objections', 'mind'];
export const PITCH_MAX_BYTES = 65536;
const fail = (error, path = '') => { const e = new Error(error); e.path = path; throw e; };
function obj(x, keys, p) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail('invalid-object', p);
  if (Object.keys(x).some(k => !keys.includes(k))) fail('unexpected-field', p);
}
function arr(x, max, p, fn) {
  if (!Array.isArray(x) || !x.length || x.length > max) fail('invalid-list', p);
  return x.map((v, i) => fn(v, p + '.' + i));
}
function text(v, max, p, optional = false) {
  if (v === undefined && optional) return '';
  if (typeof v !== 'string' || v.length > max || (!optional && !v.trim())) fail('invalid-text', p);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) fail('invalid-text', p);
  return v;
}
function line(x,p) { obj(x,['t','cue'],p); return {t:text(x.t,1500,p+'.t'),cue:text(x.cue,80,p+'.cue',true)}; }
function branch(x,p) { obj(x,['label','say','cue'],p); return {label:text(x.label,100,p+'.label'),say:arr(x.say,12,p+'.say',(s,q)=>text(s,1500,q)),cue:text(x.cue,80,p+'.cue',true)}; }
export function validatePitch(raw) {
  obj(raw,PITCH_SECTIONS,'content');
  if (!Object.keys(raw).length) fail('select-a-section');
  const out={};
  if ('script' in raw) out.script=arr(raw.script,20,'script',(s,p)=>{
    obj(s,['title','short','blocks'],p);
    return {title:text(s.title,120,p+'.title'),short:text(s.short,24,p+'.short'),blocks:arr(s.blocks,12,p+'.blocks',(b,q)=>{
      obj(b,['title','lines','branches'],q);
      const ls=b.lines===undefined?[]:b.lines,bs=b.branches===undefined?[]:b.branches;
      if (!Array.isArray(ls)||!Array.isArray(bs)||(!ls.length&&!bs.length)) fail('empty-block',q);
      return {title:text(b.title,100,q+'.title',true),lines:ls.length?arr(ls,30,q+'.lines',line):[],branches:bs.length?arr(bs,12,q+'.branches',branch):[]};
    })};
  });
  if ('objections' in raw) out.objections=arr(raw.objections,100,'objections',(o,p)=>{
    obj(o,['title','say','branches'],p);
    const bs=o.branches===undefined?[]:o.branches;
    if(!Array.isArray(bs))fail('invalid-list',p+'.branches');
    return {title:text(o.title,120,p+'.title'),say:arr(o.say,20,p+'.say',(s,q)=>text(s,1500,q)),branches:bs.length?arr(bs,12,p+'.branches',branch):[]};
  });
  if ('mind' in raw) out.mind=arr(raw.mind,12,'mind',(m,p)=>{
    obj(m,['t','h','lines'],p);
    if(!Number.isInteger(m.h)||m.h<0||m.h>360)fail('invalid-hue',p+'.h');
    return {t:text(m.t,24,p+'.t'),h:m.h,lines:arr(m.lines,30,p+'.lines',line)};
  });
  if(new TextEncoder().encode(JSON.stringify(out)).length>PITCH_MAX_BYTES)fail('payload-too-large');
  return out;
}
/* Conservative screening, NOT identity detection or a guarantee. No bypass switch.
   Reasons/paths only: never echo flagged values into responses or logs. */
export function screenPitch(content) {
  const findings=[];
  const checks=[
    ['contact-detail',/[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|io|dev|app)\b/i],
    ['phone-or-identifier',/(?:\+?\d[\s().-]*){7,}/],
    ['address',/\b\d{1,6}\s+(?:[a-z]+\s+){1,4}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|boulevard|blvd)\b/i],
    ['possible-name',/\b(?:my name is|customer name|setter name|homeowner name|agent name)\s*[:=-]?\s*(?!\[)[a-z][a-z]+|\b(?:hi|hello|dear|mr\.?|mrs\.?|ms\.?)\s+[A-Z][a-z]{2,}/i],
    ['secret-or-markup',/\b(?:sk-[a-z0-9]{12,}|bearer\s+\S+|(?:api[_ -]?key|password|token|secret)\s*[:=]\s*\S+)|<\/?[a-z][^>]*>|javascript:|\beyJ[a-z0-9_-]{15,}/i]
  ];
  const walk=(v,p)=>{if(typeof v==='string'){
    const s=v.replace(/\[[A-Z][A-Z0-9_ ]{0,40}\]/g,'');
    for(const [reason,re] of checks)if(re.test(s))findings.push({path:p,reason});
  }else if(v&&typeof v==='object')Object.entries(v).forEach(([k,x])=>walk(x,p? p+'.'+k:k));};
  walk(content,'');return findings.slice(0,30);
}
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
async function bodyOf(req) {
  if(!req.headers.get('content-type')?.startsWith('application/json'))fail('json-required');
  if(Number(req.headers.get('content-length')||0)>PITCH_MAX_BYTES)fail('payload-too-large');
  const reader=req.body?.getReader();if(!reader)fail('invalid-json');
  let size=0;const chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>PITCH_MAX_BYTES){await reader.cancel();fail('payload-too-large')}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  try{return JSON.parse(new TextDecoder().decode(bytes))}catch{fail('invalid-json')}
}
const versionRE=/^p[a-f0-9]{32}$/;
export async function pitchRouter(req,env,helpers) {
  const {scoreAuth,scoreCsrfOk,randHex,rateLimit}=helpers;
  if(env.PITCH_SHARING_ENABLED!=='true')return json(404,{error:'sharing-unavailable'});
  const auth=await scoreAuth(req,env);
  if(auth.err)return json(401,{error:'sign-in-required'});
  const db=env.DB;
  const member=await db.prepare('SELECT team_id FROM pitch_members WHERE account_id=? AND active=1').bind(auth.accountId).first();
  if(!member)return json(403,{error:'team-approval-required'});
  const path=new URL(req.url).pathname.replace(/\/+$/,'');
  const write=['/api/pitch/publish','/api/pitch/unshare','/api/pitch/load'].includes(path);
  if((write&&req.method!=='POST')||(!write&&req.method!=='GET'))return json(405,{error:'method-not-allowed'});
  if(write&&(!scoreCsrfOk(req,auth)||req.headers.get('origin')!==new URL(req.url).origin))return json(403,{error:'csrf-rejected'});
  const current=()=>db.prepare('SELECT version_id,revision,updated_at FROM pitch_heads WHERE owner_id=? AND team_id=?').bind(auth.accountId,member.team_id).first();
  try {
    if(path==='/api/pitch/me')return json(200,{approved:true});
    if(path==='/api/pitch/mine'){
      const head=await current();
      const row=head?.version_id?await db.prepare('SELECT content FROM pitch_versions WHERE id=? AND owner_id=? AND team_id=?').bind(head.version_id,auth.accountId,member.team_id).first():null;
      return json(200,{revision:head?.revision||0,share:row?{version:head.version_id,updatedAt:head.updated_at,content:JSON.parse(row.content)}:null});
    }
    if(path==='/api/pitch/directory'){
      const rows=(await db.prepare(`SELECT a.username alias,h.version_id version,h.updated_at updatedAt,v.sections FROM pitch_heads h
        JOIN pitch_versions v ON v.id=h.version_id JOIN score_accounts a ON a.id=h.owner_id
        JOIN pitch_members m ON m.account_id=h.owner_id AND m.team_id=h.team_id AND m.active=1
        WHERE h.team_id=? ORDER BY a.username_key LIMIT 1000`).bind(member.team_id).all()).results;
      return json(200,{items:rows.map(r=>({...r,sections:JSON.parse(r.sections)}))});
    }
    if(path==='/api/pitch/view'||path==='/api/pitch/load'){
      const body=path.endsWith('/load')?await bodyOf(req):{version:new URL(req.url).searchParams.get('version')};
      obj(body,path.endsWith('/load')?['version','sections']:['version'],'request');
      if(!versionRE.test(body.version))return json(404,{error:'share-unavailable'});
      const row=await db.prepare(`SELECT a.username alias,v.content,h.updated_at updatedAt FROM pitch_heads h
        JOIN pitch_versions v ON v.id=h.version_id JOIN score_accounts a ON a.id=h.owner_id
        JOIN pitch_members m ON m.account_id=h.owner_id AND m.team_id=h.team_id AND m.active=1
        WHERE h.team_id=? AND h.version_id=?`).bind(member.team_id,body.version).first();
      if(!row)return json(404,{error:'share-unavailable'});
      const content=JSON.parse(row.content);
      if(path.endsWith('/load')){
        if(!Array.isArray(body.sections)||!body.sections.length||new Set(body.sections).size!==body.sections.length||body.sections.some(s=>!PITCH_SECTIONS.includes(s)||!Object.hasOwn(content,s)))fail('invalid-sections');
        for(const k of Object.keys(content))if(!body.sections.includes(k))delete content[k];
      }
      return json(200,{alias:row.alias,version:body.version,updatedAt:row.updatedAt,content});
    }
    if(path==='/api/pitch/publish'||path==='/api/pitch/unshare'){
      const body=await bodyOf(req);const publish=path.endsWith('/publish');
      obj(body,publish?['revision','content']:['revision'],'request');
      if(!Number.isSafeInteger(body.revision)||body.revision<0)fail('invalid-revision');
      const now=Date.now();const head=await current();
      if((head?.revision||0)!==body.revision)return json(409,{error:'share-changed-refresh'});
      let content=null;
      if(publish){content=validatePitch(body.content);const flags=screenPitch(content);if(flags.length)return json(422,{error:'possibly-sensitive',findings:flags});}
      if(publish&&!await rateLimit(db,'pitch-write:'+auth.accountId,30,3600000))return json(429,{error:'sharing-rate-limited'});
      const version=publish?'p'+randHex(16):null;
      const statements=[];
      /* Conditional head mutation + version insertion share one D1 transaction.
         Duplicate/stale submissions cannot replace a newer publication. */
      statements.push(db.prepare(`INSERT INTO pitch_heads(owner_id,team_id,version_id,revision,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(owner_id) DO UPDATE SET version_id=excluded.version_id,revision=excluded.revision,updated_at=excluded.updated_at
        WHERE pitch_heads.revision=? AND pitch_heads.team_id=excluded.team_id`).bind(auth.accountId,member.team_id,version,body.revision+1,now,body.revision));
      if(publish)statements.push(db.prepare(`INSERT INTO pitch_versions(id,owner_id,team_id,content,sections,created_at)
        SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM pitch_heads WHERE owner_id=? AND version_id=?)`)
        .bind(version,auth.accountId,member.team_id,JSON.stringify(content),JSON.stringify(Object.keys(content)),now,auth.accountId,version));
      const results=await db.batch(statements);
      if(!results[0]?.meta?.changes)return json(409,{error:'share-changed-refresh'});
      return json(200,{version,revision:body.revision+1,updatedAt:now});
    }
    return json(404,{error:'not-found'});
  }catch(e){return json(e.message==='payload-too-large'?413:400,{error:['invalid-json','json-required','payload-too-large','unexpected-field','invalid-object','invalid-list','invalid-text','invalid-hue','empty-block','select-a-section','invalid-sections','invalid-revision'].includes(e.message)?e.message:'request-failed',...(e.path?{path:e.path}:{})});}
}
