'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const paths = {
  save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  pen:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  grid:'M3 4h18v16H3zM3 10h18M10 10v10',
  spark:'M10 3Q9 12 2 13q7 1 8 9 2-8 9-9-7-1-9-10zm9-1v6m-3-3h6',
  arrow:'M3 12h17m-6-6 6 6-6 6',
  next:'m9 6 6 6-6 6',copy:'M8 8h12v13H8zM4 16H3V3h12v1',
  file:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6m-6 4h4',
  check:'m4 12 5 5L20 6',calc:'M4 2h16v20H4zM8 6h8v3H8zM8 13h1m6 0h1m-8 4h1m6 0h1'
};
function icon(name){return '<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg></i>'}
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const editions=[['08:50','First draft'],['08:56','West log'],['08:59','Correction']];
const initial='Riverloom cut water use by 40% across its factories.';
const titles={east1:'East P1 · L',east2:'East P2 · L',cloth1:'East P1 · m',cloth2:'East P2 · m',west1:'West P1 · L',west2:'West P2 · L'};
const fmt=n=>n==null?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:4});
const labels={supported:'Supported',contradicted:'Contradicted',unknown:'Insufficient evidence'};
const metrics={total:'Total water',intensity:'Water per metre',output:'Cloth output'};
const scopes={company:'Both mills combined',east:'East mill',west:'West mill',each:'Each mill'};
let edition=0,expert=false,edits={},claim=initial,parsed=RabbitEngine.parse(initial),method='Local rules',report='',sentence='',timer,shift='';
$('headline').value=claim;
$('offline').hidden=$('homeLink').hidden=location.protocol==='file:';
function toast(message){$('toast').textContent=message;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3200)}
function dialog(title,html){
  $('modalTitle').textContent=title;$('body').innerHTML=html;
  if(!$('modal').open)$('modal').showModal()
}
$('close').onclick=()=>$('modal').close();
function interpretation(p){
  if(!p.valid)return 'Could not identify one measurable claim';
  return [scopes[p.scope],metrics[p.metric],({up:'Increase',down:'Decrease',flat:'Unchanged'})[p.direction],
    p.percent==null?'':({eq:'= ',gte:p.strict?'> ':'≥ ',lte:p.strict?'< ':'≤ '}[p.op]||'')+p.percent+'%'].filter(Boolean).join(' · ')
}
function formatSource(s){
  return '<div class="label">'+esc(s.kind)+(s.stale?' · Superseded':'')+'</div><h3>'+esc(s.title)+'</h3><blockquote>'+esc(s.quote)+'</blockquote><p>'+esc(s.note)+'</p>'+
    (s.parent?'<button data-source="'+esc(s.parent)+'">Trace to referenced record '+icon('arrow')+'</button>':'')+
    (s.id==='pilot-east'?'<button data-source="east-water">East water meter</button><button data-source="east-cloth">East production ledger</button>':'')
}
function render(){
  const {sources,data:original}=RabbitEvidence.snapshot(edition,expert);
  const data={...original,...edits};
  const changed=Object.keys(edits).length>0;
  const dirty=$('headline').value.trim()!==claim;
  const result=parsed.valid?RabbitEngine.evaluate(parsed,data):{status:'unknown',reason:(parsed.issue||'')+' Try a specific comparison such as “East used 40% less water per metre.”',sentence:'',formula:'',missing:''};
  const sourceStatus=changed?'Modified scenario · Original sources below':'Original fictional records';
  const date=editions[edition][0];
  const cell=k=>{
    if(data[k]==null)return '<td>—</td>';
    const ref=k.startsWith('east')?'east-water':k.startsWith('cloth')?'east-cloth':k==='west2'&&edition===2?'west-correction':'west-water';
    return '<td><button class="number" title="Inspect original record" data-source="'+ref+'">'+fmt(data[k])+(k in edits?'*':'')+'</button></td>';
  };
  const row=(name,a,b)=>'<tr><td>'+name+'</td>'+cell(a)+cell(b)+'</tr>';
  const table='<table><thead><tr><th>Measurement</th><th>Period 1</th><th>Period 2</th></tr></thead><tbody>'+row('East water (L)','east1','east2')+row('East cloth (m)','cloth1','cloth2')+row('West water (L)','west1','west2')+'</tbody></table>';
  $('editions').innerHTML=editions.map(([time,name],i)=>'<button data-edition="'+i+'" aria-pressed="'+(edition===i)+'"><span>'+time+'</span>'+name+'</button>').join('');
  $('reading').textContent=dirty?'Edited · Check again to update the verdict.':method+' · '+interpretation(parsed);
  if(shift&&!dirty)$('reading').insertAdjacentHTML('beforeend','<p><b>Meaning changed:</b> '+esc(shift)+'</p>');
  $('mode').textContent=changed?'Modified scenario · Reset to restore':'Local calculations · No automatic uploads';
  const correction=edition===2?'West revised period 2 from 10,000 to 13,000 L. The original 20% decrease is now 5%.':'';
  const note=expert&&edition===2?'University review confirms East’s metres of cloth only. It adds no water measurement.':'';
  const status=parsed.valid?labels[result.status]:'Needs clarification';
  sentence=result.sentence||'';
  const overall=parsed.metric==='total' && parsed.scope==='company';
  const answer=overall&&parsed.valid&&edition===0&&result.status==='unknown'?'The company total is still unknown.':
    overall&&parsed.valid&&Number.isFinite(result.percentChange)?(result.percentChange===0?'Total water use was unchanged.':'Total water use '+(result.percentChange<0?'fell ':'rose ')+Math.abs(result.percentChange)+'%.'):status;
  const pilotFinding=overall&&!changed&&parsed.valid&&parsed.percent===40?
    '<p>The 40% drop was in <b>water per metre at East</b>, from 50 to 30 L/m. East’s total water use rose 20%.</p>':'';
  $('result').hidden=dirty;
  $('result').innerHTML='<div class="row"><span class="tag '+result.status+'">'+esc(status)+'</span><small>'+date+(changed?' · Modified':' · Riverloom')+'</small></div>'+
    (answer!==status?'<h3>'+esc(answer)+'</h3>':'')+pilotFinding+'<p>'+esc(result.reason)+'</p>'+
    (sentence?'<div class="quote"><div class="row"><span class="label">'+(changed?'Scenario only':'Suggested wording')+'</span><button class="link" id="copy">'+icon('copy')+' Copy</button></div><p>'+esc(sentence)+'</p></div>':'')+
    (result.missing&&result.status==='unknown'?'<h3>What would settle it?</h3><p>Obtain matching records for '+esc(result.missing)+'.</p>':'');
  if($('copy'))$('copy').onclick=()=>copy((changed?'Hypothetical scenario: ':'')+sentence);
  const item=(group,title,desc)=>'<button class="item" data-group="'+group+'">'+icon('file')+'<span>'+title+'<small>'+desc+'</small></span>'+icon('next')+'</button>';
  $('origins').innerHTML='<div class="flow"><span><b>'+sources.filter(s=>s.kind==='report').length+'</b>Reports</span>'+icon('arrow')+'<span><b>1</b>Original pilot</span>'+icon('arrow')+'<span><b>1</b>Mill studied</span></div>'+
    item('reports','Published reports','All trace to the East mill pilot')+
    item('records','Original records',edition===0?'East meter and production ledger':edition===1?'West meter log added':'West meter log corrected')+
    '<label><input id="expert" type="checkbox" '+(expert?'checked':'')+'>Include university review</label>'+(expert?'<p class="small">'+esc(note)+'</p>':'');
  if(edition!==2)$('expert').parentElement.hidden=true;
  $('expert').onchange=e=>{expert=e.target.checked;render();$('expert').focus()};
  $('records').innerHTML=(changed?'<span class="tag">Modified · Hypothetical</span>':'')+table+
    '<small>Two equal 30-day periods. '+(edition?'West cloth output remains unknown.':'West readings have not arrived.')+'</small>'+
    (correction?'<div class="quote"><b>Original correction</b><p class="small">'+esc(correction)+'</p></div>':'');
  $('math').hidden=dirty||!parsed.valid;
  $('math').innerHTML='<h2>'+icon('calc')+' Check the arithmetic</h2>'+(result.formula?'<code>'+esc(result.formula)+'</code>':'')+
    '<p>East water per metre</p><code>'+fmt(data.east1)+' ÷ '+fmt(data.cloth1)+' = '+fmt(data.east1/data.cloth1)+' L/m\n'+fmt(data.east2)+' ÷ '+fmt(data.cloth2)+' = '+fmt(data.east2/data.cloth2)+' L/m</code>'+
    (result.condition&&result.condition!==result.formula?'<p>Condition for this claim</p><code>'+esc(result.condition)+'</code>':'')+
    (edition===0&&overall&&data.east2>=data.east1?'<p>For combined use to fall, West must save more than '+fmt(data.east2-data.east1)+' L.</p>':'')+
    '<button class="link" data-group="records">Inspect source excerpts '+icon('arrow')+'</button>';
  if(location.protocol!=='file:')$('records').insertAdjacentHTML('beforeend','<button class="item" id="extract">'+icon('spark')+' Read a public record with AI</button>');
  $('sourceInfo').textContent=date+' · Reconstructed from the fictional case. Excerpts are illustrative. '+(changed?'Edits do not change these originals.':'');
  $('library').innerHTML=sources.map(s=>'<article class="card">'+formatSource(s)+'</article>').join('');
  const inputSummary=Object.keys(titles).map(k=>titles[k]+': '+fmt(data[k])).join('\n');
  report=['SourceRabbit | Riverloom · '+date,sourceStatus,claim,method+' · '+interpretation(parsed),status,result.reason,sentence,result.formula,result.missing,inputSummary,correction?'Original edition: '+correction:'',note,'Fictional source excerpts',...sources.map(s=>s.id+' · '+s.title+(s.stale?' [superseded]':'')+'\n'+s.quote+(s.parent?'\nReferences '+s.parent:''))].filter(Boolean).join('\n\n');
  if(dirty)report='Unchecked edits. Return to the claim checker and check the claim before exporting.';
  $('reportText').textContent=report;
  $('export').disabled=$('print').disabled=$('copyReport').disabled=dirty;
}
function setClaim(text,reading,source){
  shift=parsed.valid&&reading.valid?[
    parsed.scope!==reading.scope?'Scope: '+scopes[parsed.scope]+' → '+scopes[reading.scope]:'',
    parsed.metric!==reading.metric?'Measure: '+metrics[parsed.metric]+' → '+metrics[reading.metric]:''
  ].filter(Boolean).join(' · '):'';
  claim=text;parsed=reading;method=source;$('headline').value=text;render();
}
$('check').onsubmit=e=>{
  e.preventDefault();const text=$('headline').value.trim();
  if(!text)return;
  setClaim(text,RabbitEngine.parse(text),'Local rules');
  $('result').scrollIntoView({block:'nearest'});
};
$('headline').oninput=render;
$('reset').onclick=()=>{edits={};expert=false;parsed=RabbitEngine.parse(initial);setClaim(initial,parsed,'Local rules')};
$('editions').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const next=Number(b.dataset.edition);
  if(next!==edition){edition=next;edits={};render();$('editions').children[edition].focus()}
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const {group,source}=b.dataset;
  if(b.id==='extract')return readRecord();
  if(!group&&!source)return;
  const {sources}=RabbitEvidence.snapshot(edition,expert);
  const items=sources.filter(s=>source?s.id===source:group==='reports'?s.kind==='report':s.kind!=='report');
  dialog('Fictional source excerpts',items.map(formatSource).join('<hr>'));
});
$('edit').onclick=()=>{
  const base=RabbitEvidence.snapshot(edition).data;
  dialog('Try different readings','<p>Changes apply only to this edition and reset when you switch deadlines. Original sources stay intact.</p><form id="values">'+
    Object.keys(titles).filter(k=>base[k]!=null).map(k=>'<label>'+titles[k]+'<input type="number" step="1" min="'+(k.startsWith('cloth')?1:0)+'" max="999999999" name="'+k+'" value="'+(edits[k]??base[k])+'" required></label>').join('')+
    '<div class="row"><button id="restore" type="button">Restore records</button><button class="primary">Recalculate</button></div></form>');
  $('restore').onclick=()=>{edits={};$('modal').close();render()};
  $('values').onsubmit=e=>{
    e.preventDefault();edits={};
    for(const [key,value] of new FormData(e.target))if(+value!==base[key])edits[key]=+value;
    $('modal').close();render()
  };
};
async function unavailable(response){
  if(response.status===503){
    const data=await response.json().catch(()=>({}));
    if(data.detail==='FableAI model at capacity')return 'FableAI is at capacity. Try later or use the local controls.';
    if(data.detail==='FableAI temporarily unavailable')return 'FableAI is temporarily unavailable. Local checks still work.';
  }
  if(response.status===429)return 'Request limit reached. Try a local check.';
  if(response.status===400)return 'Use a single public excerpt without sensitive data.';
  return 'AI unavailable. Close to continue locally.';
}
function readRecord(){
  const {sources}=RabbitEvidence.snapshot(edition);
  const records=sources.filter(s=>s.kind==='record'&&!s.stale||s.kind==='correction');
  dialog('Read a public record',
    '<p>Select a fictional record or paste one public two-period excerpt. Use litres or metres over matching 30-day periods. Do not enter private data.</p>'+
    '<select aria-label="Example record" id="sample">'+records.map((s,i)=>'<option value="'+i+'">'+esc(s.title)+'</option>').join('')+'</select>'+
    '<textarea id="excerpt" aria-label="Public record" maxlength="400" rows="6"></textarea>'+
    '<p>Only the excerpt above will go to FableAI. Review its interpretation before applying it as a hypothetical edit.</p>'+
    '<button id="analyze" class="primary">Send excerpt to FableAI</button><div id="diagnosis" role="status"></div>');
  const field=$('excerpt'),sample=$('sample'),out=$('diagnosis'),button=$('analyze');
  field.value=records[0].quote;
  sample.onchange=()=>{field.value=records[sample.value].quote;out.textContent=''};
  field.oninput=()=>{out.textContent=''};
  button.onclick=async()=>{
    const text=field.value.trim();
    if(!text)return;
    field.disabled=sample.disabled=button.disabled=true;
    out.textContent='Reading the two figures…';
    try{
      const r=await fetch('/api/extract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,consent:true}),signal:AbortSignal.timeout(25000)});
      if(!r.ok){out.textContent=await unavailable(r);return}
      const p=await r.json();
      if(p.scope==='west'&&!edition){out.textContent='West is unavailable in this edition. Choose the West log edition first.';return}
      const key=p.unit==='m'?'cloth':p.scope;
      out.innerHTML='<h3>'+esc(scopes[p.scope])+' · '+esc(p.unit)+'</h3><p>Period 1: '+fmt(p.first)+'</p><blockquote>'+esc(p.first_span)+'</blockquote>'+
      '<p>Period 2: '+fmt(p.second)+'</p><blockquote>'+esc(p.second_span)+'</blockquote><button id="applyRecord">Confirm readings and recalculate</button>';
      $('applyRecord').onclick=()=>{
        const base=RabbitEvidence.snapshot(edition).data;
        for(const [suffix,val] of [['1',p.first],['2',p.second]]){
          if(base[key+suffix]===val)delete edits[key+suffix];else edits[key+suffix]=val;
        }
        $('modal').close();render();toast('Readings applied to this edition')
      };
    }catch{out.textContent='Could not validate this record. Check the units or use Edit values instead.'}
    finally{field.disabled=sample.disabled=button.disabled=false}
  };
}
$('ai').onclick=()=>{
  const text=$('headline').value.trim();
  if(!text)return toast('Enter a public headline first.');
  if(location.protocol==='file:')return dialog('Offline copy','<p>AI interpretation requires the hosted app. Check a claim locally or edit the readings here.</p>');
  dialog('Interpret public text with AI','<p>Only this headline will be sent through this server to FableAI. Do not send private information or credentials. Local checks need no upload.</p><blockquote>'+esc(text)+'</blockquote><button class="primary" id="send">Send this headline to FableAI</button><p role="status" id="notice"></p>');
  $('send').onclick=async e=>{
    e.target.disabled=true;const node=$('notice');node.textContent='Interpreting…';
    try{
      const response=await fetch('/api/interpret',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,consent:true}),signal:AbortSignal.timeout(25000)});
      if(!response.ok){node.textContent=await unavailable(response);return}
      const p=await response.json();
      if(!$('modal').open||node!==$('notice'))return;
      if(!p.valid){node.textContent='No single measurable comparison found. Please rephrase.';return}
      node.textContent=interpretation(p);
      const accept=document.createElement('button');accept.textContent='Apply this interpretation';
      accept.onclick=()=>{setClaim(text,p,'FableAI');$('modal').close()};node.after(accept);
    }catch{node.textContent='Could not reach AI. Local checks are still available.'}
  };
};
function route(){
  const page=['sources','report'].includes(location.hash.slice(1))?location.hash.slice(1):'desk';
  for(const name of ['desk','sources','report'])$(name).hidden=name!==page;
  for(const a of document.querySelectorAll('nav a'))a.classList.toggle('active',a.hash==='#'+page);
  window.scrollTo(0,0)
}
async function copy(value){
  try{await navigator.clipboard.writeText(value);toast('Copied')}
  catch{dialog('Copy text','<textarea readonly rows="8">'+esc(value)+'</textarea>');$('body').querySelector('textarea').select()}
}
$('copyReport').onclick=()=>copy(report);
$('print').onclick=()=>window.print();
$('export').onclick=()=>{
  const a=document.createElement('a');a.download='SourceRabbit-'+editions[edition][0].replace(':','')+'.txt';
  a.href=URL.createObjectURL(new Blob([report],{type:'text/plain'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('hashchange',route);
render();route();

