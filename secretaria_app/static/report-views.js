'use strict';
let historyPeriod={from:'',to:''},lastReportQuery='';
function historyUrl(pid){return '/secretaria/api/history-summary?'+new URLSearchParams({patient:pid,...historyPeriod})}
function reports(){historyPeriod={from:'',to:''};lastReportQuery='';reportPatient=null;reportProduct=null;reportSupplier=null;reportData=null;$('#content').innerHTML=`<div class="welcome"><div><h2>Consulte com tranquilidade</h2><p>Escolha o que deseja acompanhar. Os dados aparecem depois de pesquisar.</p></div></div><div class="tabs">${[['Individual','users'],['Por item','box'],['Gastos mensais','chart'],['Diário','calendar']].map(([t,i])=>`<button class="tab ${tab===t?'active':''}" data-tab="${t}">${icon(i)} ${t}</button>`).join('')}</div><div id="report-body"></div>`;$$('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;reports()});reportFilters()}
function reportFilters(){
 const individual=tab==='Individual',daily=tab==='Diário';
 const dayDefault=new Date().toLocaleDateString('sv-SE');
 $('#report-body').innerHTML=`<section class="panel no-print"><form id="report-form" class="filters ${individual?'individual-filters':''}">${individual?`<div class="field person-filter"><label for="report-person">Nome ou CPF do paciente</label>${searchField('report-person','Digite pelo menos 3 letras ou números')}</div><div class="field date-filter"><label for="period-from">De <span class="muted">· opcional</span></label><input id="period-from" type="date"></div><div class="field date-filter"><label for="period-to">Até <span class="muted">· opcional</span></label><input id="period-to" type="date"></div>`:`<div class="field month-field"><label for="${daily?'report-day':'report-month'}">${daily?'Dia do relatório':'Mês de referência'}</label><input id="${daily?'report-day':'report-month'}" type="${daily?'date':'month'}" value="${daily?dayDefault:monthNow()}" required></div>${tab==='Por item'?`<div class="field"><label for="report-product">Medicamento ou material</label>${searchField('report-product','Digite para buscar · vazio para todos')}</div>`:''}<div class="field"><label for="report-supplier">Fornecedor <span class="muted">· opcional</span></label>${searchField('report-supplier','Todos os fornecedores')}</div>`}<button class="btn primary" type="submit">${icon('search')} Pesquisar</button></form>${individual?'<small class="period-help">Deixe as datas em branco para consultar todo o histórico.</small>':''}</section><div id="report-result">${empty('O que você deseja consultar?',individual?'Selecione um paciente e, se desejar, um período. Depois, clique em Pesquisar.':`Escolha ${daily?'o dia':'o mês'} e, se desejar, um fornecedor. Depois, clique em Pesquisar.`)}</div>`;
 if(individual)autocomplete('report-person','patients',p=>reportPatient=p,writable()?t=>addPatient(t,p=>{reportPatient=p;$('#report-person').value=p.name}):undefined,()=>reportPatient=null);
 else{if(tab==='Por item')autocomplete('report-product','products',p=>reportProduct=p,writable()?t=>addCatalog('products',t,p=>{reportProduct=p;$('#report-product').value=p.name}):undefined,()=>reportProduct=null);autocomplete('report-supplier','suppliers',s=>reportSupplier=s,writable()?t=>addCatalog('suppliers',t,s=>{reportSupplier=s;$('#report-supplier').value=s.name}):undefined,()=>reportSupplier=null)}
 $('#report-form').onsubmit=async e=>{
   e.preventDefault();const b=$('button[type=submit]',e.target);b.disabled=true;const serial=routeSerial,startedTab=tab;
   try{
     if(individual){
       if(!reportPatient)throw new Error('Selecione um paciente nas sugestões.');
       const period={from:$('#period-from').value,to:$('#period-to').value};
       if(period.from&&period.to&&period.from>period.to)throw new Error('A data inicial deve ser anterior ou igual à final.');
       const h=await api('/secretaria/api/history-summary?'+new URLSearchParams({patient:reportPatient.id,...period}));
       if(serial===routeSerial&&tab===startedTab){historyPeriod=period;renderHistory(h)}
     }else{
       if($('#report-product')?.value.trim()&&!reportProduct)throw new Error('Selecione o item nas sugestões ou deixe o campo vazio.');
       if($('#report-supplier').value.trim()&&!reportSupplier)throw new Error('Selecione o fornecedor nas sugestões ou deixe o campo vazio.');
       const q=new URLSearchParams(daily?{day:$('#report-day').value}:{month:$('#report-month').value});
       if(reportProduct)q.set('product',reportProduct.id);if(reportSupplier)q.set('supplier',reportSupplier.id);
       const d=await api((daily?'/secretaria/api/daily?':'/secretaria/api/report?')+q);
       if(serial===routeSerial&&tab===startedTab){lastReportQuery=q.toString();reportData=d;daily?renderDaily(d):renderReport(d)}
     }
   }catch(err){showError(err)}finally{b.disabled=false}
 };
}
function isReceiptFile(f){return String(f.name||'').toLocaleLowerCase('pt-BR').includes('receita')}
function historyVisit(v,h){const pending=!v.items.length;return `<article class="history-entry"><div class="panel-head"><h3>${icon('calendar')} ${dateBR(v.date)}</h3><div class="actions"><strong>${money(v.cents)}</strong>${writable()?`<button class="btn small" data-correct="${v.id}">Editar</button><button class="btn small danger" data-remove-visit="${v.id}">Excluir</button>`:''}<a class="btn small" href="/secretaria/print?patient=${h.patient.id}&visit=${v.id}" target="_blank" rel="noopener">${icon('print')} Imprimir nota</a>${writable()?`<button class="btn small" data-attach="${v.id}">${icon('folder')} Anexar</button>`:''}</div></div>${pending?'<p class="helper">Formulário histórico anexado. Itens e valores aguardam conferência no documento.</p>':`<div class="table-wrap"><table><thead><tr><th>Item</th><th>Quantidade</th><th>Fornecedor</th><th class="right">Valor total</th></tr></thead><tbody>${v.items.map(it=>`<tr><td>${esc(it.product)}${it.description?`<span class="muted">${esc(it.description)}</span>`:''}</td><td>${num(it.quantity)} ${esc(it.unit)}</td><td>${esc(it.supplier||'—')}</td><td class="right">${money(it.cents)}</td></tr>`).join('')}</tbody></table></div>`}${v.notes?`<p>${esc(v.notes)}</p>`:''}<div class="file-list">${h.files.filter(f=>f.visit_id===v.id&&!isReceiptFile(f)).map(fileLink).join('')}</div></article>`}
function renderMonthVisits(section,visits,h,page){const start=page*10,end=Math.min(start+10,visits.length);section.innerHTML=visits.slice(start,end).map(v=>historyVisit(v,h)).join('');if(visits.length>10)section.insertAdjacentHTML('beforeend',`<nav class="history-pagination" aria-label="Páginas de atendimentos"><span>Atendimentos ${start+1}–${end} de ${visits.length}</span><div><button class="btn small" data-history-page="${Math.max(0,page-1)}" ${page===0?'disabled':''}>Anterior</button><button class="btn small" data-history-page="${page+1}" ${end>=visits.length?'disabled':''}>Próxima</button></div></nav>`);bindHistoryAttachments(section,h);$$('[data-history-page]',section).forEach(b=>b.onclick=()=>renderMonthVisits(section,visits,h,Number(b.dataset.historyPage)))}
function bindHistoryAttachments(root,h){
 for(const v of h.visits){
 const edit=$('[data-correct="'+v.id+'"]',root),del=$('[data-remove-visit="'+v.id+'"]',root);
 if(edit)edit.onclick=()=>correctVisit(v,h);
 if(del)del.onclick=async()=>{
 if(!await confirmDialog('Excluir atendimento?', '<p>'+esc(h.patient.name)+' · '+dateBR(v.date)+' · '+money(v.cents)+'</p><p>Todos os itens deste atendimento serão excluídos. Os anexos ficarão no histórico do paciente.</p>'))return;
 try{await api('/secretaria/api/delete-visit',{id:v.id,patient_id:h.patient.id,revision:v.revision});toast('Atendimento excluído.');await refreshVisitHistory(h)}catch(e){showError(e)}
 };
 }
$$('[data-attach]',root).forEach(b=>b.onclick=()=>{dialog('Anexar ficha assinada',uploadBox(h.patient.id,Number(b.dataset.attach)),()=>wireUpload(h.patient.id,Number(b.dataset.attach)));$('#dialog').onclose=async()=>{if(page==='Relatorios'&&tab==='Individual'&&reportPatient?.id===h.patient.id){try{renderHistory(await api(historyUrl(h.patient.id)))}catch(e){showError(e)}}}})}
function renderHistory(h){
 const p=h.patient;reportPatient=p;historyPeriod=h.period||historyPeriod;const period={...historyPeriod};
 const periodText=period.from||period.to?`${period.from?dateBR(period.from):'Início do histórico'} a ${period.to?dateBR(period.to):'data mais recente'}`:'Todo o histórico';
 const pq=new URLSearchParams({patient:p.id,...period});
 $('#report-result').innerHTML=`<section class="panel"><div class="history-header"><div><h2>${esc(p.name)}</h2><p>${esc(periodText)}<br>${num(h.visits)} atendimento(s) · Total: <strong>${money(h.cents)}</strong></p></div><div class="actions">${writable()?`<button class="btn" id="edit-person">${icon('edit')} Dados pessoais</button>`:''}<a class="btn" href="/secretaria/report-print?${pq}" target="_blank" rel="noopener">Imprimir resumo</a>${h.visits?`<a class="btn" href="/secretaria/print?${pq}" target="_blank" rel="noopener">Imprimir notas do período</a>`:''}</div></div>${h.months.length?`<div class="monthly-history">${h.months.map(m=>`<section class="month-summary"><div class="month-summary-head"><div><h3>${icon('calendar')} ${esc(monthLabel(m.month))}</h3><small>${m.visits} atendimento(s)</small></div><div class="month-summary-actions"><strong>${money(m.cents)}</strong><button class="btn small" data-month="${m.month}" aria-expanded="false">Ver detalhado</button></div></div><div class="month-items">${m.items.map(it=>`<span><b>${esc(it.name)}</b> <small>${num(it.quantity)} ${esc(it.unit)}</small>${it.attachments?`<small class="attachment-count">Anexo (${it.attachments})</small>`:''}</span>`).join('')}${!m.items.length&&m.attachments?`<span>Anexo (${m.attachments})</span>`:''}</div><div id="history-${m.month}" class="month-detail" hidden></div></section>`).join('')}</div>`:empty('Nenhum atendimento neste período','Altere o período para consultar outros registros.')}${h.orphans?`<details class="history-files" data-documents="other"><summary>Anexos sem atendimento correspondente (${h.orphans})</summary><div class="file-list"></div></details>`:''}${h.recipes?`<details class="history-files" data-documents="recipe"><summary>Receita (${h.recipes})</summary><div class="file-list"></div></details>`:''}</section>`;
 $('#edit-person')?.addEventListener('click',()=>editPerson(p));
 async function loadMonth(section,month,pageNumber){
  const serial=String(Number(section.dataset.serial||0)+1);section.dataset.serial=serial;
  const parts=month.split('-').map(Number);let from=month+'-01',to=month+'-'+new Date(parts[0],parts[1],0).getDate();
  if(period.from&&period.from>from)from=period.from;if(period.to&&period.to<to)to=period.to;
  section.innerHTML='<p>Carregando atendimentos…</p>';
  try{const d=await api('/secretaria/api/history?'+new URLSearchParams({patient:p.id,from,to,page:pageNumber}));if(!section.isConnected||section.dataset.serial!==serial)return;
   section.innerHTML=d.visits.map(v=>historyVisit(v,d)).join('')+(d.total>10?`<nav class="history-pagination"><span>${pageNumber*10+1}–${pageNumber*10+d.visits.length} de ${d.total} atendimentos</span><div><button class="btn small" data-history-page="${pageNumber-1}" ${pageNumber===0?'disabled':''}>Anterior</button><button class="btn small" data-history-page="${pageNumber+1}" ${(pageNumber+1)*10>=d.total?'disabled':''}>Próxima</button></div></nav>`:'');
   bindHistoryAttachments(section,d);$$('[data-history-page]',section).forEach(b=>b.onclick=()=>loadMonth(section,month,Number(b.dataset.historyPage)));section.dataset.loaded='1';
  }catch(e){if(section.isConnected){section.innerHTML='<p class="error">Não foi possível carregar. Feche e abra os detalhes para tentar novamente.</p>';showError(e)}}
 }
 $$('[data-month]').forEach(b=>b.onclick=()=>{const section=$('#history-'+b.dataset.month);const opening=section.hidden;section.hidden=!opening;b.setAttribute('aria-expanded',String(opening));b.textContent=opening?'Ocultar detalhes':'Ver detalhado';if(opening&&!section.dataset.loaded)loadMonth(section,b.dataset.month,0)});
 $$('[data-documents]').forEach(el=>el.ontoggle=async()=>{if(!el.open||el.dataset.loaded||el.dataset.loading)return;el.dataset.loading='1';const target=$('.file-list',el);target.textContent='Carregando anexos…';try{const files=await api('/secretaria/api/patient-documents?'+new URLSearchParams({patient:p.id,kind:el.dataset.documents}));if(!el.isConnected)return;target.innerHTML=files.map(fileLink).join('');el.dataset.loaded='1'}catch(e){target.textContent='Não foi possível carregar. Feche e abra para tentar novamente.';showError(e)}finally{delete el.dataset.loading}});
}

function dailyRows(rows){return `<div class="table-wrap"><table><thead><tr><th>Paciente</th><th>Item</th><th>Quantidade</th><th>Fornecedor</th><th class="right">Valor total</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.patient)}</td><td>${esc(r.product)}</td><td>${num(r.quantity)} ${esc(r.unit)}</td><td>${esc(r.supplier||'—')}</td><td class="right">${money(r.cents)}</td></tr>`).join('')}</tbody></table></div>`}
function renderDaily(d){const s=d.summary;$('#report-result').innerHTML=`<div class="history-header"><div><h2>Relatório diário</h2><p>${dateBR(d.day)}${reportSupplier?' · '+esc(reportSupplier.name):''}</p></div><div class="actions"><button class="btn" id="export-report">${icon('download')} Exportar CSV</button><a class="btn" href="/secretaria/report-print?${lastReportQuery}" target="_blank" rel="noopener">${icon('print')} Imprimir relatório</a></div></div>${stats([['Valor no dia',money(s.cents),s.variation===null?'Sem base no dia anterior':`${s.variation>0?'+':''}${num(s.variation)}% em relação ao dia anterior`,'money'],['Pessoas diferentes',num(s.people),'Atendidas no dia selecionado','users'],['Atendimentos',num(s.visits),'No dia selecionado','file']])}${s.missing_values?`<div class="helper">${num(s.missing_values)} item(ns) nesta fonte Word estão sem valor ou com valor ilegível e aparecem como R$ 0,00. O total não inclui valores que não constam claramente no documento.</div>`:''}${s.pending?`<div class="helper">${num(s.pending)} formulário(s) histórico(s) aguardam conferência de itens e valores. O total considera somente itens cadastrados.</div>`:''}<section class="panel"><div class="panel-head"><h2>Gastos por fornecedor</h2><small>${d.rows.length} lançamento(s)</small></div>${d.rows.length?supplierTable(d.rows):empty('Nenhum registro neste dia','Escolha outra data ou altere o fornecedor.','calendar')}</section>${d.rows.length?`<section class="panel"><div class="panel-head"><h2>Lançamentos do dia</h2></div>${dailyRows(d.rows)}</section>`:''}`;$('#export-report').onclick=()=>exportReport(d)}

async function refreshVisitHistory(h){
 const serial=routeSerial, url=historyUrl(h.patient.id);
 const data=await api(url);
 if(serial===routeSerial&&tab==='Individual'&&reportPatient?.id===h.patient.id)renderHistory(data)
}
function correctVisit(v,h){
 dialog('Editar atendimento', '<p>'+esc(h.patient.name)+'</p><form id="correct-form"><label>Data<input id="correct-date" required type="date" value="'+esc(v.date)+'"></label><div id="correct-items"></div><button type="button" class="btn small" id="more-item">+ Adicionar item</button><label style="display:block;margin-top:16px">Observações<textarea id="correct-notes" maxlength="2000">'+esc(v.notes)+'</textarea></label><div class="error" id="correct-error" role="alert"></div><div class="dialog-actions"><button class="btn primary">Salvar alterações</button></div></form>',d=>{
 let n=0;
 function add(it={}){
 const id='correction-'+(++n),row=document.createElement('section');
 row.style.cssText='border-top:1px solid #dae4f0;padding:16px 0;margin-top:12px';
 row.innerHTML='<div class="grid"><div><label>Item</label>'+searchField(id+'p','Nome do item')+'</div><div><label>Fornecedor</label>'+searchField(id+'s','Opcional')+'</div><label>Quantidade<input class="qty" type="number" required min="0.001" step="0.001" value="'+esc(it.quantity??1)+'"></label><label>Valor total (R$)<input class="amount" required inputmode="numeric" value="'+esc(money(it.cents??0))+'"></label></div><label>Descrição<input class="desc" maxlength="500" value="'+esc(it.description)+'"></label><button type="button" class="btn small danger" style="margin-top:8px">Remover item</button>';
 $('#correct-items').append(row);
 const product=$('#'+id+'p'),supplier=$('#'+id+'s'),amount=$('.amount',row);
 product.value=it.product||'';supplier.value=it.supplier||'';
 let pid=it.product_id,sid=it.supplier_id;
 autocomplete(product.id,'products',p=>pid=p.id,undefined,()=>pid=null);
 autocomplete(supplier.id,'suppliers',p=>sid=p.id,undefined,()=>sid=null);
 const cents=()=>Number(amount.value.replace(/\D/g,''));
 amount.oninput=()=>amount.value=money(cents());
 $('.danger',row).onclick=()=>row.remove();
 row.read=()=>{
 if(!pid||supplier.value.trim()&&!sid)throw Error('Selecione o item e o fornecedor nas sugestões ou deixe o fornecedor vazio.');
 return {product_id:pid,supplier_id:sid,quantity:Number($('.qty',row).value),cents:cents(),description:$('.desc',row).value}
 };
 }
 v.items.forEach(add);$('#more-item').onclick=()=>add();
 $('#correct-form').onsubmit=async e=>{
 e.preventDefault();const b=$('.primary',e.target);b.disabled=true;
 try{const items=$$('#correct-items>section').map(row=>row.read());
 if(!items.length)throw Error('Adicione um item ou use Excluir no histórico para remover o atendimento.');
 await api('/secretaria/api/edit-visit',{id:v.id,patient_id:h.patient.id,revision:v.revision,date:dateBR($('#correct-date').value),notes:$('#correct-notes').value,items});
 d.close();toast('Atendimento atualizado.');await refreshVisitHistory(h)
 }catch(err){showError(err,d.open?'#correct-error':undefined)}finally{b.disabled=false}
 };
 })
}
