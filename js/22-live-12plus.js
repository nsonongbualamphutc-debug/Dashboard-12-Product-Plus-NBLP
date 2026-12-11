/* =====================================================================
   12 Plus+ · 22-live-12plus.js — ข้อมูลจริงจากระบบกรอกข้อมูล 12Plus+
   (https://nsonong-team.github.io/nongbualamphu_data-12plus · Google Sheet + Apps Script)

   1) ชุดข้อมูลเรื่อง ปริมาณ/มูลค่าที่จำหน่าย · ราคาจำหน่าย · ช่องทางจำหน่าย · จำนวนกลุ่มแปรรูป
      ใช้ตัวเลขที่กลุ่ม/ผู้ประกอบการกรอกในระบบ 12Plus+ แทนค่าเดิม
      ยังไม่มีใครกรอก → แสดง "รอข้อมูล" (ไม่แสดงค่าเดิม)
   2) หน้าสินค้า: เพิ่มส่วน "ข้อมูลจากผู้ประกอบการ" (กลุ่ม ผลิตภัณฑ์ มาตรฐาน ช่องทาง ยอดผลิต/รายได้)
   ข้อมูลจำไว้ในเครื่อง 10 นาที แล้วดึงใหม่เบื้องหลัง
   ===================================================================== */
(function(){
if(typeof DSX==='undefined'||typeof DATASETS==='undefined'||typeof PAGE_R==='undefined')return;

const GAS_URL='https://script.google.com/macros/s/AKfycbxjRr8tBoEA1FoNot--w6RJvjOyU5ZKQdW0nRDQP8EnX6He7s7EkZg2m90udo8ArDeO/exec';
const ENTRY_URL='https://nsonong-team.github.io/nongbualamphu_data-12plus/';
const CACHE_KEY='nbl12-live12',TTL=10*60*1000;
const SRC_NAME='ระบบ 12Plus+ (ผู้ประกอบการกรอก)';
const TOT='รวมทั้งจังหวัด';
const nowBE=()=>new Date().getFullYear()+543;
const pidOf=s=>+String(s||'').replace(/\D/g,'')||0;      // 'P01' → 1
const num=v=>{const n=+String(v??'').replace(/,/g,'');return isFinite(n)?n:0};

/* ---------- ชุดข้อมูลที่ระบบ 12Plus+ ตอบได้ ---------- */
const KG={'กก.':1,'กก':1,'กิโลกรัม':1,'kg':1,'ตัน':1000};
const kgOf=u=>KG[String(u||'').trim()];
function kindOf(ds){const it=ds.item,u=String(ds.unit||'').trim();
  // ระบบ 12Plus+ ตอบไม่ได้: ส่งออก · การประกวด · แยกตามช่องทาง · ค่าเฉลี่ยต่อกลุ่ม/ต่อเดือน
  if(/ส่งออก|ประกวด|ผ่านช่องทาง/.test(it)||/กลุ่ม|เดือน/.test(u)&&!/^กลุ่ม$/.test(u))return null;
  if(/ราคา(จำหน่าย|ขาย|ซื้อขาย)?/.test(it)&&/บาท/.test(u)&&/(กก|กิโลกรัม)/.test(u+it))return'price';
  if(/มูลค่า.*(จัดจำหน่าย|การจำหน่าย|ซื้อขาย|ขาย)/.test(it)&&/บาท/.test(u))return'value';
  if(/ปริมาณ.*(จัดจำหน่าย|การจำหน่าย|ขาย)/.test(it)&&kgOf(u))return'qty';
  if(/ช่องทาง.*ออฟไลน์/.test(it))return'chOff';
  if(/ช่องทาง.*ออนไลน์/.test(it))return'chOn';
  // กลุ่ม/วิสาหกิจที่แปรรูป = กลุ่มที่ลงทะเบียนในระบบ (ไม่นับรายการเฉพาะทาง เช่น มีเครื่องสี ได้รับการส่งเสริม/อบรม)
  if(/(กลุ่ม|วิสาหกิจ)/.test(it)&&/แปรรูป/.test(it)&&/กลุ่ม/.test(u)&&!/เครื่อง|ส่งเสริม|อบรม|ได้รับ|ผ่าน/.test(it))return'groups';
  return null}
const MAPPED=DATASETS.map(ds=>({ds,kind:kindOf(ds)})).filter(x=>x.kind);

/* ---------- ดึงข้อมูล ---------- */
let LIVE=null;
function readCache(){try{const c=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');return c&&c.data?c:null}catch(e){return null}}
function writeCache(data){try{localStorage.setItem(CACHE_KEY,JSON.stringify({t:Date.now(),data}))}catch(e){}}
async function fetchLive(){const ctl=typeof AbortController!=='undefined'?new AbortController():null;const tm=setTimeout(()=>ctl&&ctl.abort(),15000);
  try{const r=await fetch(GAS_URL,{signal:ctl&&ctl.signal});const j=await r.json();if(!j.ok)throw new Error(j.error||'load failed');return j.data}
  finally{clearTimeout(tm)}}

/* ---------- สรุปข้อมูลต่อสินค้า ---------- */
const split=s=>String(s||'').split('|').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf(': ');return i<0?{label:x,detail:''}:{label:x.slice(0,i),detail:x.slice(i+2)}});
const labels=s=>[...new Set(split(s).map(x=>x.label==='อื่น ๆ'&&x.detail?x.detail:x.label))];
function build(data){
  const ent=(data.enterprises||[]).filter(e=>e.id&&e.name),items=data.items||[],certs=data.certs||[],reps=data.reports||[];
  const E={};ent.forEach(e=>E[e.id]=e);
  const out={};for(let i=1;i<=14;i++)out[i]={groups:[],items:[],certs:[],years:{},months:{}};
  ent.forEach(e=>{const P=out[pidOf(e.product_id)];if(P)P.groups.push(e)});
  items.forEach(it=>{const e=E[it.enterprise_id];const P=e&&out[pidOf(e.product_id)];if(P)P.items.push(Object.assign({},it,{_e:e}))});
  certs.forEach(c=>{const e=E[c.enterprise_id];const P=e&&out[pidOf(e.product_id)];if(P)P.certs.push(Object.assign({},c,{_e:e}))});
  // ยอดต่อกลุ่มต่อปี: รายงานรายปีมาก่อน ถ้าไม่มีใช้ผลรวมรายเดือน
  const per={};
  reps.forEach(r=>{const y=+r.year;if(!y)return;const pid=pidOf(r.product_id||(E[r.enterprise_id]||{}).product_id);if(!out[pid])return;
    const k=r.enterprise_id+'|'+y;const o=per[k]=per[k]||{pid,eid:r.enterprise_id,y,yr:null,mo:{qty:0,kg:0,rev:0,n:0}};
    const q=num(r.quantity),kg=kgOf(r.unit)?q*kgOf(r.unit):0,rev=num(r.revenue);
    if(r.period==='yearly')o.yr={qty:q,kg,rev};else{o.mo.qty+=q;o.mo.kg+=kg;o.mo.rev+=rev;o.mo.n++;
      const mk=y+'-'+(+r.month);const M=out[pid].months[mk]=out[pid].months[mk]||{y,m:+r.month,rev:0,kg:0};M.rev+=rev;M.kg+=kg}});
  Object.values(per).forEach(o=>{const v=o.yr||o.mo;if(!o.yr&&!o.mo.n)return;const e=E[o.eid];const d=e&&e.district||TOT;
    const Y=out[o.pid].years[o.y]=out[o.pid].years[o.y]||{rev:0,kg:0,byDist:{}};Y.rev+=v.rev;Y.kg+=v.kg;
    const D=Y.byDist[d]=Y.byDist[d]||{rev:0,kg:0};D.rev+=v.rev;D.kg+=v.kg});
  const last=[...ent,...items,...certs,...reps].map(x=>x.updated_at).filter(Boolean).sort().pop();
  if(last){const d=new Date(last);if(!isNaN(d))UPDATED=d.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric'})}
  return out}
let UPDATED='';

/* ---------- แปลงเป็นแถว tidy ของชุดข้อมูล (ปี · อำเภอ · ประเภท · ค่า) ---------- */
function rowsFor(ds,kind,S){const unit=ds.unit,row=(year,dist,value)=>({year,dist,type:'รวม',value,unit,src:SRC_NAME,item:ds.item});const R=[];
  const yearsWith=Object.keys(S.years).map(Number).sort();
  if(kind==='value'||kind==='qty'||kind==='price'){
    for(const y of yearsWith){const Y=S.years[y];
      const val=D=>kind==='value'?D.rev:kind==='qty'?D.kg/(kgOf(unit)||1):(D.kg?D.rev/D.kg*(kgOf(unit.replace(/^.*\//,''))||1):null);
      if(ds.district)for(const [d,D] of Object.entries(Y.byDist)){if(d===TOT)continue;const v=val(D);if(v!=null&&(kind!=='price'||D.kg))R.push(row(y,d,v))}
      else{const v=val(Y);if(v!=null)R.push(row(y,TOT,v))}}
    return R}
  const y=nowBE();
  if(kind==='groups'){const by={};S.groups.forEach(e=>{const d=ds.district?(e.district||TOT):TOT;by[d]=(by[d]||0)+1});for(const [d,n] of Object.entries(by))R.push(row(y,d,n));return R}
  if(kind==='chOff'||kind==='chOn'){const f=kind==='chOff'?'offline_channels':'online_channels';const by={};
    S.groups.forEach(e=>{const d=ds.district?(e.district||TOT):TOT;labels(e[f]).forEach(l=>{(by[d]=by[d]||new Set()).add(l)})});
    for(const [d,s] of Object.entries(by))R.push(row(y,d,s.size));return R}
  return R}

/* ---------- ใส่ข้อมูลเข้าระบบชุดข้อมูลเดิม ---------- */
function apply(S){
  MAPPED.forEach(({ds,kind})=>{const rows=S?rowsFor(ds,kind,S[ds.pid]||{groups:[],items:[],certs:[],years:{}}):[];
    // ไม่มีค่า → ชุดข้อมูลว่าง ระบบเดิมจะแสดง "รอข้อมูล"
    DSX.store[ds.code]={rows:rows.length?rows:[{year:nowBE(),dist:TOT,type:'รวม',value:null,unit:ds.unit,src:SRC_NAME,item:ds.item}],src:'real',name:SRC_NAME,live:true}})}
apply(null);   // ตั้งแต่โหลดหน้า: ไม่แสดงค่าเดิมของชุดข้อมูลกลุ่มนี้อีก
const cached=readCache();if(cached){LIVE=build(cached.data);apply(LIVE)}

async function refresh(){try{const data=await fetchLive();const sig=JSON.stringify(data);const old=cached&&JSON.stringify(cached.data);writeCache(data);
    if(sig!==old||!LIVE){LIVE=build(data);apply(LIVE);if(typeof render==='function'&&['product','overview','sources','report','map'].includes(R.page))render(true)}}
  catch(e){console.warn('12Plus+ live data:',e.message);STATE.err=true;if(R.page==='product'&&typeof render==='function')render(true)}}
const STATE={err:false};
if(!cached||Date.now()-cached.t>TTL)refresh();

/* ---------- ส่วน "ข้อมูลจากผู้ประกอบการ" ในหน้าสินค้า ---------- */
const fmt=v=>nf.format(Math.round(v));
const money=v=>typeof fB==='function'?fB(v):fmt(v)+' บาท';
function section(p){const S=LIVE&&LIVE[p.id];const loading=!LIVE&&!STATE.err;
  const head=`<div class="card-h"><h3>${L('ข้อมูลจากผู้ประกอบการ','From producers')}</h3><span class="note">${L('กลุ่ม/ผู้ประกอบการกรอกเองในระบบ 12Plus+','Entered by producer groups in the 12Plus+ system')} · <a href="${ENTRY_URL}" target="_blank" rel="noopener">${L('กรอก/แก้ไขข้อมูล','Enter or edit data')}</a></span></div>`;
  if(loading)return`<section class="card lv12" id="producers">${head}<p class="note">${L('กำลังโหลดข้อมูล…','Loading…')}</p></section>`;
  if(!S||(!S.groups.length&&!Object.keys(S.years).length))return`<section class="card lv12" id="producers">${head}
    <p class="note">${STATE.err&&!LIVE?L('เชื่อมต่อระบบ 12Plus+ ไม่ได้ในขณะนี้','Could not reach the 12Plus+ system right now'):L('รอข้อมูล · ยังไม่มีกลุ่ม/ผู้ประกอบการของสินค้านี้กรอกข้อมูล','Awaiting data · no producer of this product has entered data yet')}</p></section>`;
  const ys=Object.keys(S.years).map(Number).sort(),ly=ys.at(-1),Y=ly?S.years[ly]:null,py=ys.at(-2),PY=py?S.years[py]:null;
  const dists=new Set(S.groups.map(e=>e.district).filter(Boolean));
  const stds=[...new Set(S.certs.flatMap(c=>labels(c.standard)))];
  const kpis=`<div class="kpis">
    ${kpi(L('กลุ่ม/ผู้ประกอบการ','Producer groups'),fmt(S.groups.length),L(' กลุ่ม',' groups'),dists.size+L(' อำเภอ',' districts'))}
    ${kpi(L('ผลิตภัณฑ์','Products'),fmt(S.items.length),L(' รายการ',' items'),stds.length?L('มาตรฐาน: ','Standards: ')+esc(stds.slice(0,4).join(', ')):L('ยังไม่มีข้อมูลมาตรฐาน','No standards yet'))}
    ${kpi(L('รายได้','Revenue')+(ly?` · ${typeof yCE==='function'?yCE(ly):ly}`:''),Y?money(Y.rev):'–','',Y&&PY&&PY.rev?(Y.rev>=PY.rev?'▲ ':'▼ ')+Math.abs(Math.round((Y.rev/PY.rev-1)*100))+'%':L('รอข้อมูล','Awaiting'))}
    ${kpi(L('ปริมาณที่ขาย','Volume sold')+(ly?` · ${typeof yCE==='function'?yCE(ly):ly}`:''),Y&&Y.kg?fmt(Y.kg):'–',Y&&Y.kg?L(' กก.',' kg'):'',Y&&Y.kg&&Y.rev?L('เฉลี่ย ','Avg ')+(Y.rev/Y.kg).toLocaleString('th-TH',{maximumFractionDigits:2})+L(' บาท/กก.',' THB/kg'):L('รอข้อมูล','Awaiting'))}
  </div>`;
  const rows=S.groups.slice().sort((a,b)=>String(a.district).localeCompare(String(b.district),'th')||String(a.name).localeCompare(String(b.name),'th')).map(e=>{
    const its=S.items.filter(i=>i.enterprise_id===e.id),cs=S.certs.filter(c=>c.enterprise_id===e.id);
    const ch=[...labels(e.online_channels),...labels(e.offline_channels)];
    const price=its.filter(i=>num(i.price)).map(i=>`${fmt(num(i.price))} ${esc(i.price_unit||L('บาท','THB'))}`);
    return`<tr><td><b>${esc(e.name)}</b></td><td>${esc(e.district||'–')}</td><td>${its.length?esc(its.map(i=>i.name).filter(Boolean).join(', ')):(e.processed_products?esc(e.processed_products):'<span class="note">–</span>')}</td>
      <td>${price.length?price.join('<br>'):'–'}</td><td>${cs.length?esc([...new Set(cs.flatMap(c=>labels(c.standard)))].join(', ')):'–'}</td><td>${ch.length?esc(ch.join(', ')):'–'}</td></tr>`}).join('');
  return`<section class="card lv12" id="producers">${head}${kpis}
    <div class="scroll-x"><table class="t"><thead><tr><th>${L('กลุ่ม/ผู้ประกอบการ','Group')}</th><th>${L('อำเภอ','District')}</th><th>${L('ผลิตภัณฑ์','Products')}</th><th>${L('ราคาขาย','Price')}</th><th>${L('มาตรฐาน','Standards')}</th><th>${L('ช่องทางจำหน่าย','Channels')}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note" style="margin:10px 0 0">${L(`ข้อมูลจาก ${S.groups.length} กลุ่มที่อยู่ในระบบ 12Plus+ · ตัวเลขยอดขาย/รายได้รวมเฉพาะกลุ่มที่ส่งรายงานแล้ว`,`From ${S.groups.length} groups in the 12Plus+ system · sales totals include groups that have reported`)}</p></section>`}

const _prod=PAGE_R.product;
PAGE_R.product=(page,p)=>{_prod(page,p);try{const html=section(p);const at=$('#shops',page)||$('.pn',page);
  if(at)at.insertAdjacentHTML('beforebegin',html);else page.insertAdjacentHTML('beforeend',html)}catch(e){console.error(e)}};

/* ป้ายของชุดข้อมูลที่ใช้ระบบ 12Plus+ ให้บอกว่ารอใคร */
if(typeof sDot==='function'){const _sd=sDot;sDot=function(b){const h=_sd(b);const st=b&&b.d&&DSX.store[b.d.code];
  if(!st||!st.live)return h;
  if(b.empty)return h.replace(/รอข้อมูลจากหน่วยงาน|Awaiting agency data/g,L('รอข้อมูลจากผู้ประกอบการในระบบ 12Plus+','Awaiting producer data in 12Plus+'));
  // วันที่ของไฟล์หน่วยงาน → เวลาที่มีคนกรอก/แก้ข้อมูลในระบบล่าสุด
  return b.ds&&b.ds.asof&&UPDATED?h.split(b.ds.asof).join(UPDATED):h}}

window.LIVE12={refresh,get:()=>LIVE,url:GAS_URL};
})();
