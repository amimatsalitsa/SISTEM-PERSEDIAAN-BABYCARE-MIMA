(function () {
  const state = {
    type: 'penjualan',
    products: [],
    suppliers: [],
    sales: [],
    purchases: []
  };
  const page = document.querySelector('#page-content');
  const api = window.BabyCareAccounting;
  const escape = api.escape;
  const money = api.formatMoney;
  const today = api.today;
  const dateLabel = api.dateLabel;
  const notify = api.notify;
  const request = api.request;

  async function loadAllRows(table, selectAndOrder) {
    const allRows = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await request(table, 'GET', `${selectAndOrder}&limit=1000&offset=${offset}`);
      if (!Array.isArray(rows)) throw new Error(`Respons tabel ${table} tidak valid.`);
      allRows.push(...rows);
      if (rows.length < 1000) return allRows;
    }
  }

  async function loadTransactions() {
    const [products, suppliers, sales, purchases] = await Promise.all([
      loadAllRows('products', 'select=id,sku,name,unit,price,cost_price,stock&order=name.asc'),
      loadAllRows('suppliers', 'select=id,name&order=name.asc'),
      loadAllRows('penjualan', 'select=id,no_penjualan,tanggal,metode_pembayaran,nama_pelanggan,keterangan,created_at,penjualan_detail(id,product_id,qty,harga_jual,harga_pokok,product:products(name,sku,unit))&order=tanggal.desc,created_at.desc'),
      loadAllRows('pembelian', 'select=id,no_pembelian,tanggal,supplier_id,metode_pembayaran,keterangan,created_at,supplier:suppliers(name),pembelian_detail(id,product_id,qty,harga_beli,product:products(name,sku,unit))&order=tanggal.desc,created_at.desc')
    ]);
    state.products = products;
    state.suppliers = suppliers;
    state.sales = sales;
    state.purchases = purchases;
  }

  function transactionNumber(type, date) {
    const [year, month, day] = date.split('-');
    const prefix = `${type === 'penjualan' ? 'PJL' : 'PBL'}-${year}${month}${day}-`;
    const rows = type === 'penjualan' ? state.sales : state.purchases;
    const sequence = rows.reduce((max, row) => {
      const value = Number((type === 'penjualan' ? row.no_penjualan : row.no_pembelian).slice(prefix.length));
      return (type === 'penjualan' ? row.no_penjualan : row.no_pembelian).startsWith(prefix) && Number.isInteger(value) ? Math.max(max, value) : max;
    }, 0) + 1;
    return `${prefix}${String(sequence).padStart(3, '0')}`;
  }

  function productOptions(selected = '') {
    return `<option value="">Pilih produk</option>${state.products.map((product) =>
      `<option value="${escape(product.id)}" ${String(product.id) === String(selected) ? 'selected' : ''}>${escape(product.sku)} · ${escape(product.name)} · Stok ${Number(product.stock)}</option>`
    ).join('')}`;
  }

  function supplierOptions() {
    return `<option value="">Pilih pemasok</option>${state.suppliers.map((supplier) =>
      `<option value="${escape(supplier.id)}">${escape(supplier.name)}</option>`
    ).join('')}`;
  }

  function itemRow() {
    const sale = state.type === 'penjualan';
    return `<div class="transaction-item-row">
      <label class="field transaction-product"><span>Produk</span><select name="product_id" required>${productOptions()}</select><small class="transaction-product-hint">Pilih produk untuk melihat harga dan HPP.</small></label>
      <label class="field"><span>Jumlah</span><input name="qty" type="number" min="1" step="1" value="1" required></label>
      ${sale
        ? '<div class="transaction-cost-display"><span>Harga jual / unit</span><strong data-sale-price>Rp 0</strong><small data-sale-cost>HPP rata-rata: Rp 0</small></div>'
        : '<label class="field"><span>Harga beli / unit (Rp)</span><input name="harga_beli" type="number" min="0.01" step="0.01" required></label>'}
      <button class="row-remove" type="button" data-remove-transaction-item aria-label="Hapus produk">×</button>
    </div>`;
  }

  function formMarkup() {
    const date = today();
    const sale = state.type === 'penjualan';
    const name = sale ? 'no_penjualan' : 'no_pembelian';
    return `<form class="panel transaction-form" id="transaction-form">
      <div class="panel-heading"><div><h2>Catat ${sale ? 'penjualan' : 'pembelian ke pemasok'}</h2>
        <p>${sale ? 'Jurnal penjualan dan HPP, serta pengurangan stok, dibuat otomatis.' : 'Jurnal persediaan dan pemasok, stok, serta HPP rata-rata diperbarui otomatis.'}</p></div></div>
      <div class="accounting-form-body">
        <div class="transaction-form-meta">
          <label class="field"><span>No. transaksi</span><input name="${name}" value="${transactionNumber(state.type, date)}" readonly></label>
          <label class="field"><span>Tanggal</span><input name="tanggal" type="date" value="${date}" required></label>
          ${sale
            ? '<label class="field"><span>Pelanggan (opsional)</span><input name="nama_pelanggan" type="text" placeholder="Nama pelanggan"></label>'
            : `<label class="field"><span>Pemasok</span><select name="supplier_id" required>${supplierOptions()}</select></label>`}
          <label class="field"><span>Pembayaran</span><select name="metode_pembayaran" required>
            <option value="tunai">Tunai</option><option value="kredit">Kredit</option></select></label>
          <label class="field transaction-description"><span>Keterangan (opsional)</span><input name="keterangan" type="text" placeholder="Keterangan transaksi"></label>
        </div>
        <div class="transaction-item-list" id="transaction-item-list">${itemRow()}</div>
        <div class="transaction-item-controls"><button class="button button-quiet" type="button" data-add-transaction-item>＋ Tambah produk</button>
          <strong id="transaction-total">Total: ${money(0)}</strong></div>
        <div class="accounting-submit"><button class="button button-quiet" type="button" data-print-draft>Cetak</button><button class="button button-primary" type="submit">Simpan ${sale ? 'penjualan' : 'pembelian'}</button></div>
      </div>
    </form>`;
  }

  function transactionRows() {
    const from = document.querySelector('#transaction-from')?.value || '';
    const to = document.querySelector('#transaction-to')?.value || '';
    const sale = state.type === 'penjualan';
    const transactions = (sale ? state.sales : state.purchases)
      .filter((row) => (!from || row.tanggal >= from) && (!to || row.tanggal <= to));
    if (!transactions.length) return '<tr><td class="table-empty" colspan="7">Belum ada transaksi pada periode ini.</td></tr>';
    return transactions.map((transaction) => {
      const details = sale ? transaction.penjualan_detail || [] : transaction.pembelian_detail || [];
      const total = details.reduce((sum, item) => sum + Number(item.qty) * Number(sale ? item.harga_jual : item.harga_beli), 0);
      const products = details.map((item) => `${escape(item.product?.name || 'Produk')} (${Number(item.qty)} ${escape(item.product?.unit || '')})`).join('<br>');
      const number = sale ? transaction.no_penjualan : transaction.no_pembelian;
      const party = sale ? transaction.nama_pelanggan || 'Pelanggan umum' : transaction.supplier?.name || 'Pemasok';
      const receipt = {
        reference: number,
        date: dateLabel(transaction.tanggal),
        type: sale ? 'Keluar' : 'Masuk',
        items: details.map((item) => ({
          name: item.product?.name || 'Produk',
          quantity: Number(item.qty),
          unit: item.product?.unit || ''
        }))
      };
      return `<tr><td><strong>${escape(number)}</strong></td><td>${dateLabel(transaction.tanggal)}</td>
        <td>${escape(party)}</td><td>${products || '-'}</td><td>${transaction.metode_pembayaran === 'tunai' ? 'Tunai' : 'Kredit'}</td>
        <td>${money(total)}</td><td><button class="button button-quiet receipt-trigger" type="button" data-print-payload="${escape(JSON.stringify(receipt))}">Cetak</button></td></tr>`;
    }).join('');
  }

  function renderHistory() {
    const sale = state.type === 'penjualan';
    return `<section class="panel data-panel transaction-history">
      <div class="panel-heading"><div><h2>Riwayat ${sale ? 'penjualan' : 'pembelian'}</h2><p>Setiap transaksi tersimpan bersama jurnal otomatis.</p></div></div>
      <div class="accounting-filters">
        <label class="field"><span>Dari tanggal</span><input type="date" id="transaction-from"></label>
        <label class="field"><span>Sampai tanggal</span><input type="date" id="transaction-to"></label>
      </div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>No. transaksi</th><th>Tanggal</th><th>${sale ? 'Pelanggan' : 'Pemasok'}</th><th>Produk</th><th>Pembayaran</th><th>Total</th><th>Aksi</th></tr></thead>
      <tbody id="transaction-history-rows">${transactionRows()}</tbody></table></div>
    </section>`;
  }

  function initialCostPanel() {
    const products = state.products.filter((product) => Number(product.stock) > 0 && Number(product.cost_price) <= 0);
    if (!products.length) return '';
    return `<section class="panel initial-cost-panel"><div class="panel-heading"><div><h2>Tetapkan HPP stok yang sudah ada</h2>
      <p>Produk lama belum memiliki harga pokok. Isi HPP per unit saat ini tanpa mengubah jumlah stok, sebelum mencatat penjualannya.</p></div></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Produk</th><th>Stok</th><th>HPP awal / unit</th><th></th></tr></thead><tbody>
      ${products.map((product) => `<tr><td><strong>${escape(product.name)}</strong><br><small>${escape(product.sku)}</small></td>
        <td>${Number(product.stock)} ${escape(product.unit || '')}</td>
        <td><input class="initial-cost-input" type="number" min="0.01" step="0.01" data-initial-cost="${escape(product.id)}" aria-label="HPP awal ${escape(product.name)}"></td>
        <td><button class="button button-quiet" type="button" data-set-initial-cost="${escape(product.id)}">Simpan HPP</button></td></tr>`).join('')}
      </tbody></table></div></section>`;
  }

  function render() {
    const sale = state.type === 'penjualan';
    const tabs = `<div class="feature-tabs" role="tablist" aria-label="Transaksi penjualan dan pembelian">
      <button class="feature-tab${sale ? ' active' : ''}" type="button" role="tab" aria-selected="${sale}" data-transaction-type="penjualan">Penjualan</button>
      <button class="feature-tab${!sale ? ' active' : ''}" type="button" role="tab" aria-selected="${!sale}" data-transaction-type="pembelian">Pembelian</button>
    </div>`;
    page.innerHTML = `<div class="page-heading"><div><span class="eyebrow">TRANSAKSI USAHA</span><h1>Penjualan & Pembelian</h1>
      <p>Catat transaksi dan buat jurnal serta pergerakan stok secara otomatis.</p></div></div>
      ${initialCostPanel()}${tabs}${formMarkup()}${renderHistory()}`;
    page.querySelectorAll('#transaction-from, #transaction-to').forEach((input) => input.addEventListener('change', () => {
      document.querySelector('#transaction-history-rows').innerHTML = transactionRows();
    }));
    page.querySelectorAll('.transaction-item-row').forEach(updateItemHint);
    updateTransactionNumber();
    updateTotal();
  }

  function updateTransactionNumber() {
    const form = document.querySelector('#transaction-form');
    if (!form) return;
    const field = state.type === 'penjualan' ? 'no_penjualan' : 'no_pembelian';
    form.elements[field].value = transactionNumber(state.type, form.elements.tanggal.value);
  }

  function updateItemHint(row) {
    const productId = row.querySelector('[name="product_id"]').value;
    const product = state.products.find((item) => String(item.id) === productId);
    if (state.type === 'penjualan') {
      row.querySelector('[data-sale-price]').textContent = money(product?.price);
      row.querySelector('[data-sale-cost]').textContent = `HPP rata-rata: ${money(product?.cost_price)}`;
      row.querySelector('.transaction-product-hint').textContent = product
        ? `Stok ${Number(product.stock)} ${product.unit || ''}.`
        : 'Pilih produk untuk melihat harga dan HPP.';
    } else {
      row.querySelector('.transaction-product-hint').textContent = product
        ? `Stok ${Number(product.stock)} ${product.unit || ''}. Biaya ini akan memperbarui HPP rata-rata.`
        : 'Pilih produk yang dibeli dari pemasok.';
    }
    updateTotal();
  }

  function updateTotal() {
    const rows = [...document.querySelectorAll('.transaction-item-row')];
    const total = rows.reduce((sum, row) => {
      const product = state.products.find((item) => String(item.id) === row.querySelector('[name="product_id"]').value);
      const unitPrice = state.type === 'penjualan'
        ? Number(product?.price || 0)
        : Number(row.querySelector('[name="harga_beli"]')?.value || 0);
      return sum + unitPrice * Number(row.querySelector('[name="qty"]').value || 0);
    }, 0);
    const output = document.querySelector('#transaction-total');
    if (output) output.textContent = `Total: ${money(total)}`;
  }

  async function renderTransactions() {
    document.querySelector('#page-crumb').textContent = 'Penjualan & Pembelian';
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.view === 'transactions');
    });
    page.innerHTML = '<div class="empty-state">Memuat transaksi...</div>';
    try {
      await loadTransactions();
      if (currentView === 'transactions') render();
    } catch (error) {
      page.innerHTML = `<div class="setup-card"><h2>Data transaksi belum dapat dimuat</h2><p>${escape(error.message)}</p>
        <p>Pastikan <code>return_accounting_migration.sql</code> dan <code>sales_purchase_migration.sql</code> sudah dijalankan di Supabase.</p></div>`;
      notify(error.message, true);
    }
  }

  function handleClick(event) {
    const tab = event.target.closest('[data-transaction-type]');
    if (tab) {
      state.type = tab.dataset.transactionType;
      render();
      return;
    }
    if (event.target.closest('[data-add-transaction-item]')) {
      document.querySelector('#transaction-item-list').insertAdjacentHTML('beforeend', itemRow());
      updateItemHint(document.querySelector('#transaction-item-list').lastElementChild);
      return;
    }
    if (event.target.closest('[data-print-draft]')) {
      printDraft();
      return;
    }
    if (event.target.closest('[data-remove-transaction-item]')) {
      if (document.querySelectorAll('.transaction-item-row').length <= 1) {
        notify('Transaksi harus memiliki minimal satu produk.', true);
        return;
      }
      event.target.closest('.transaction-item-row').remove();
      updateTotal();
      return;
    }
    const initialCostButton = event.target.closest('[data-set-initial-cost]');
    if (initialCostButton) {
      saveInitialCost(initialCostButton);
    }
  }

  function printDraft() {
    const form = document.querySelector('#transaction-form');
    const items = [...form.querySelectorAll('.transaction-item-row')].map((row) => {
      const product = state.products.find((item) => String(item.id) === row.querySelector('[name="product_id"]').value);
      return {
        name: product?.name || '',
        quantity: Number(row.querySelector('[name="qty"]').value),
        unit: product?.unit || ''
      };
    });
    if (items.some((item) => !item.name || !Number.isInteger(item.quantity) || item.quantity <= 0)) {
      notify('Pilih produk dan jumlah yang valid sebelum mencetak.', true);
      return;
    }
    window.BabyCareReceipt.open({
      reference: form.elements[state.type === 'penjualan' ? 'no_penjualan' : 'no_pembelian'].value,
      date: dateLabel(form.elements.tanggal.value),
      type: state.type === 'penjualan' ? 'Keluar' : 'Masuk',
      items
    });
  }

  async function saveInitialCost(button) {
    const productId = button.dataset.setInitialCost;
    const input = page.querySelector(`[data-initial-cost="${productId}"]`);
    const cost = Number(input?.value);
    if (!Number.isFinite(cost) || cost <= 0) {
      notify('Masukkan HPP awal per unit yang lebih dari nol.', true);
      return;
    }
    button.disabled = true;
    try {
      await request('rpc/set_product_initial_cost', 'POST', '', {
        p_product_id: Number(productId),
        p_harga_pokok: cost
      });
      notify('HPP awal tersimpan. Jumlah stok tidak berubah.');
      await window.refreshData();
    } catch (error) {
      notify(error.message, true);
      button.disabled = false;
    }
  }

  function handleInput(event) {
    if (event.target.matches('.transaction-item-row input')) updateTotal();
  }

  function handleChange(event) {
    const row = event.target.closest('.transaction-item-row');
    if (row && event.target.name === 'product_id') updateItemHint(row);
    if (event.target.name === 'tanggal') updateTransactionNumber();
  }

  async function handleSubmit(event) {
    if (event.target.id !== 'transaction-form') return;
    event.preventDefault();
    const form = event.target;
    const sale = state.type === 'penjualan';
    const submit = form.querySelector('[type="submit"]');
    const rows = [...form.querySelectorAll('.transaction-item-row')];
    const ids = rows.map((row) => row.querySelector('[name="product_id"]').value);
    if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
      notify('Pilih produk untuk setiap baris dan jangan memasukkan produk yang sama dua kali.', true);
      return;
    }
    const details = rows.map((row) => {
      const item = {
        product_id: Number(row.querySelector('[name="product_id"]').value),
        qty: Number(row.querySelector('[name="qty"]').value)
      };
      if (!sale) item.harga_beli = Number(row.querySelector('[name="harga_beli"]').value);
      return item;
    });
    if (details.some((item) => !Number.isInteger(item.qty) || item.qty <= 0 || (!sale && (!Number.isFinite(item.harga_beli) || item.harga_beli <= 0)))) {
      notify('Jumlah harus bilangan bulat positif dan harga beli harus lebih dari nol.', true);
      return;
    }
    if (sale && details.some((item) => {
      const product = state.products.find((row) => Number(row.id) === item.product_id);
      return !product || Number(product.stock) < item.qty || Number(product.cost_price) <= 0 || Number(product.price) <= 0;
    })) {
      notify('Pastikan stok cukup serta harga jual dan HPP produk sudah tersedia. Catat pembelian untuk memperbarui HPP rata-rata.', true);
      return;
    }
    if (!sale && !form.elements.supplier_id.value) {
      notify('Pilih pemasok pembelian.', true);
      return;
    }

    submit.disabled = true;
    try {
      const result = await request(`rpc/create_${sale ? 'sale' : 'purchase'}_transaction`, 'POST', '', sale
        ? {
          p_tanggal: form.elements.tanggal.value,
          p_metode_pembayaran: form.elements.metode_pembayaran.value,
          p_nama_pelanggan: form.elements.nama_pelanggan.value.trim() || null,
          p_keterangan: form.elements.keterangan.value.trim() || null,
          p_details: details
        }
        : {
          p_tanggal: form.elements.tanggal.value,
          p_supplier_id: Number(form.elements.supplier_id.value),
          p_metode_pembayaran: form.elements.metode_pembayaran.value,
          p_keterangan: form.elements.keterangan.value.trim() || null,
          p_details: details
        });
      notify(`${result?.no_transaksi || 'Transaksi'} berhasil disimpan; stok dan jurnal diperbarui.`);
      await window.refreshData();
    } catch (error) {
      notify(error.message, true);
    } finally {
      submit.disabled = false;
    }
  }

  const featureRenderers = window.BabyCareFeatureRenderers || (window.BabyCareFeatureRenderers = {});
  featureRenderers.transactions = renderTransactions;
  page.addEventListener('click', handleClick);
  page.addEventListener('input', handleInput);
  page.addEventListener('change', handleChange);
  page.addEventListener('submit', handleSubmit);
})();
