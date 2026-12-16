document.getElementById('print').addEventListener('click',()=>window.print());

document.querySelectorAll('.price-choice input').forEach(c=>c.checked=false);

function fitNotes(){
 for(const sheet of document.querySelectorAll('.sheet')){
  sheet.style.zoom='';
  const height=sheet.scrollHeight;
  if(height>187*96/25.4)sheet.style.zoom=String(Math.max(.72,Math.floor(187*96/25.4/height*100)/100));
 }
}
window.addEventListener('beforeprint',fitNotes);
window.addEventListener('afterprint',()=>document.querySelectorAll('.sheet').forEach(s=>s.style.zoom=''));
