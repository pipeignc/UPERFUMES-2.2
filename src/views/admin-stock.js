(async function(){
const rows=document.getElementById('rows'),summary=document.getElementById('summary');
const form = document.getElementById('restock');
const select = form.elements.id;
const submit = form.querySelector('button');
const restockStatus = document.getElementById('restockStatus');
const labels={agotado:'Agotado',bajo:'Stock bajo',disponible:'Disponible'};
async function refresh(){
 try{
  const response=await fetch('/api/admin-stock',{cache:'no-store'});
  if(!response.ok)throw new Error('No se pudo actualizar el inventario');
  const data=await response.json();
  if (select.options.length === 1) {
    const sorted = data.products.slice().sort((a,b) => a.house.localeCompare(b.house) || a.name.localeCompare(b.name));
    for (const item of sorted) select.add(new Option(item.house + ' · ' + item.name, item.id));
    submit.disabled = false;
  }
  rows.replaceChildren(...data.products.map(item=>{
   const tr=document.createElement('tr');
   for(const value of [item.house+' · '+item.name,item.stockMl+' ml']){
    const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   const status=document.createElement('td'),badge=document.createElement('span');
   badge.className='badge '+item.status;badge.textContent=labels[item.status];status.append(badge);tr.append(status);return tr;
  }));
  document.querySelector('[data-stock-threshold]').textContent='Umbral de stock bajo: '+data.thresholdMl+' ml.';
  const low=data.products.filter(p=>p.status==='bajo').length,empty=data.products.filter(p=>p.status==='agotado').length;
  summary.textContent=empty+' perfumes agotados · '+low+' con stock bajo (umbral '+data.thresholdMl+' ml).';
 }catch(error){summary.textContent=error.message}
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  restockStatus.textContent = 'Guardando…';
  const name = select.selectedOptions[0].textContent;
  try {
    const response = await fetch('/api/admin-stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: select.value, ml: form.elements.ml.valueAsNumber })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'No se pudo guardar la reposición.');
    restockStatus.textContent = name + ' · Saldo actualizado a ' + result.stockMl + ' ml.';
    form.reset();
    await refresh();
  } catch {
    restockStatus.textContent = 'No se pudo confirmar la reposición. Consulta el saldo antes de volver a intentar.';
    await refresh();
  } finally {
    submit.disabled = false;
  }
});
refresh();setInterval(refresh,15000);
})();
