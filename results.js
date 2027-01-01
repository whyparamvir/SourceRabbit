'use strict';
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const bar = (name, note, value, ci, ours) => `<div class="bar2 ${ours ? 'ours' : ''}"><div><b>${esc(name)}</b><small>${esc(note)}</small></div><div class="track"><div class="fill" data-w="${value}"></div>${ci ? `<div class="ci" data-l="${ci[0]}" data-w="${ci[1] - ci[0]}"></div>` : ''}</div><strong>${value.toFixed(1)}%</strong></div>`;
fetch('/api/results').then(r => r.json()).then(d => {
  document.getElementById('out').innerHTML = d.sections.map(s => `<section class="part sect"><h2>${esc(s.title)}</h2><p>${esc(s.text)}</p><div class="bars">${s.bars.map(b => bar(b.name, b.note, b.value, b.ci, b.ours)).join('')}</div>${s.table ? `<div class="scroll"><table><thead><tr>${s.table.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}<ul class="asklist">${s.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>`).join('');
  for (const n of document.querySelectorAll('[data-w]')) { n.style.width = n.dataset.w + '%'; if (n.dataset.l) n.style.left = n.dataset.l + '%'; }
});
