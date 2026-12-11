const $ = selector => document.querySelector(selector);
const currency = value => new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 }).format(Number(value || 0));
const incomeCategories = ['Gaji','Bonus','Freelance','Hadiah','Investasi','Lainnya'];
const expenseCategories = ['Makan & Minum','Transportasi','Tagihan','Hiburan','Belanja','Kesehatan','Pendidikan','Lainnya'];
let categoryChart, cashflowChart, editingId = null, currentUser = null;
let searchTimer;

async function api(url, options = {}) {
  const response = await fetch(url, { credentials:'same-origin', ...options, headers:{ ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) } });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (response.status === 401) { location.href = '/login.html'; throw new Error('Sesi berakhir.'); }
  if (!response.ok) throw new Error(data.message || 'Permintaan gagal.');
  return data;
}
function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); }
function monthValue() { return $('#selected-month').value || new Date().toISOString().slice(0,7); }
function dateToday() { return new Date().toISOString().slice(0,10); }
function escapeHTML(value='') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function init() {
  try {
    const { user } = await api('/api/auth/me'); currentUser = user;
    $('#user-name').textContent = user.name; $('#avatar').textContent = user.name.trim().charAt(0).toUpperCase();
    $('#selected-month').value = monthValue();
    populateCategories(); setupEvents(); applyTheme();
    if (window.lucide) lucide.createIcons();
    await refreshAll();
  } catch (error) { if (error.message !== 'Sesi berakhir.') location.href = '/login.html'; }
}
function populateCategories() {
  $('#category').innerHTML = [...incomeCategories, ...expenseCategories].map(x => `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`).join('');
  $('#filter-category').innerHTML = '<option value="">Semua kategori</option>' + [...new Set([...incomeCategories,...expenseCategories])].map(x => `<option>${escapeHTML(x)}</option>`).join('');
  updateCategoryOptions();
}
function updateCategoryOptions() {
  const type = document.querySelector('input[name="type"]:checked').value;
  const list = type === 'income' ? incomeCategories : expenseCategories;
  const previous = $('#category').value;
  $('#category').innerHTML = list.map(x => `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`).join('');
  if (list.includes(previous)) $('#category').value = previous;
}
function setupEvents() {
  $('#selected-month').addEventListener('change', refreshAll);
  $('#filter-type').addEventListener('change', loadTransactions);
  $('#filter-category').addEventListener('change', loadTransactions);
  $('#search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadTransactions, 250); });
  $('#add-transaction').addEventListener('click', () => openModal());
  $('#close-modal').addEventListener('click', closeModal); $('#cancel-modal').addEventListener('click', closeModal);
  $('#transaction-modal').addEventListener('click', e => { if (e.target.id === 'transaction-modal') closeModal(); });
  document.querySelectorAll('input[name="type"]').forEach(el => el.addEventListener('change', updateCategoryOptions));
  $('#transaction-form').addEventListener('submit', saveTransaction);
  $('#export-csv').addEventListener('click', exportCSV);
  $('#logout').addEventListener('click', async () => { await api('/api/auth/logout', {method:'POST'}); location.href='/login.html'; });
  $('#theme-toggle').addEventListener('click', toggleTheme);
  $('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
}
async function refreshAll() { await Promise.all([loadSummary(), loadTransactions(), loadAnalytics()]); }
async function loadSummary() {
  const data = await api(`/api/summary?month=${monthValue()}`);
  $('#balance').textContent = currency(data.balance); $('#income').textContent = currency(data.income); $('#expense').textContent = currency(data.expense);
}
async function loadTransactions() {
  const params = new URLSearchParams({ month:monthValue() });
  if ($('#filter-type').value) params.set('type', $('#filter-type').value);
  if ($('#filter-category').value) params.set('category', $('#filter-category').value);
  if ($('#search').value.trim()) params.set('search', $('#search').value.trim());
  const { transactions } = await api('/api/transactions?' + params);
  const tbody = $('#transaction-list');
  $('#transaction-count').textContent = `${transactions.length} transaksi`;
  if (!transactions.length) { tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Belum ada transaksi untuk filter ini.</td></tr>'; return; }
  tbody.innerHTML = transactions.map(t => `<tr>
    <td><div class="transaction-name"><span class="transaction-symbol ${t.type}">${t.type==='income'?'↗':'↘'}</span><div><b>${escapeHTML(t.description || t.category)}</b><small>${t.type==='income'?'Pemasukan':'Pengeluaran'}</small></div></div></td>
    <td><span class="category-pill">${escapeHTML(t.category)}</span></td><td>${new Date(t.transaction_date+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'})}</td>
    <td class="amount ${t.type}">${t.type==='income'?'+':'−'}${currency(t.amount)}</td>
    <td><div class="row-actions"><button class="text-action" data-edit="${t.id}" aria-label="Edit">Edit</button><button class="text-action danger" data-delete="${t.id}" aria-label="Hapus">Hapus</button></div></td>
  </tr>`).join('');
  tbody.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => editTransaction(transactions.find(t => t.id === Number(btn.dataset.edit)))));
  tbody.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', () => deleteTransaction(btn.dataset.delete)));
}
async function loadAnalytics() {
  const data = await api(`/api/analytics?month=${monthValue()}`);
  const dark = document.documentElement.dataset.theme === 'dark';
  const textColor = dark ? '#a8b3c5' : '#718096', gridColor = dark ? '#293447' : '#edf0f4';
  if (categoryChart) categoryChart.destroy();
  const labels = data.categories.map(x => x.category);
  $('#chart-empty').classList.toggle('hidden', labels.length > 0);
  categoryChart = new Chart($('#category-chart'), {
    type:'doughnut',
    data:{ labels, datasets:[{ data:data.categories.map(x=>x.total), backgroundColor:['#10b981','#60a5fa','#f59e0b','#f472b6','#8b5cf6','#fb7185','#14b8a6','#94a3b8'], borderWidth:0, hoverOffset:7 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:'70%', plugins:{ legend:{ position:'bottom', labels:{ color:textColor, usePointStyle:true, padding:18, font:{family:'Plus Jakarta Sans'} } }, tooltip:{ callbacks:{label:ctx=>`${ctx.label}: ${currency(ctx.raw)}`} } } }
  });
  if (cashflowChart) cashflowChart.destroy();
  cashflowChart = new Chart($('#cashflow-chart'), {
    type:'bar',
    data:{ labels:data.monthly.map(x=>new Date(x.month+'-01T00:00:00').toLocaleDateString('id-ID',{month:'short',year:'2-digit'})),
      datasets:[{label:'Pemasukan',data:data.monthly.map(x=>x.income),backgroundColor:'#10b981',borderRadius:6},{label:'Pengeluaran',data:data.monthly.map(x=>x.expense),backgroundColor:'#fb7185',borderRadius:6}] },
    options:{ responsive:true, maintainAspectRatio:false, scales:{x:{grid:{display:false},ticks:{color:textColor}},y:{beginAtZero:true,grid:{color:gridColor},ticks:{color:textColor,callback:v=>new Intl.NumberFormat('id-ID',{notation:'compact'}).format(v)}}},plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>`${ctx.dataset.label}: ${currency(ctx.raw)}`}}} }
  });
}
function openModal(transaction = null) {
  editingId = transaction ? transaction.id : null;
  $('#transaction-form').reset(); $('#transaction-id').value = transaction?.id || '';
  document.querySelector(`input[name="type"][value="${transaction?.type || 'income'}"]`).checked = true;
  updateCategoryOptions();
  $('#modal-title').textContent = transaction ? 'Edit transaksi' : 'Tambah transaksi';
  $('#amount').value = transaction?.amount || ''; $('#category').value = transaction?.category || (transaction?.type === 'expense' ? expenseCategories[0] : incomeCategories[0]);
  $('#transaction-date').value = transaction?.transaction_date || dateToday(); $('#description').value = transaction?.description || '';
  $('#form-error').classList.add('hidden'); $('#transaction-modal').classList.remove('hidden'); document.body.classList.add('modal-open');
}
function closeModal() { $('#transaction-modal').classList.add('hidden'); document.body.classList.remove('modal-open'); }
function editTransaction(transaction) { if (transaction) openModal(transaction); }
async function saveTransaction(e) {
  e.preventDefault();
  const body = { type:document.querySelector('input[name="type"]:checked').value, amount:Number($('#amount').value), category:$('#category').value, transaction_date:$('#transaction-date').value, description:$('#description').value };
  try {
    await api(editingId ? `/api/transactions/${editingId}` : '/api/transactions', { method:editingId?'PUT':'POST', body:JSON.stringify(body) });
    closeModal(); toast(editingId ? 'Transaksi diperbarui.' : 'Transaksi ditambahkan.'); await refreshAll();
  } catch (error) { $('#form-error').textContent = error.message; $('#form-error').classList.remove('hidden'); }
}
async function deleteTransaction(id) {
  if (!confirm('Hapus transaksi ini? Tindakan ini tidak dapat dibatalkan.')) return;
  try { await api(`/api/transactions/${id}`, {method:'DELETE'}); toast('Transaksi dihapus.'); await refreshAll(); } catch (e) { toast(e.message); }
}
async function exportCSV() {
  try {
    const response = await fetch(`/api/export?month=${monthValue()}`);
    if (response.status === 401) { location.href='/login.html'; return; }
    if (!response.ok) throw new Error('Gagal mengekspor laporan.');
    const blob = await response.blob(), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = `laporan-${monthValue()}.csv`; a.click(); URL.revokeObjectURL(url); toast('Laporan CSV berhasil dibuat.');
  } catch (e) { toast(e.message); }
}
function applyTheme() {
  const theme = localStorage.getItem('finora-theme') || 'light';
  document.documentElement.dataset.theme = theme;
  $('#theme-toggle').innerHTML = `<i data-lucide="${theme==='dark'?'sun':'moon'}"></i>`;
  if (window.lucide) lucide.createIcons();
}
function toggleTheme() { localStorage.setItem('finora-theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); applyTheme(); loadAnalytics(); }
init();
