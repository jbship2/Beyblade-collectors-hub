(() => {
'use strict';
const KEY='beybladeHubDataV1';
const SUPABASE_URL='https://cersthnlvcfgbbcuehtb.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_HH6JW0OYgiQGgBPRZBLsoA_qcpIq-R3';
let sb=null,currentSession=null,authBusy=false,saveQueue=Promise.resolve();
const starter={
 beys:[{id:'bx01',name:'Dran Sword',code:'BX-01',generation:'Beyblade X',type:'Attack',status:'catalog',quantity:0,condition:'Unknown',notes:'Starter catalog entry. Verify regional product details before treating as a personal inventory record.',source:'https://beyblade.fandom.com/wiki/Dran_Sword_3-60F'}],
 episodes:[],series:[],characters:[],appearances:[],events:[],battles:[],parts:[],releases:[],combos:[],news:[]
};
let db=structuredClone(starter),view='overview';
let catalogFilters={search:'',generation:'',type:'',system:''},profileNotice='';
function save(){
 if(!sb||!currentSession)return;
 const snapshot=structuredClone(db),userId=currentSession.user.id;
 $('#saveState').textContent='Saving to cloud…';
 try{localStorage.setItem(KEY+':'+userId,JSON.stringify(snapshot));}catch{}
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{
  const {error}=await sb.from('bb_user_data').upsert({user_id:userId,data:snapshot,updated_at:new Date().toISOString()});
  if(error)throw error;
  $('#saveState').textContent='Synced · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
 }).catch(error=>{$('#saveState').textContent='Cloud save failed — '+error.message+' (a local copy is retained on this device)';});
 renderStats();
}
async function mergeReferenceCatalog(){
 try{
  const response=await fetch('./catalog.json',{cache:'no-cache'});
  if(!response.ok)throw new Error('Catalog request failed: '+response.status);
  const catalog=await response.json();
  let changed=false;
  for(const key of ['beys','episodes','series','characters','appearances','events','battles','parts','releases','combos','news']){
   if(!Array.isArray(catalog[key]))continue;
   if(!Array.isArray(db[key]))db[key]=[];
   const positions=new Map(db[key].map((x,i)=>[x&&x.id,i]).filter(([id])=>id));
   for(const record of catalog[key]){
    if(!record||!record.id)continue;
    if(!positions.has(record.id)){db[key].push(record);positions.set(record.id,db[key].length-1);changed=true;continue;}
    const index=positions.get(record.id),existing=db[key][index];
    if(record.catalog&&(existing.catalog||existing.status==='catalog')){
     const merged={...existing,...record};
     if(key==='beys'){
      for(const field of ['status','quantity','condition','price','purchaseDate','notes','image','collectionNotes'])if(existing[field]!==undefined&&(field!=='image'||(typeof existing.image==='string'&&existing.image.trim())))merged[field]=existing[field];
     }
     if(JSON.stringify(merged)!==JSON.stringify(existing)){db[key][index]=merged;changed=true;}
    }
   }
  }
  return changed;
 }catch(error){console.warn('Reference catalog could not be loaded; keeping saved data.',error);return false;}
}
async function loadCloud(){
 const userId=currentSession.user.id;
 $('#saveState').textContent='Loading private collection…';
 const {data,error}=await sb.from('bb_user_data').select('data').eq('user_id',userId).maybeSingle();
 if(error)throw error;
 if(data&&data.data){db={...structuredClone(starter),...data.data};}
 else{
  let legacy=null;
  try{const raw=localStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw);if(parsed&&Array.isArray(parsed.beys))legacy=parsed;}}catch{}
  db=legacy?{...structuredClone(starter),...legacy}:structuredClone(starter);
 }
 const catalogChanged=await mergeReferenceCatalog();
 const {error:writeError}=await sb.from('bb_user_data').upsert({user_id:userId,data:db,updated_at:new Date().toISOString()});
 if(writeError)throw writeError;
 $('#authGate').hidden=true;$('#appShell').hidden=false;
 $('#signOutBtn').hidden=false;
 $('#accountLabel').textContent=currentSession.user.email||'Signed in';
 $('#saveState').textContent=catalogChanged?'Reference catalog updated · synced':'Cloud data synced';
 render();
}
function authMessage(message,isError=false){const el=$('#authMessage');el.textContent=message;el.classList.toggle('error',isError);}
async async function initializeAuth(){
 // Never leave the page blank while authentication is being initialized.
 $('#appShell').hidden=true;
 $('#authGate').hidden=false;
 authMessage('Checking your sign-in status…');
 try{
  if(!window.supabase?.createClient){
   authMessage('The secure sign-in library did not load. Check your connection and refresh.',true);
   return;
  }
  sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  const result=await Promise.race([
   sb.auth.getSession(),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error('Sign-in check timed out. Check your connection, then refresh.')),12000))
  ]);
  const {data:{session},error}=result;
  if(error)throw error;
  currentSession=session;
  if(session){
   try{await loadCloud();}
   catch(e){
    $('#appShell').hidden=true;$('#authGate').hidden=false;
    authMessage('Could not load your private collection: '+e.message,true);
   }
  }else{
   $('#authGate').hidden=false;$('#appShell').hidden=true;
   authMessage('Sign in to access your collection.');
  }
  sb.auth.onAuthStateChange(async(event,sessionNow)=>{
   currentSession=sessionNow;
   if(event==='PASSWORD_RECOVERY'){showPasswordRecovery();return;}
   if(sessionNow&&(event==='SIGNED_IN'||event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED')){
    try{await loadCloud()}catch(e){
     $('#appShell').hidden=true;$('#authGate').hidden=false;
     authMessage('Could not load your private collection: '+e.message,true);
    }
   }else if(!sessionNow&&event==='SIGNED_OUT'){
    $('#appShell').hidden=true;$('#authGate').hidden=false;$('#signOutBtn').hidden=true;
    db=structuredClone(starter);profileNotice='';setAuthMode('signin');authMessage('Signed out.');
   }
  });
 }catch(error){
  $('#appShell').hidden=true;$('#authGate').hidden=false;
  authMessage('Could not initialize sign-in: '+(error.message||'Please refresh and try again.'),true);
 }
}

