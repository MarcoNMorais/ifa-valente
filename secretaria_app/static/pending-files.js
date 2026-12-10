'use strict';
function pendingFilesView(){
 $('#content').innerHTML=`<div class="welcome"><div><h2>Anexos pendentes</h2><p>Arquivos aguardando identificação do paciente. Abra o documento ou clique em Mover para escolher o destino.</p></div></div><section class="panel"><form id="pending-search" class="filters"><div class="field"><label for="pending-term">Nome da pasta ou arquivo</label><input id="pending-term" placeholder="Digite para filtrar, ou deixe vazio para ver todos"></div><button class="btn primary">Pesquisar</button></form></section><section class="panel" id="pending-results">${empty('Consultar anexos','Clique em Pesquisar para carregar os arquivos.','folder')}</section>`;
 let query='',currentPage=0;
 async function load(pageNumber=0){
  const serial=routeSerial;currentPage=pageNumber;
  const result=await api('/secretaria/api/pending-files?'+new URLSearchParams({q:query,page:pageNumber}));
  if(serial!==routeSerial||page!=='Anexos')return;
  if(!result.rows.length&&pageNumber>0)return load(pageNumber-1);
  $('#pending-results').innerHTML=`<div class="panel-head"><h2>${result.total} anexo(s) pendente(s)</h2></div>${result.rows.length?`<div class="table-wrap"><table><thead><tr><th>Pasta original</th><th>Arquivo</th><th>Ações</th></tr></thead><tbody>${result.rows.map(r=>`<tr><td>${esc(r.folder)}</td><td>${esc(r.name)}</td><td><div class="actions"><a class="btn small" href="/secretaria/pending-file/${r.id}" target="_blank" rel="noopener">Abrir</a>${writable()?`<button class="btn small" data-move-pending="${r.id}">Mover</button>`:''}</div></td></tr>`).join('')}</tbody></table></div><nav class="history-pagination"><span>${pageNumber*10+1}–${pageNumber*10+result.rows.length} de ${result.total}</span><div><button class="btn small" id="pending-prev" ${pageNumber===0?'disabled':''}>Anterior</button><button class="btn small" id="pending-next" ${(pageNumber+1)*10>=result.total?'disabled':''}>Próxima</button></div></nav>`:empty('Nenhum anexo pendente','Os arquivos movidos ficam no histórico do paciente.','check')}`;
  $('#pending-prev')?.addEventListener('click',()=>load(currentPage-1).catch(showError));
  $('#pending-next')?.addEventListener('click',()=>load(currentPage+1).catch(showError));
  $$('[data-move-pending]').forEach(b=>b.onclick=()=>movePendingDialog(result.rows.find(r=>r.id===Number(b.dataset.movePending)),()=>load(currentPage)));
 }
 $('#pending-search').onsubmit=e=>{e.preventDefault();query=$('#pending-term').value.trim();load(0).catch(showError)};
}
function movePendingDialog(file,onMoved){
 let selected=null,selectionVersion=0;
 dialog('Mover anexo',`<p>${esc(file.folder)} · ${esc(file.name)}</p><form id="pending-move-form"><label for="pending-person">Paciente</label>${searchField('pending-person','Digite pelo menos 3 letras ou números')}<div class="field" style="margin-top:18px"><label for="pending-destination">Destino</label><select id="pending-destination"><option value="">Ao final do histórico do paciente</option></select></div><p class="helper">Receitas ficam na seção Receita, ao final do histórico.</p><div class="error" id="pending-error"></div><div class="dialog-actions"><button class="btn primary" type="submit" id="pending-move-submit" disabled>Mover anexo</button></div></form>`,d=>{
  const moveForm=$('#pending-move-form');
  function reset(){selected=null;selectionVersion++;$('#pending-move-submit').disabled=true;$('#pending-destination').innerHTML='<option value="">Ao final do histórico do paciente</option>'}
  async function choose(p){reset();selected=p;$('#pending-person').value=p.name;$('#pending-move-submit').disabled=false;const version=selectionVersion;
   try{const visits=await api('/secretaria/api/pending-visits?patient='+p.id);if(version!==selectionVersion||!d.open||!moveForm.isConnected)return;$('#pending-destination').innerHTML='<option value="">Ao final do histórico do paciente</option>'+visits.map(v=>`<option value="${v.id}">Atendimento de ${dateBR(v.date)}</option>`).join('')}catch(e){showError(e,'#pending-error')}
  }
  autocomplete('pending-person','patients',choose,t=>addPatient(t,p=>{movePendingDialog(file,onMoved);$('#pending-person').value=p.name;$('#pending-person').dispatchEvent(new Event('input',{bubbles:true}));toast('Paciente cadastrado. Selecione-o nas sugestões.')}),reset);
  $('#pending-move-form').onsubmit=async e=>{e.preventDefault();if(!selected)return;const destination=selected;const button=$('#pending-move-submit');button.disabled=true;
   try{await api('/secretaria/api/pending-move',{id:file.id,patient_id:destination.id,visit_id:Number($('#pending-destination').value)||null});d.close();toast('Anexo movido para '+destination.name+'.');await onMoved()}catch(err){showError(err,'#pending-error');button.disabled=false}
  };
 });
}
