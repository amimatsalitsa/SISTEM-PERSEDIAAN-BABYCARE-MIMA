(function () {
  const state = {
    type: 'penjualan',
    returns: [],
    products: [],
  };
  const page = document.querySelector('#page-content');
  const api = window.BabyCareAccounting;
  const escape = api.escape;
  const notify = api.notify;
  const money = api.formatMoney;
  const today = api.today;
  const dateLabel = api.dateLabel;
  const request = api.request;

  function setFeatureNavigation() {
    document.querySelector('#page-crumb').textContent = 'Retur';
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.view === 'returns');
    });
  }

  async function loadAllRows(table, selectAndOrder) {
    const allRows = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await request(table, 'GET', `${selectAndOrder}&limit=1000&offset=${offset}`);
      if (!Array.isArray(rows)) throw new Error(`Respons tabel ${table} tidak valid.`);
      allRows.push(...rows);
      if (rows.length < 1000) return allRows;
    }
  }

  async function loadReturns() {
    [state.returns, state.products] = await Promise.all([
      loadAllRows('retur', 'select=id,no_retur,jenis,tanggal,product_id,qty,alasan,keterangan,harga_pokok_satuan,created_at,product:products(name,sku,unit,price)&order=tanggal.desc,created_at.desc'),
      loadAllRows('products', 'select=id,sku,name,unit,price,stock&order=name.asc')
    ]);
  }

  function returnNumber(type, date) {
    const [year, month, day] = date.split('-');
    const datePart = `${year}${month}${day}`;
    const code = type === 'penjualan' ? 'RTJ' : 'RTP';
    const prefix = `${code}-${datePart}-`;
    const max = state.returns.reduce((current, item) => {
      if (!item.no_retur.startsWith(prefix)) return current;
      const number = Number(item.no_retur.slice(prefix.length));
      return Number.isInteger(number) ? Math.max(current, number) : current;
    }, 0);
    return `${prefix}${String(max + 1).padStart(3, '0')}`;
  }

  function productOptions() {
    return `<option value="">Pilih produk</option>${state.products.map((product) =>
      `<option value="${escape(product.id)}">${escape(product.sku)} · ${escape(product.name)} · Stok ${Number(product.stock)}</option>`
    ).join('')}`;
  }

  function formMarkup() {
    const defaultDate = today();
    return `<form class="panel return-form" id="return-form">
      <div class="panel-heading"><div><h2>Catat retur ${state.type === 'penjualan' ? 'penjualan' : 'pembelian'}</h2>
        <p>${state.type === 'penjualan' ? 'Stok produk bertambah dan jurnal retur penjualan dibuat otomatis.' : 'Stok produk berkurang dan jurnal retur pembelian dibuat otomatis.'}</p></div></div>
      <div class="accounting-form-body">
        <div class="return-form-grid">
          <label class="field"><span>No. retur</span><input name="no_retur" value="${returnNumber(state.type, defaultDate)}" readonly required></label>
          <label class="field"><span>Tanggal</span><input name="tanggal" type="date" value="${defaultDate}" required></label>
          <label class="field"><span>Produk</span><select name="product_id" required>${productOptions()}</select></label>
          <label class="field"><span>Jumlah</span><input name="qty" type="number" min="1" step="1" value="1" required></label>
          <label class="field"><span>Harga pokok per unit (Rp)</span><input name="harga_pokok_satuan" type="number" min="0.01" step="0.01" required></label>
          <label class="field"><span>Alasan</span><input name="alasan" type="text" placeholder="Contoh: barang rusak" required></label>
          <label class="field return-note"><span>Keterangan</span><textarea name="keterangan" rows="2" placeholder="Keterangan tambahan (opsional)"></textarea></label>
        </div>
        <p class="return-price-hint" id="return-price-hint">Pilih produk untuk melihat harga jual dan stok terkini.</p>
        <div class="accounting-submit"><button class="button button-primary" type="submit">Simpan retur</button></div>
      </div>
    </form>`;
  }

  function filteredReturns() {
    const from = document.querySelector('#return-from')?.value || '';
    const to = document.querySelector('#return-to')?.value || '';
    return state.returns.filter((item) => item.jenis === state.type && (!from || item.tanggal >= from) && (!to || item.tanggal <= to));
  }

  function renderHistory() {
    const rows = filteredReturns().map((item) => `<tr>
      <td><strong>${escape(item.no_retur)}</strong></td>
      <td>${dateLabel(item.tanggal)}</td>
      <td><strong>${escape(item.product?.name || 'Produk tidak tersedia')}</strong><br><small>${escape(item.product?.sku || '')}</small></td>
      <td>${Number(item.qty)} ${escape(item.product?.unit || '')}</td>
      <td>${escape(item.alasan)}</td>
      <td>${escape(item.keterangan || '-')}</td>
      <td>${money(Number(item.harga_pokok_satuan || 0) * Number(item.qty))}</td>
    </tr>`).join('');
    return `<section class="panel data-panel return-history">
      <div class="panel-heading"><div><h2>Riwayat retur</h2><p>Riwayat ${state.type === 'penjualan' ? 'retur penjualan' : 'retur pembelian'}.</p></div></div>
      <div class="accounting-filters return-date-filters">
        <label class="field"><span>Dari tanggal</span><input type="date" id="return-from"></label>
        <label class="field"><span>Sampai tanggal</span><input type="date" id="return-to"></label>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>No. retur</th><th>Tanggal</th><th>Produk</th><th>Jumlah</th><th>Alasan</th><th>Keterangan</th><th>Nilai pokok</th></tr></thead>
      <tbody id="return-history-rows">${rows || '<tr><td class="table-empty" colspan="7">Belum ada riwayat retur pada periode ini.</td></tr>'}</tbody></table></div>
    </section>`;
  }

  function render() {
    const tabs = `<div class="feature-tabs" role="tablist" aria-label="Jenis retur">
      <button class="feature-tab${state.type === 'penjualan' ? ' active' : ''}" type="button" role="tab" aria-selected="${state.type === 'penjualan'}" data-return-type="penjualan">Retur Penjualan <span>Stok +</span></button>
      <button class="feature-tab${state.type === 'pembelian' ? ' active' : ''}" type="button" role="tab" aria-selected="${state.type === 'pembelian'}" data-return-type="pembelian">Retur Pembelian <span>Stok −</span></button>
    </div>`;
    page.innerHTML = `<div class="page-heading"><div><span class="eyebrow">TRANSAKSI STOK</span><h1>Retur</h1><p>Catat barang yang dikembalikan dan pantau riwayatnya.</p></div></div>
      ${tabs}${formMarkup()}${renderHistory()}`;
    page.querySelectorAll('#return-from, #return-to').forEach((input) => input.addEventListener('change', () => {
      document.querySelector('#return-history-rows').innerHTML = renderHistoryRows();
    }));
    updateProductHint();
  }

  function renderHistoryRows() {
    const markup = renderHistory();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = markup;
    return wrapper.querySelector('#return-history-rows').innerHTML;
  }

  function updateReturnNumber() {
    const form = document.querySelector('#return-form');
    if (form) form.elements.no_retur.value = returnNumber(state.type, form.elements.tanggal.value);
  }

  function updateProductHint() {
    const form = document.querySelector('#return-form');
    const hint = document.querySelector('#return-price-hint');
    const product = state.products.find((item) => String(item.id) === form?.elements.product_id.value);
    if (!product) {
      hint.textContent = 'Pilih produk untuk melihat harga jual dan stok terkini.';
      return;
    }
    const journalValue = state.type === 'penjualan'
      ? 'Nilai retur penjualan memakai harga jual produk.'
      : 'Jurnal retur pembelian memakai harga pokok yang dimasukkan.';
    hint.textContent = `Harga jual produk: ${money(product.price)} · Stok tersedia: ${Number(product.stock)} ${product.unit || ''}. ${journalValue}`;
  }

  async function renderReturns() {
    setFeatureNavigation();
    page.innerHTML = '<div class="empty-state">Memuat daftar retur...</div>';
    try {
      await loadReturns();
      if (currentView === 'returns') render();
    } catch (error) {
      page.innerHTML = `<div class="setup-card"><h2>Data retur belum dapat dimuat</h2><p>${escape(error.message)}</p><p>Pastikan migrasi <code>database/return_accounting_migration.sql</code> sudah dijalankan di Supabase.</p></div>`;
      notify(error.message, true);
    }
  }

  function handleClick(event) {
    const tab = event.target.closest('[data-return-type]');
    if (!tab) return;
    state.type = tab.dataset.returnType;
    render();
  }

  function handleChange(event) {
    const form = document.querySelector('#return-form');
    if (!form) return;
    if (event.target.name === 'tanggal') updateReturnNumber();
    if (event.target.name === 'product_id') updateProductHint();
  }

  async function handleSubmit(event) {
    if (event.target.id !== 'return-form') return;
    event.preventDefault();
    const form = event.target;
    const submit = form.querySelector('[type="submit"]');
    const qty = Number(form.elements.qty.value);
    const costPerUnit = Number(form.elements.harga_pokok_satuan.value);
    const product = state.products.find((item) => String(item.id) === form.elements.product_id.value);
    if (!product || !Number.isInteger(qty) || qty <= 0 || !Number.isFinite(costPerUnit) || costPerUnit <= 0) {
      notify('Lengkapi produk, jumlah bulat, dan harga pokok per unit yang valid.', true);
      return;
    }
    if (state.type === 'penjualan' && Number(product.price) <= 0) {
      notify('Harga jual produk harus lebih dari nol agar jurnal retur penjualan dapat dibuat.', true);
      return;
    }
    if (state.type === 'pembelian' && qty > Number(product.stock)) {
      notify(`Stok tidak cukup. Stok tersedia: ${Number(product.stock)} ${product.unit || ''}.`, true);
      return;
    }
    submit.disabled = true;
    try {
      const result = await request('rpc/create_return_transaction', 'POST', '', {
        p_no_retur: form.elements.no_retur.value,
        p_jenis: state.type,
        p_tanggal: form.elements.tanggal.value,
        p_product_id: Number(product.id),
        p_qty: qty,
        p_alasan: form.elements.alasan.value.trim(),
        p_keterangan: form.elements.keterangan.value.trim() || null,
        p_harga_pokok_satuan: costPerUnit
      });
      notify(`${result?.no_retur || form.elements.no_retur.value} berhasil disimpan; stok dan jurnal diperbarui.`);
      await window.refreshData();
    } catch (error) {
      notify(error.message, true);
      await loadReturns().then(render).catch((loadError) => notify(loadError.message, true));
    } finally {
      submit.disabled = false;
    }
  }

  const featureRenderers = window.BabyCareFeatureRenderers || (window.BabyCareFeatureRenderers = {});
  featureRenderers.returns = renderReturns;
  page.addEventListener('click', handleClick);
  page.addEventListener('change', handleChange);
  page.addEventListener('submit', handleSubmit);
})();