function $(s){return document.querySelector(s)}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function uid(){return 'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7)}
function money(n){return n?Number(n).toLocaleString(undefined,{style:'currency',currency:'USD'}):'—'}
function stat(label,value){return '<div class="stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>'}
function renderStats(){if(!$('#stats'))return;const owned=db.beys.filter(b=>b.status==='owned').reduce((n,b)=>n+(+b.quantity||1),0);$('#stats').innerHTML=stat('Beyblades owned',owned)+stat('Catalog records',db.beys.length)+stat('Anime episodes',db.episodes.length)+stat('Linked appearances',db.appearances.length)}
function head(title,sub,action=''){return '<div class="section-head"><div><h2>'+title+'</h2><p>'+sub+'</p></div>'+action+'</div>'}
function empty(title,copy,btn=''){return '<div class="empty"><strong>'+title+'</strong>'+copy+(btn?'<p>'+btn+'</p>':'')+'</div>'}
function beyDetails(b){
 const rows=[
 ['Product code',b.code||b.productCode],['Generation',b.generation],['Product line',b.productLine],
 ['System',b.system],['Type',b.type],['Spin direction',b.spinDirection],['Manufacturer',b.manufacturer],
 ['Known as',b.alsoKnownAs],['Blader / owner',b.ownerCharacter],['Stock combo',b.stockCombo],['Bit-Beast / avatar',b.bitBeast||b.components?.bitBeast],
 ['Full combo weight',b.weightGrams!=null?b.weightGrams+' g':null],
 ['Blade-only weight',b.bladeWeightGrams!=null?b.bladeWeightGrams+' g':null],
 ['Weight range',Array.isArray(b.weightRangeGrams)?b.weightRangeGrams.join('–')+' g':null],
 ['Blade diameter',b.bladeDiameterMm!=null?b.bladeDiameterMm+' mm':(b.diameterMm!=null?b.diameterMm+' mm':null)],
 ['Release date',b.releaseDate],['Limited release date',b.limitedReleaseDate],['Release year',b.releaseYear],
 ['Printed stats',b.printedStats?Object.entries(b.printedStats).map(([k,v])=>k+' '+v).join(' · '):null],
 ['Special features',b.specialFeatures],['Description',b.description],['Catalog notes',b.notes],['Source quality',b.sourceQuality]
 ];
 const componentIds=b.componentPartIds||[];
 const componentParts=componentIds.map(id=>db.parts.find(p=>p.id===id)).filter(Boolean);
 const components=componentParts.length?'<h3 class="detail-subhead">Stock-combo component specifications</h3><div class="component-spec-list">'+componentParts.map(p=>'<div class="component-spec"><div class="component-spec-head"><b>'+esc(p.name)+'</b><span class="pill">'+esc(p.kind)+'</span></div><div class="muted small">'+esc(p.system||p.generation||'')+'</div>'+(p.weightGrams!=null?'<div class="small">Weight: '+esc(p.weightGrams)+' g</div>':'')+(p.heightMm!=null?'<div class="small">Height: '+esc(p.heightMm)+' mm</div>':'')+(p.printedStats?'<div class="small">Stats: '+Object.entries(p.printedStats).map(([k,v])=>esc(k)+' '+esc(v)).join(' · ')+'</div>':'')+(p.sourceQuality?'<div class="muted small">'+esc(p.sourceQuality)+'</div>':'')+(p.source?'<a class="detail-link small" href="'+esc(p.source)+'" target="_blank" rel="noopener">Component source ↗</a>':'')+'</div>').join('')+'</div>':'';
 const evolution=(b.evolutionIds||[]).map(id=>db.beys.find(x=>x.id===id)).filter(Boolean);
 const evolutionHtml=evolution.length?'<h3 class="detail-subhead">Evolution / related Beyblades</h3><div class="evolution-list">'+evolution.map(x=>'<button class="quiet" data-action="details" data-id="'+esc(x.id)+'">'+esc(x.name)+(x.stockCombo?' · '+esc(x.stockCombo):'')+'</button>').join('')+'</div>':'';
 $('#detailTitle').textContent=b.name;
 $('#detailContent').innerHTML='<div class="detail-specs">'+rows.filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>'<div class="detail-spec"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+components+evolutionHtml+(b.imageSource?'<p><a class="detail-link" href="'+esc(b.imageSource)+'" target="_blank" rel="noopener">Open image reference ↗</a></p>':'')+(b.source?'<p><a class="detail-link" href="'+esc(b.source)+'" target="_blank" rel="noopener">Open catalog source ↗</a></p>':'')+(b.specificationSource?'<p><a class="detail-link" href="'+esc(b.specificationSource)+'" target="_blank" rel="noopener">Open detailed blade specification ↗</a></p>':'')+(b.officialSource?'<p><a class="detail-link" href="'+esc(b.officialSource)+'" target="_blank" rel="noopener">Open manufacturer source ↗</a></p>':'');
 $('#detailsDialog').showModal();
}
function beyCard(b){const owned=b.status==='owned',img=b.image?'<img src="'+esc(b.image)+'" alt="'+esc(b.name)+'" loading="lazy" onerror="this.remove()">':'<div class="placeholder-bey">B</div>';const combo=b.stockCombo?'<div class="small muted">Stock combo: <b>'+esc(b.stockCombo)+'</b></div>':'';const owner=b.ownerCharacter?'<div class="small muted">Blader: '+esc(b.ownerCharacter)+'</div>':'';const weight=b.weightGrams!=null?'<div class="small muted">Stock weight: '+esc(b.weightGrams)+' g</div>':'';const stats=b.printedStats?'<div class="small muted">A '+esc(b.printedStats.attack??'—')+' · D '+esc(b.printedStats.defense??'—')+' · S '+esc(b.printedStats.stamina??'—')+'</div>':'';return '<article class="card"><div class="product-art">'+img+'</div><div class="card-body"><h3>'+esc(b.name)+'</h3><div class="muted small">'+esc(b.code||b.productCode||'No model code')+' · '+esc(b.productLine||b.generation||'Unspecified')+'</div><span class="pill '+(owned?'cyan':'red')+'">'+esc(owned?'Owned':b.status||'Catalog')+'</span><span class="pill">'+esc(b.type||'Unknown type')+'</span>'+combo+owner+weight+stats+'<div class="card-actions"><button class="quiet" data-action="details" data-id="'+b.id+'">Full specifications</button>'+(owned?'<button class="quiet" data-action="edit" data-id="'+b.id+'">Edit collection record</button><button class="quiet" data-action="remove" data-id="'+b.id+'">Remove</button>':'<button class="primary" data-action="own" data-id="'+b.id+'">＋ Add to collection</button>')+'</div></div></article>'}
function render(){
 renderStats();document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.view===view));
 const v=$('#view');({overview:overview,collection:collection,profile:profile,catalog:catalog,anime:anime,timeline:timeline,characters:characters,battles:battles,releases:releases,news:news,parts:parts}[view]||overview)(v);
}
function overview(v){const owned=db.beys.filter(b=>b.status==='owned');const recent=[...db.events].sort((a,b)=>(a.date||'').localeCompare(b.date||''));v.innerHTML=head('Collector dashboard','A live snapshot of the records saved in this browser.')+'<div class="columns"><div class="panel"><h3>Collection at a glance</h3><div class="list-row"><div><strong>Owned Beyblades</strong><small>Personal collection records</small></div><b>'+owned.reduce((n,b)=>n+(+b.quantity||1),0)+'</b></div><div class="list-row"><div><strong>Wishlist</strong><small>Products you want to find</small></div><b>'+db.beys.filter(b=>b.status==='wishlist').length+'</b></div><div class="list-row"><div><strong>On the way</strong><small>Incoming purchases</small></div><b>'+db.beys.filter(b=>b.status==='incoming').length+'</b></div><div class="list-row"><div><strong>Characters / episodes</strong><small>Reference records entered</small></div><b>'+db.characters.length+' / '+db.episodes.length+'</b></div><div class="list-row"><div><strong>Appearance links</strong><small>Beyblade-to-episode connections</small></div><b>'+db.appearances.length+'</b></div></div><div class="panel"><h3>Quick actions</h3><div class="list-row"><div><strong>Add to collection</strong><small>Record a Beyblade you own</small></div><button class="primary" data-action="add">Add</button></div><div class="list-row"><div><strong>Record an episode</strong><small>Build the anime index</small></div><button class="quiet" data-action="add-episode">Add</button></div><div class="list-row"><div><strong>Record a timeline event</strong><small>Product, anime or franchise milestone</small></div><button class="quiet" data-action="add-event">Add</button></div><div class="list-row"><div><strong>Back up your data</strong><small>Export all records as JSON</small></div><button class="quiet" data-action="backup">Export</button></div></div></div><div style="margin-top:15px" class="panel"><h3>Recently added Beyblades</h3><div class="grid">'+(db.beys.filter(b=>b.status==='owned').slice(-3).reverse().map(beyCard).join('')||'<p class="muted small">Your collection is empty. Add your first Beyblade to begin.</p>')+'</div></div>'}
function collection(v){v.innerHTML=head('My Collection','Your owned products, duplicates, condition and purchase records.','<button class="primary" data-action="add">＋ Add Beyblade</button>')+'<div class="toolbar"><input id="searchBey" placeholder="Search name, code, notes…"><select id="filterGen"><option value="">All generations</option>'+['Beyblade X','Burst','Metal Fight','Plastic Generation','Spin-offs','Other'].map(x=>'<option>'+x+'</option>').join('')+'</select><select id="filterType"><option value="">All types</option>'+['Attack','Defense','Stamina','Balance'].map(x=>'<option>'+x+'</option>').join('')+'</select><select id="filterStatus"><option value="owned">Owned</option><option value="">All statuses</option><option value="wishlist">Wishlist</option><option value="incoming">On the way</option><option value="catalog">Catalog only</option></select></div><div class="grid" id="beyGrid"></div>';filterBeys()}
function filterBeys(){const q=($('#searchBey')?.value||'').toLowerCase(),g=$('#filterGen')?.value||'',t=$('#filterType')?.value||'',s=$('#filterStatus')?.value||'owned';const items=db.beys.filter(b=>(!q||[b.name,b.code,b.notes,b.stockCombo,b.ownerCharacter,b.productLine,b.alsoKnownAs,b.manufacturer].join(' ').toLowerCase().includes(q))&&(!g||b.generation===g)&&(!t||b.type===t)&&(!s||b.status===s));$('#beyGrid').innerHTML=items.map(beyCard).join('')||empty('No matching Beyblades','Try another filter or add a new record.')}
function catalog(v){
 const gens=[...new Set(db.beys.map(b=>b.generation).filter(Boolean))].sort(),types=[...new Set(db.beys.map(b=>b.type).filter(Boolean))].sort(),systems=[...new Set(db.beys.map(b=>b.system||b.productLine).filter(Boolean))].sort();
 v.innerHTML=head('Beyblade Database','Browse detailed product variants, stock combos, component specifications and evolution lines.','<button class="primary" data-action="add-catalog">＋ Add catalog entry</button>')+'<div class="toolbar"><input id="catalogSearch" placeholder="Search name, code, combo, owner or component…" value="'+esc(catalogFilters.search)+'"><select id="catalogGen"><option value="">All generations</option>'+gens.map(x=>'<option value="'+esc(x)+'"'+(catalogFilters.generation===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select><select id="catalogType"><option value="">All types</option>'+types.map(x=>'<option value="'+esc(x)+'"'+(catalogFilters.type===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select><select id="catalogSystem"><option value="">All systems / product lines</option>'+systems.map(x=>'<option value="'+esc(x)+'"'+(catalogFilters.system===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></div><div class="muted small" id="catalogCount"></div><div class="grid" id="catalogGrid">'+db.beys.map(beyCard).join('')+'</div>';
 $('#catalogSearch').addEventListener('input',filterCatalog);$('#catalogGen').addEventListener('change',filterCatalog);$('#catalogType').addEventListener('change',filterCatalog);$('#catalogSystem').addEventListener('change',filterCatalog);filterCatalog();
}
function filterCatalog(){
 if(!$('#catalogSearch'))return;
 const q=$('#catalogSearch').value.toLowerCase(),g=$('#catalogGen').value,t=$('#catalogType').value,s=$('#catalogSystem').value;
 catalogFilters={search:$('#catalogSearch').value,generation:g,type:t,system:s};
 const items=db.beys.filter(b=>(!q||JSON.stringify(b).toLowerCase().includes(q))&&(!g||b.generation===g)&&(!t||b.type===t)&&(!s||(b.system||b.productLine)===s));
 $('#catalogGrid').innerHTML=items.map(beyCard).join('')||empty('No catalog matches','Try a different search or filter.');
 $('#catalogCount').textContent=items.length+' of '+db.beys.length+' catalog records';
}
function accountDate(value){
 if(!value)return 'Not available';
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'Not available':date.toLocaleString();
}
function profile(v){
 const user=currentSession?.user||{},verified=!!(user.email_confirmed_at||user.confirmed_at),syncStatus=$('#saveState')?.textContent||'Status unavailable';
 const expiry=currentSession?.expires_at?accountDate(currentSession.expires_at*1000):'Active';
 v.innerHTML=head('Profile & Settings','Your account, security and private collection sync status.')+
 '<div class="columns profile-grid"><div class="panel profile-panel"><h3>Account</h3>'+
 '<div class="list-row"><div><strong>Email</strong><small>Signed-in account</small></div><b>'+esc(user.email||'Not available')+'</b></div>'+
 '<div class="list-row"><div><strong>Account status</strong><small>Authentication</small></div><b class="profile-status">'+(currentSession?'Signed in':'Not signed in')+'</b></div>'+
 '<div class="list-row"><div><strong>Email verification</strong><small>Supabase account status</small></div><b class="profile-status">'+(verified?'Verified':'Not verified')+'</b></div>'+
 '<div class="list-row"><div><strong>Member since</strong><small>Account created</small></div><b>'+esc(accountDate(user.created_at))+'</b></div>'+
 '<div class="list-row"><div><strong>Last sign-in</strong><small>Most recent authentication</small></div><b>'+esc(accountDate(user.last_sign_in_at))+'</b></div>'+
 '<div class="list-row"><div><strong>Session</strong><small>Current login</small></div><b>'+esc(expiry)+'</b></div></div>'+
 '<div class="panel profile-panel"><h3>Private collection sync</h3>'+
 '<div class="list-row"><div><strong>Cloud status</strong><small>Most recent save result</small></div><b>'+esc(syncStatus)+'</b></div>'+
 '<div class="list-row"><div><strong>Collection records</strong><small>Stored in your existing private account</small></div><b>'+db.beys.filter(b=>b.status==='owned').length+' owned · '+db.beys.filter(b=>b.status==='wishlist').length+' wishlist</b></div>'+
 '<p class="muted small">Your collection continues to sync through your signed-in account.</p></div></div>'+
 '<div class="panel profile-security"><h3>Password & security</h3><p class="muted">Send a secure password reset link to '+esc(user.email||'your account email')+'. The link returns here to set a new password.</p><button class="primary" data-action="profile-reset-password"'+(authBusy?' disabled':'')+'>Email password reset link</button>'+
 '<p class="auth-message" role="status">'+esc(profileNotice)+'</p></div>';
}
function anime(v){const episodes=[...db.episodes].sort((a,b)=>(a.series||'').localeCompare(b.series||'')||(a.season||'').localeCompare(b.season||'')||(+a.number||0)-(+b.number||0));const coverage='<div class="panel" style="margin-bottom:14px"><h3>Franchise series coverage</h3>'+(db.series||[]).map(s=>'<div class="list-row"><div><strong>'+esc(s.name)+'</strong>'+'<small>'+esc(s.coverage||'Coverage not documented')+'</small></div><span class="pill">'+esc(s.episodeCount||0)+' episodes · '+esc(s.status||'In progress')+'</span></div>').join('')+'</div>';v.innerHTML=head('Anime & Episodes','Reference episodes include Japanese original air dates; English dub dates appear separately when verified.','<button class="primary" data-action="add-episode">＋ Add episode</button>')+coverage+'<div class="toolbar"><input id="episodeSearch" placeholder="Search series, season, title or episode…"><select id="episodeSeries"><option value="">All series</option>'+[...new Set(episodes.map(e=>e.series).filter(Boolean))].sort().map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></div><div class="columns"><div class="panel"><h3>Episode guide <span class="muted small">('+episodes.length+' records)</span></h3><div id="episodeList">'+episodeRows(episodes)+'</div></div><div class="panel"><h3>Beyblade appearances</h3><button class="primary" data-action="add-appearance">＋ Link Beyblade to episode</button>'+db.appearances.map(a=>{const b=db.beys.find(x=>x.id===a.beyId),e=db.episodes.find(x=>x.id===a.episodeId);return '<div class="list-row"><div><strong>'+esc(b?.name||'Missing Beyblade')+'</strong><small>'+esc(e?.series||'')+' · Ep. '+esc(e?.number||'?')+' — '+esc(e?.title||'Episode removed')+'</small><small>'+esc(a.character||'Character not specified')+' · '+esc(a.kind||'Appearance')+'</small></div><button class="quiet" data-action="delete-appearance" data-id="'+a.id+'">×</button></div>'}).join('')+'</div></div>';$('#episodeSearch').addEventListener('input',filterEpisodes);$('#episodeSeries').addEventListener('change',filterEpisodes)}
function episodeRows(items){return items.map(e=>'<div class="list-row"><div><strong>'+esc(e.series)+' · '+esc(e.season||'')+' · Ep. '+esc(e.number)+'</strong><small>'+esc(e.title)+' · Japan: '+esc(e.originalDate||e.date||'Not verified')+' · '+esc(e.englishDateLabel||'English')+': '+esc(e.englishDate||'Not verified')+'</small>'+(e.englishTvDate&&e.englishTvDate!==e.englishDate?'<small>US TV: '+esc(e.englishTvDate)+'</small>':'')+(e.canadianDate?'<small>Canada: '+esc(e.canadianDate)+'</small>':'')+(e.japaneseTitle&&e.japaneseTitle!==e.title?'<small>Japanese title: '+esc(e.japaneseTitle)+'</small>':'')+(e.englishTitle&&e.englishTitle!==e.title?'<small>English episode '+esc(e.englishEpisodeNumber||'')+': '+esc(e.englishTitle)+'</small>':'')+(e.englishPartTitle?'<small>English segment: '+esc(e.englishPartTitle)+'</small>':'')+(e.source?'<small><a class="detail-link" href="'+esc(e.source)+'" target="_blank" rel="noopener">Source ↗</a></small>':'')+'</div>'+(e.catalog?'<span class="pill cyan">Reference</span>':'<button class="quiet" data-action="delete-episode" data-id="'+e.id+'">Delete</button>')+'</div>').join('')||'<p class="muted small">No matching episodes.</p>'}
function filterEpisodes(){const q=$('#episodeSearch').value.toLowerCase(),s=$('#episodeSeries').value;const items=db.episodes.filter(e=>(!s||e.series===s)&&(!q||[e.series,e.season,e.number,e.title].join(' ').toLowerCase().includes(q)));$('#episodeList').innerHTML=episodeRows(items)}
function timeline(v){const events=[...db.events].sort((a,b)=>(a.date||'').localeCompare(b.date||''));v.innerHTML=head('Franchise Timeline','A chronological view of product launches, anime debuts, battles and franchise milestones.','<button class="primary" data-action="add-event">＋ Add event</button>')+(events.length?'<div class="panel"><div class="timeline">'+events.map(e=>'<div class="time-item"><h4>'+esc(e.title)+' <span class="pill">'+esc(e.category)+'</span></h4><p>'+esc(e.date||'Date unknown')+' · '+esc(e.description||'')+(e.source?' · <a class="detail-link" href="'+esc(e.source)+'" target="_blank" rel="noopener">Source ↗</a>':'')+'</p></div>').join('')+'</div></div>':empty('Your timeline starts here','Add verified release dates, first appearances, movies and important franchise events.'))}
function characters(v){v.innerHTML=head('Characters','Reference profiles include teams, signature Beyblades and first appearances where sourced.','<button class="primary" data-action="add-character">＋ Add character</button>')+'<div class="toolbar"><input id="characterSearch" placeholder="Search character, team or Beyblade…"><select id="characterSeries"><option value="">All generations / series</option>'+[...new Set(db.characters.map(c=>c.series).filter(Boolean))].sort().map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></div><div class="grid" id="characterGrid">'+characterRows(db.characters)+'</div>';$('#characterSearch').addEventListener('input',filterCharacters);$('#characterSeries').addEventListener('change',filterCharacters)}
function characterRows(items){return items.map(c=>'<article class="card"><div class="card-body"><h3>'+esc(c.name)+'</h3><span class="pill">'+esc(c.series||c.generation||'Unknown series')+'</span>'+(c.team?'<p class="small">Team: '+esc(c.team)+'</p>':'')+(c.firstAppearance?'<p class="small">First appearance: '+esc(c.firstAppearance)+'</p>':'')+'<p class="muted small">'+esc(c.notes||'No notes yet.')+'</p>'+(c.beybladeIds?.length?'<div class="small">Beyblades: '+c.beybladeIds.map(id=>{const b=db.beys.find(x=>x.id===id);return b?'<button class="quiet" data-action="details" data-id="'+b.id+'">'+esc(b.name)+(b.stockCombo?' · '+esc(b.stockCombo):'')+'</button>':''}).join(' ')+'</div>':(c.beyblades?.length?'<p class="small">Beyblades: '+esc(c.beyblades.join('; '))+'</p>':''))+'<p class="small">Episode links: '+db.appearances.filter(a=>a.character===c.name).length+'</p>'+(c.source?'<p><a class="detail-link" href="'+esc(c.source)+'" target="_blank" rel="noopener">Character source ↗</a></p>':'')+(c.catalog?'':'<button class="quiet" data-action="delete-character" data-id="'+c.id+'">Delete</button>')+'</div></article>').join('')||empty('No character records yet','Add a character or load more reference data.')}
function filterCharacters(){const q=$('#characterSearch').value.toLowerCase(),s=$('#characterSeries').value;$('#characterGrid').innerHTML=characterRows(db.characters.filter(c=>(!s||c.series===s||c.generation===s)&&(!q||[c.name,c.team,c.series,c.notes,(c.beyblades||[]).join(' ')].join(' ').toLowerCase().includes(q))))}
function battles(v){v.innerHTML=head('Battle Log','A curated local set of sourced anime matchups, with a link to the much larger searchable franchise archive.','<button class="primary" data-action="add-battle">＋ Log battle</button>')+'<div class="panel" style="margin-bottom:14px"><h3>Complete external battle archive</h3><p class="muted small">The source archive reports more than 2,800 battles across the Original series, Metal Saga, Burst, Beyblade X and spin-offs. The Hub currently includes a smaller curated set of 58 local battle records; the external archive has not been copied in full.</p><a class="detail-link" href="https://beybladewiki.com/wiki/battles?era=x" target="_blank" rel="noopener">Open searchable franchise battle archive ↗</a></div><div class="toolbar"><input id="battleSearch" placeholder="Search bladers, Beyblades or series…"></div><div class="panel"><h3>Local battle records <span class="muted small">('+db.battles.length+')</span></h3><div id="battleList">'+battleRows(db.battles)+'</div></div>';$('#battleSearch').addEventListener('input',filterBattles)}
function battleRows(items){return items.map(b=>'<div class="list-row"><div><strong>'+esc(b.left)+' vs '+esc(b.right)+'</strong><small>'+esc(b.series||'Personal battle')+(b.episode?' · '+esc(b.episode):'')+(b.date?' · '+esc(b.date):'')+(b.stadium?' · '+esc(b.stadium):'')+'</small><small>Winner: '+esc(b.winner||'Not recorded')+(b.finish?' · '+esc(b.finish):'')+'</small>'+(b.source?'<small><a class="detail-link" href="'+esc(b.source)+'" target="_blank" rel="noopener">Battle source ↗</a></small>':'')+'</div>'+(b.catalog?'':'<button class="quiet" data-action="delete-battle" data-id="'+b.id+'">Delete</button>')+'</div>').join('')||'<p class="muted small">No matching battle records.</p>'}
function filterBattles(){const q=$('#battleSearch').value.toLowerCase();$('#battleList').innerHTML=battleRows(db.battles.filter(b=>[b.left,b.right,b.winner,b.finish,b.series,b.episode].join(' ').toLowerCase().includes(q)))}
function releases(v){const items=[...db.releases].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));v.innerHTML=head('Releases & Wishlist','Browse dated product releases and year-only catalog entries. Year-only records do not imply an exact date or region.','<button class="primary" data-action="add-release">＋ Add release</button>')+'<div class="columns"><div class="panel"><h3>Release tracker <span class="muted small">('+items.length+' records)</span></h3><div class="toolbar"><input id="releaseSearch" placeholder="Search product, code, brand or year…"><select id="releaseBrand"><option value="">All brands</option>'+[...new Set(items.map(r=>r.brand).filter(Boolean))].sort().map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></div><div id="releaseList">'+releaseRows(items.slice(0,50))+'</div><p id="releaseCount" class="muted small">Showing '+Math.min(50,items.length)+' of '+items.length+' releases. Search to narrow the list.</p></div><div class="panel"><h3>Wishlist</h3>'+(db.beys.filter(b=>b.status==='wishlist'||b.status==='incoming').map(b=>'<div class="list-row"><div><strong>'+esc(b.name)+'</strong><small>'+esc(b.code)+' · '+esc(b.status)+'</small></div><b>'+money(b.price)+'</b></div>').join('')||'<p class="muted small">Mark a catalog record as Wishlist to see it here.</p>')+'</div></div>';$('#releaseSearch').addEventListener('input',filterReleases);$('#releaseBrand').addEventListener('change',filterReleases)}
function releaseRows(items){return items.map(r=>'<div class="list-row"><div><strong>'+esc(r.name)+'</strong><small>'+esc(r.productCode||'')+(r.productCode?' · ':'')+esc(r.brand||'Brand unknown')+' · '+esc(r.date||'Date TBA')+' · '+esc(r.region||'Region unknown')+'</small>'+(r.priceYen?'<small>List price: ¥'+esc(r.priceYen)+'</small>':'')+(r.notes?'<small>'+esc(r.notes)+'</small>':'')+(r.source?'<small><a class="detail-link" href="'+esc(r.source)+'" target="_blank" rel="noopener">Source ↗</a></small>':'')+'</div><span class="pill">'+esc(r.status||'Watching')+'</span></div>').join('')||'<p class="muted small">No matching releases.</p>'}
function filterReleases(){const q=$('#releaseSearch').value.toLowerCase(),brand=$('#releaseBrand').value,all=[...db.releases].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))),items=all.filter(r=>(!brand||r.brand===brand)&&(!q||[r.name,r.productCode,r.brand,r.date,r.region,r.status].join(' ').toLowerCase().includes(q)));$('#releaseList').innerHTML=releaseRows(items.slice(0,50));$('#releaseCount').textContent='Showing '+Math.min(50,items.length)+' of '+items.length+' matching releases ('+all.length+' total).'+(items.length>50?' Refine the search to narrow the list.':'')}
function news(v){
 const items=[...(db.news||[])].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 const categories=[...new Set(items.map(n=>n.category).filter(Boolean))].sort();
 v.innerHTML=head('News & Updates','Official announcements, anime news, tournaments, events, campaigns and franchise updates.')+
 '<div class="news-layout"><div class="panel"><div class="toolbar"><input id="newsSearch" placeholder="Search announcements…"><select id="newsCategory"><option value="">All topics</option>'+categories.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></div><div id="newsList">'+newsRows(items.slice(0,40))+'</div><p id="newsCount" class="muted small">Showing '+Math.min(40,items.length)+' of '+items.length+' updates.</p></div><aside class="panel"><h3>Official news sources</h3><p class="muted small">Follow announcements from the Beyblade teams and broadcasters.</p><div class="news-source-links"><a class="detail-link" href="https://beyblade.com/news/" target="_blank" rel="noopener">Beyblade.com global news ↗</a><a class="detail-link" href="https://beyblade.takaratomy.co.jp/english/beyblade-x/news/" target="_blank" rel="noopener">Takara Tomy Japan news ↗</a><a class="detail-link" href="https://newsroom.hasbro.com/" target="_blank" rel="noopener">Hasbro newsroom ↗</a><a class="detail-link" href="https://www.tv-tokyo.co.jp/anime/beyblade/" target="_blank" rel="noopener">TV Tokyo anime site ↗</a></div><p class="muted small">Some Takara Tomy announcements are published in Japanese. The source link opens the original announcement.</p></aside></div>';
 $('#newsSearch').addEventListener('input',filterNews);$('#newsCategory').addEventListener('change',filterNews)
}
function newsRows(items){return items.map(n=>'<article class="news-item"><div class="news-meta"><span class="pill">'+esc(n.category||'Update')+'</span><time>'+esc(n.date||'Date unknown')+'</time><span class="muted small">'+esc(n.sourceName||'Official source')+(n.region?' · '+esc(n.region):'')+'</span></div><h3>'+esc(n.title)+'</h3><p>'+esc(n.summary||'Open the official source for full details.')+'</p>'+(n.source?'<a class="detail-link" href="'+esc(n.source)+'" target="_blank" rel="noopener">Read announcement ↗</a>':'')+'</article>').join('')||'<p class="muted small">No announcements match this search.</p>'}
function filterNews(){const q=$('#newsSearch').value.toLowerCase(),category=$('#newsCategory').value,all=[...(db.news||[])].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))),items=all.filter(n=>(!category||n.category===category)&&(!q||[n.title,n.summary,n.category,n.date,n.sourceName,n.region].join(' ').toLowerCase().includes(q)));$('#newsList').innerHTML=newsRows(items.slice(0,40));$('#newsCount').textContent='Showing '+Math.min(40,items.length)+' of '+items.length+' matching updates.'+(items.length>40?' Refine the search to narrow the list.':'')}
function parts(v){const stock=db.combos.filter(c=>c.catalog),mine=db.combos.filter(c=>!c.catalog);v.innerHTML=head('Parts & Combos','Browse component specifications and verified stock combinations. Your saved combos remain separate.','<button class="primary" data-action="add-part">＋ Add custom part</button>')+'<div class="columns"><div class="panel"><h3>Parts catalog & inventory <span class="muted small">('+db.parts.length+' records)</span></h3><div class="toolbar"><input id="partSearch" placeholder="Search part name, code or type…"><select id="partKind"><option value="">All part classes</option>'+[...new Set(db.parts.map(p=>p.kind).filter(Boolean))].sort().map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></div><div id="partList">'+partRows(db.parts)+'</div></div><div class="panel"><h3>Stock combo catalog <span class="muted small">('+stock.length+' records)</span></h3><input id="stockComboSearch" class="field-input" style="width:100%;margin-bottom:10px" placeholder="Search Beyblade, combo or product code…"><div id="stockComboList">'+stockComboRows(stock.slice(0,40))+'</div><p id="stockComboCount" class="muted small">Showing '+Math.min(40,stock.length)+' of '+stock.length+' stock combos. Search to narrow the list.</p><hr style="border-color:var(--line);margin:18px 0"><h3>My saved combos</h3><button class="quiet" data-action="add-combo">＋ Save personal combo</button>'+(mine.map(c=>'<div class="list-row"><div><strong>'+esc(c.name)+'</strong><small>'+esc(c.parts)+'</small></div><button class="quiet" data-action="delete-combo" data-id="'+c.id+'">Delete</button></div>').join('')||'<p class="muted small">No personal combos saved yet.</p>')+'</div></div>';$('#partSearch').addEventListener('input',filterParts);$('#partKind').addEventListener('change',filterParts);$('#stockComboSearch').addEventListener('input',filterStockCombos)}
function stockComboRows(items){return items.map(c=>'<div class="list-row"><div><strong>'+esc(c.name)+'</strong><small>'+esc(c.productCode||'')+(c.productCode?' · ':'')+esc(c.generation||'')+' · '+esc(c.parts)+'</small></div><button class="quiet" data-action="details" data-id="'+esc(c.beybladeId)+'">Specifications</button></div>').join('')||'<p class="muted small">No stock combos match that search.</p>'}
function filterStockCombos(){const q=$('#stockComboSearch').value.toLowerCase(),all=db.combos.filter(c=>c.catalog),items=all.filter(c=>[c.name,c.parts,c.productCode,c.generation].join(' ').toLowerCase().includes(q));$('#stockComboList').innerHTML=stockComboRows(items.slice(0,40));$('#stockComboCount').textContent='Showing '+Math.min(40,items.length)+' of '+items.length+' matching stock combos ('+all.length+' total).'+(items.length>40?' Refine the search to narrow the list.':'')}
function partRows(items){return items.map(p=>'<div class="list-row"><div><strong>'+esc(p.name)+'</strong><small>'+esc(p.kind||'Part')+' · '+esc(p.system||'Custom')+' · '+esc(p.type||'Type not specified')+(p.weightGrams!=null?' · '+p.weightGrams+' g':'')+'</small>'+(p.printedStats?'<small>Stats: '+Object.entries(p.printedStats).map(([k,v])=>k+' '+v).join(' · ')+'</small>':'')+(p.heightMm?'<small>Height: '+p.heightMm+' mm</small>':'')+(p.source?'<small><a class="detail-link" href="'+esc(p.source)+'" target="_blank" rel="noopener">Reference ↗</a></small>':'')+'<small>In your inventory: '+esc(p.quantity||0)+' · Used in '+esc(p.beybladeCount||0)+' catalog combos</small></div><div class="card-actions">'+(p.catalog?'<button class="quiet" data-action="add-part-to-inventory" data-id="'+p.id+'">＋ Add</button>'+(+p.quantity>0?'<button class="quiet" data-action="remove-part-from-inventory" data-id="'+p.id+'">− Remove</button>':''):'<button class="quiet" data-action="delete-part" data-id="'+p.id+'">Delete</button>')+'</div></div>').join('')||'<p class="muted small">No matching parts.</p>'}
function filterParts(){const q=$('#partSearch').value.toLowerCase(),kind=$('#partKind').value;$('#partList').innerHTML=partRows(db.parts.filter(p=>(!kind||p.kind===kind)&&(!q||[p.name,p.code,p.kind,p.type,p.system].join(' ').toLowerCase().includes(q))))}
function formPrompt(title,fields,callback){const dialog=$('#entryDialog'),form=$('#entryForm'),container=$('#entryFields');$('#entryTitle').textContent=title;container.replaceChildren();for(const f of fields){const label=document.createElement('label'),caption=document.createElement('span'),input=document.createElement('input');caption.textContent=f[0];input.type=/url/i.test(f[0])?'url':'text';input.autocomplete='off';input.value=f[1]||'';input.setAttribute('aria-label',f[0]);label.append(caption,input);container.append(label)}form.onsubmit=e=>{e.preventDefault();const values={};[...container.querySelectorAll('input')].forEach((input,i)=>{values[fields[i][2]||fields[i][0]]=input.value.trim()});dialog.close();callback(values)};dialog.showModal()}
function addEpisode(){formPrompt('Add anime episode',[['Series / anime title'],['Season or arc (optional)'],['Episode number'],['Japanese episode title'],['Japanese original air date (YYYY-MM-DD, optional)'],['English dub episode number (optional)'],['English episode title (optional)'],['English dub air date (YYYY-MM-DD, optional)'],['Episode or source URL (optional)']],x=>{db.episodes.push({id:uid(),series:x['Series / anime title'],season:x['Season or arc (optional)'],number:x['Episode number'],title:x['Japanese episode title'],date:x['Japanese original air date (YYYY-MM-DD, optional)'],originalDate:x['Japanese original air date (YYYY-MM-DD, optional)'],englishEpisodeNumber:x['English dub episode number (optional)']||null,englishTitle:x['English episode title (optional)']||null,englishDate:x['English dub air date (YYYY-MM-DD, optional)']||null,source:x['Episode or source URL (optional)']});save();render()})}
function addEvent(){formPrompt('Add timeline event',[['Event title'],['Date (YYYY-MM-DD; approximate dates allowed with note)'],['Category (Product / Anime / Franchise / Battle)'],['Description'],['Source URL (optional)']],x=>{db.events.push({id:uid(),title:x['Event title'],date:x['Date (YYYY-MM-DD; approximate dates allowed with note)'],category:x['Category (Product / Anime / Franchise / Battle)'],description:x.Description,source:x['Source URL (optional)']});save();render()})}
function addAppearance(){if(!db.beys.length||!db.episodes.length){alert('Add at least one Beyblade and one episode first.');return}formPrompt('Link Beyblade to episode',[['Beyblade name (exactly as shown)',db.beys[0].name,'bey'],['Episode title',db.episodes[0].title,'ep'],['Character using it (optional)','','character'],['Appearance type (debut / battle / background / flashback)','battle','kind']],x=>{const b=db.beys.find(z=>z.name.toLowerCase()===x.bey.toLowerCase()),e=db.episodes.find(z=>z.title.toLowerCase()===x.ep.toLowerCase());if(!b||!e){alert('Could not match the Beyblade or episode. Check the names.');return}db.appearances.push({id:uid(),beyId:b.id,episodeId:e.id,character:x.character,kind:x.kind});save();render()})}
function backup(){const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='beyblade-hub-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();URL.revokeObjectURL(a.href)}
function openBey(b){$('#dialogTitle').textContent=b?'Edit Beyblade':'Add a Beyblade';$('#recordId').value=b?.id||'';for(const [id,key] of Object.entries({name:'name',code:'code',generation:'generation',type:'type',status:'status',quantity:'quantity',condition:'condition',price:'price',purchaseDate:'purchaseDate',image:'image',notes:'notes'}))$('#'+id).value=b?.[key]??({quantity:1,status:'owned',condition:'Unknown'}[key]||'');$('#recordDialog').showModal()}
function handle(action,id){const b=db.beys.find(x=>x.id===id);switch(action){case'add':case'add-catalog':openBey();break;case'edit':openBey(b);break;case'own':if(b){const catalogPosition=view==='catalog'?window.scrollY:null;b.status='owned';b.quantity=Math.max(1,+b.quantity||1);save();render();if(catalogPosition!==null)requestAnimationFrame(()=>window.scrollTo(0,catalogPosition))}break;case'remove':if(b&&confirm('Remove this Beyblade from your collection?')){b.status='catalog';b.quantity=0;save();render()}break;case'details':if(b){if($('#detailsDialog').open)$('#detailsDialog').close();beyDetails(b)}break;case'backup':backup();break;case'profile-reset-password':sendProfilePasswordReset();break;case'add-episode':addEpisode();break;case'add-event':addEvent();break;case'add-appearance':addAppearance();break;case'add-character':formPrompt('Add character',[['Character name'],['Series / generation'],['Notes (optional)']],x=>{db.characters.push({id:uid(),name:x['Character name'],series:x['Series / generation'],notes:x['Notes (optional)']});save();render()});break;case'add-battle':formPrompt('Log battle',[['Beyblade / blader 1'],['Beyblade / blader 2'],['Winner'],['Date (YYYY-MM-DD)'],['Stadium'],['Finish type']],x=>{db.battles.push({id:uid(),left:x['Beyblade / blader 1'],right:x['Beyblade / blader 2'],winner:x.Winner,date:x['Date (YYYY-MM-DD)'],stadium:x.Stadium,finish:x['Finish type']});save();render()});break;case'add-release':formPrompt('Track release',[['Product name'],['Brand'],['Expected / actual date'],['Region'],['Status'],['Source URL']],x=>{db.releases.push({id:uid(),name:x['Product name'],brand:x.Brand,date:x['Expected / actual date'],region:x.Region,status:x.Status,source:x['Source URL']});save();render()});break;case'add-part':formPrompt('Add part',[['Part name'],['Part type (Blade / Ratchet / Bit / Driver / Other)'],['Product code'],['Quantity']],x=>{db.parts.push({id:uid(),name:x['Part name'],kind:x['Part type (Blade / Ratchet / Bit / Driver / Other)'],code:x['Product code'],quantity:+x.Quantity||1});save();render()});break;case'add-part-to-inventory':if(db.parts.some(p=>p.id===id&&p.catalog)){const p=db.parts.find(p=>p.id===id);p.quantity=(+p.quantity||0)+1;save();render()}break;case'remove-part-from-inventory':if(db.parts.some(p=>p.id===id&&p.catalog)){const p=db.parts.find(p=>p.id===id);p.quantity=Math.max(0,(+p.quantity||0)-1);save();render()}break;case'add-combo':formPrompt('Save combo',[['Combo name'],['Parts / setup']],x=>{db.combos.push({id:uid(),name:x['Combo name'],parts:x['Parts / setup']});save();render()});break;default:if(action.startsWith('delete-')&&confirm('Delete this record?')){const map={'delete-episode':'episodes','delete-appearance':'appearances','delete-character':'characters','delete-battle':'battles','delete-part':'parts','delete-combo':'combos'};const k=map[action];if(k)db[k]=db[k].filter(x=>x.id!==id);save();render()}}}
$('#tabs').addEventListener('click',e=>{const t=e.target.closest('[data-view]');if(t){view=t.dataset.view;render()}});
$('#view').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b)handle(b.dataset.action,b.dataset.id)});
$('#detailContent').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b)handle(b.dataset.action,b.dataset.id)});
$('#view').addEventListener('input',e=>{if(['searchBey','filterGen','filterType','filterStatus'].includes(e.target.id))filterBeys();if(e.target.id==='partSearch')filterParts();if(e.target.id==='characterSearch')filterCharacters();if(e.target.id==='battleSearch')filterBattles()});
$('#view').addEventListener('change',e=>{if(['filterGen','filterType','filterStatus'].includes(e.target.id))filterBeys();if(e.target.id==='partKind')filterParts();if(e.target.id==='characterSeries')filterCharacters()});
$('#addBtn').addEventListener('click',()=>openBey());$('#backupBtn').addEventListener('click',backup);$('#importBtn').addEventListener('click',()=>$('#importFile').click());$('#cancelDialog').addEventListener('click',()=>$('#recordDialog').close());$('#cancelEntry').addEventListener('click',()=>$('#entryDialog').close());$('#closeDetails').addEventListener('click',()=>$('#detailsDialog').close());$('#closeDetailsBottom').addEventListener('click',()=>$('#detailsDialog').close());
$('#recordForm').addEventListener('submit',e=>{e.preventDefault();const id=$('#recordId').value;const record={id:id||uid(),name:$('#name').value.trim(),code:$('#code').value.trim(),generation:$('#generation').value,type:$('#type').value,status:$('#status').value,quantity:+$('#quantity').value||1,condition:$('#condition').value,price:+$('#price').value||0,purchaseDate:$('#purchaseDate').value,image:$('#image').value.trim(),notes:$('#notes').value.trim()};const old=db.beys.findIndex(b=>b.id===id);if(old>=0)db.beys[old]={...db.beys[old],...record};else db.beys.push(record);save();$('#recordDialog').close();render()});
$('#importFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!d||!Array.isArray(d.beys))throw Error('Invalid backup');if(confirm('Replace the records on this device with the selected backup?')){db={...structuredClone(starter),...d};save();render()}}catch{alert('That file is not a valid Beyblade Hub backup.')}e.target.value=''});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'){e.preventDefault();backup()}});
if('serviceWorker'in navigator&&location.protocol!=='file:')window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
let authMode='signin';
function setAuthMode(mode){
 authMode=mode;
 const resetMode=mode==='set-password';
 $('#authEmailLabel').hidden=resetMode;$('#authEmail').required=!resetMode;
 $('#authPasswordLabel').hidden=mode==='recovery';$('#authPassword').required=mode==='signin'||mode==='signup'||resetMode;$('#authPassword').disabled=mode==='recovery';if(mode==='recovery')$('#authPassword').value='';
 $('#authPasswordConfirmLabel').hidden=!resetMode;$('#authPasswordConfirm').required=resetMode;
 $('#authModeBtn').hidden=resetMode;$('#forgotPasswordBtn').hidden=mode!=='signin';
 $('#authTitle').textContent=mode==='signup'?'Create your account':mode==='recovery'?'Reset your password':resetMode?'Choose a new password':'Beyblade Hub';
 $('#authCopy').textContent=mode==='signup'?'Create an account to keep your collection private and synced across devices.':mode==='recovery'?'Enter your account email and we will send a secure password reset link.':resetMode?'Choose and confirm a new password for your account.':'Sign in to access your collection. Your records are private to this account and sync across your devices.';
 $('#authSubmit').textContent=mode==='signup'?'Create account':mode==='recovery'?'Send reset link':resetMode?'Save new password':'Sign in';
 $('#authModeBtn').textContent=mode==='signup'?'I already have an account':mode==='recovery'?'Back to sign in':'Create a new account';
 $('#authPassword').autocomplete=mode==='signin'?'current-password':'new-password';
 authMessage('');
}
function showPasswordRecovery(){
 setAuthMode('set-password');$('#appShell').hidden=true;$('#authGate').hidden=false;
 authMessage('Enter and confirm your new password.');
}
async function sendProfilePasswordReset(){
 if(!sb||!currentSession?.user?.email){profileNotice='No signed-in account email is available.';render();return;}
 if(authBusy)return;
 authBusy=true;profileNotice='Sending reset link…';render();
 try{
  const {error}=await sb.auth.resetPasswordForEmail(currentSession.user.email,{redirectTo:window.location.origin+window.location.pathname});
  if(error)throw error;
  profileNotice='If an account uses this email, a password reset link has been sent.';
 }catch(error){profileNotice='Could not send the reset link: '+(error.message||'Please try again.');}
 finally{authBusy=false;render();}
}
setAuthMode('signin');
$('#authModeBtn').addEventListener('click',()=>setAuthMode(authMode==='signin'?'signup':'signin'));
$('#forgotPasswordBtn').addEventListener('click',()=>{setAuthMode('recovery');authMessage('Enter your account email address.');});
$('#authForm').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!sb){authMessage('Sign-in service is not ready. Refresh and try again.',true);return;}
 if(authBusy)return;
 authBusy=true;$('#authSubmit').disabled=true;
 const email=$('#authEmail').value.trim(),password=$('#authPassword').value;
 try{
  if(authMode==='recovery'){
   const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});
   if(error)throw error;
   authMessage('If an account uses that email, a password reset link has been sent.');
   return;
  }
  if(authMode==='set-password'){
   if(password!==$('#authPasswordConfirm').value){authMessage('The passwords do not match.',true);return;}
   const {error}=await sb.auth.updateUser({password});
   if(error)throw error;
   setAuthMode('signin');profileNotice='Your password was updated successfully.';
   if(currentSession){await loadCloud();view='profile';render();}
   else authMessage('Password updated. Sign in with your new password.');
   return;
  }
  if(authMode==='signup'){
   const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:window.location.href.split('#')[0]}});
   if(error)throw error;
   if(data.session){currentSession=data.session;await loadCloud();}
   else authMessage('Account created. Check your email for the verification link, then return here and sign in.');
  }else{
   const {data,error}=await sb.auth.signInWithPassword({email,password});
   if(error)throw error;
   currentSession=data.session;await loadCloud();
  }
 }catch(err){authMessage(err.message||'Authentication failed.',true);}
 finally{authBusy=false;$('#authSubmit').disabled=false;}
});
$('#signOutBtn').addEventListener('click',async()=>{
 if(!sb)return;
 const {error}=await sb.auth.signOut();
 if(error)authMessage(error.message,true);
});
initializeAuth();
})();