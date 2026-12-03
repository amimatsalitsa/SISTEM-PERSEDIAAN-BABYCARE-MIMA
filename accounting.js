(function () {
  const state = {
    tab: 'coa',
    coa: [],
    journals: [],
  };
  const page = document.querySelector('#page-content');
  const formatMoney = (value) => new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 2
  }).format(Number(value || 0));
  const escape = (value) => window.escapeHtml(String(value ?? ''));
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const dateLabel = (value) => value
    ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T00:00:00`))
    : '-';
  const request = (...args) => window.request(...args);
  const notify = (...args) => window.showToast(...args);

  async function loadAllRows(table, selectAndOrder) {
    const allRows = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await request(table, 'GET', `${selectAndOrder}&limit=1000&offset=${offset}`);
      if (!Array.isArray(rows)) throw new Error(`Respons tabel ${table} tidak valid.`);
      allRows.push(...rows);
      if (rows.length < 1000) return allRows;
    }
  }

  async function loadAccountingData() {
    [state.coa, state.journals] = await Promise.all([
      loadAllRows('coa', 'select=id,kode,nama,kategori,saldo_normal,keterangan,aktif&order=kode.asc'),
      loadAllRows('jurnal', 'select=id,no_jurnal,tanggal,sumber,sumber_id,keterangan,created_at,jurnal_detail(id,coa_id,debit,kredit,keterangan,coa:coa(kode,nama,saldo_normal))&order=tanggal.desc,no_jurnal.desc')
    ]);
  }

  function setFeatureNavigation(title) {
    document.querySelector('#page-crumb').textContent = title;
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.view === 'accounting');
    });
  }

  function accountingTabs() {
    const tabs = [
      ['coa', 'COA'],
      ['jurnal', 'Jurnal Umum'],
      ['ledger', 'Buku Besar'],
      ['trial-balance', 'Neraca Saldo']
    ];
    return `<div class="feature-tabs" role="tablist" aria-label="Menu Akuntansi">${tabs.map(([id, label]) =>
      `<button class="feature-tab${state.tab === id ? ' active' : ''}" type="button" role="tab" aria-selected="${state.tab === id}" data-accounting-tab="${id}">${label}</button>`
    ).join('')}</div>`;
  }

  function renderCoa() {
    const rows = state.coa.map((account) => `<tr>
      <td><strong>${escape(account.kode)}</strong></td>
      <td>${escape(account.nama)}</td>
      <td>${escape(account.kategori)}</td>
      <td>${account.saldo_normal === 'debit' ? 'Debit' : 'Kredit'}</td>
      <td>${escape(account.keterangan || '-')}</td>
      <td><span class="badge ${account.aktif ? 'stock-safe' : 'low-stock'}">${account.aktif ? 'Aktif' : 'Nonaktif'}</span></td>
    </tr>`).join('');
    return `<section class="panel data-panel"><div class="panel-heading"><div><h2>Daftar akun</h2><p>Bagan akun untuk pencatatan transaksi BabyCare.</p></div></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Kode</th><th>Nama akun</th><th>Kategori</th><th>Saldo normal</th><th>Keterangan</th><th>Status</th></tr></thead>
      <tbody>${rows || '<tr><td class="table-empty" colspan="6">COA belum tersedia. Jalankan migrasi SQL terlebih dahulu.</td></tr>'}</tbody></table></div></section>`;
  }

  function journalNumber() {
    const now = new Date();
    const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    const suffix = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
    return `JRU-${day}-${time}-${suffix}`;
  }

  function detailRows(journal) {
    const details = Array.isArray(journal.jurnal_detail) ? journal.jurnal_detail : [];
    if (!details.length) return '<tr><td class="table-empty" colspan="4">Belum ada detail jurnal.</td></tr>';
    return details.map((detail) => `<tr>
      <td>${escape(detail.coa?.kode || '')} · ${escape(detail.coa?.nama || `Akun ${detail.coa_id}`)}</td>
      <td>${detail.debit > 0 ? formatMoney(detail.debit) : '-'}</td>
      <td>${detail.kredit > 0 ? formatMoney(detail.kredit) : '-'}</td>
      <td>${escape(detail.keterangan || '-')}</td>
    </tr>`).join('');
  }

  function journalList() {
    const rows = state.journals.map((journal) => `<article class="journal-card">
      <div class="journal-card-heading"><div><strong>${escape(journal.no_jurnal)}</strong><small>${dateLabel(journal.tanggal)} · ${escape(journal.sumber.replaceAll('_', ' '))}</small></div>
      <span>${escape(journal.keterangan || '')}</span></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th><th>Keterangan baris</th></tr></thead><tbody>${detailRows(journal)}</tbody></table></div>
    </article>`).join('');
    return rows || '<div class="empty-state">Belum ada jurnal.</div>';
  }

  function coaOptions() {
    return `<option value="">Pilih akun</option>${state.coa.filter((account) => account.aktif).map((account) =>
      `<option value="${escape(account.id)}">${escape(account.kode)} · ${escape(account.nama)}</option>`
    ).join('')}`;
  }

  function manualJournalForm() {
    const first = () => `<div class="journal-entry-row">
      <label class="field"><span>Akun</span><select name="coa_id" required>${coaOptions()}</select></label>
      <label class="field"><span>Debit (Rp)</span><input name="debit" type="number" min="0" step="0.01" value="0" required></label>
      <label class="field"><span>Kredit (Rp)</span><input name="kredit" type="number" min="0" step="0.01" value="0" required></label>
      <label class="field"><span>Keterangan baris</span><input name="keterangan" type="text"></label>
      <button class="row-remove" type="button" data-remove-journal-row aria-label="Hapus baris">×</button>
    </div>`;
    return `<form class="panel accounting-form" id="manual-journal-form">
      <div class="panel-heading"><div><h2>Jurnal manual</h2><p>Pastikan jumlah debit dan kredit seimbang.</p></div></div>
      <div class="accounting-form-body">
        <div class="accounting-form-meta">
          <label class="field"><span>No. jurnal</span><input name="no_jurnal" value="${journalNumber()}" required></label>
          <label class="field"><span>Tanggal</span><input name="tanggal" type="date" value="${today()}" required></label>
          <label class="field accounting-description"><span>Keterangan</span><input name="keterangan" type="text" placeholder="Keterangan transaksi"></label>
        </div>
        <div class="journal-entry-list" id="journal-entry-list">${first()}${first()}</div>
        <div class="journal-entry-controls"><button class="button button-quiet" type="button" data-add-journal-row>＋ Tambah baris</button>
          <strong id="journal-balance">Debit Rp 0 · Kredit Rp 0</strong></div>
        <div class="accounting-submit"><button class="button button-primary" type="submit">Simpan jurnal</button></div>
      </div>
    </form>`;
  }

  function renderJournals() {
    return `${manualJournalForm()}<section class="accounting-journal-list"><div class="panel-heading"><div><h2>Riwayat jurnal</h2><p>Jurnal manual dan jurnal otomatis dari retur.</p></div></div>${journalList()}</section>`;
  }

  function dateFilters(idPrefix) {
    return `<div class="accounting-filters">
      <label class="field"><span>Dari tanggal</span><input type="date" id="${idPrefix}-from"></label>
      <label class="field"><span>Sampai tanggal</span><input type="date" id="${idPrefix}-to"></label>
    </div>`;
  }

  function journalDetailsInRange(from, to) {
    return state.journals
      .filter((journal) => (!from || journal.tanggal >= from) && (!to || journal.tanggal <= to))
      .flatMap((journal) => (journal.jurnal_detail || []).map((detail) => ({ ...detail, journal })));
  }

  function allJournalDetails() {
    return state.journals.flatMap((journal) => (journal.jurnal_detail || []).map((detail) => ({ ...detail, journal })));
  }

  function renderLedger() {
    const options = `<option value="">Pilih akun COA</option>${state.coa.map((account) =>
      `<option value="${escape(account.id)}">${escape(account.kode)} · ${escape(account.nama)}</option>`
    ).join('')}`;
    return `<section class="panel accounting-report"><div class="panel-heading"><div><h2>Buku besar</h2><p>Rincian mutasi dan saldo berjalan per akun.</p></div></div>
      <div class="report-filters"><label class="field"><span>Akun</span><select id="ledger-account">${options}</select></label>${dateFilters('ledger')}</div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Tanggal</th><th>No. jurnal</th><th>Keterangan</th><th>Debit</th><th>Kredit</th><th>Saldo</th></tr></thead>
      <tbody id="ledger-rows"><tr><td class="table-empty" colspan="6">Pilih akun untuk menampilkan buku besar.</td></tr></tbody></table></div></section>`;
  }

  function renderTrialBalance() {
    return `<section class="panel accounting-report"><div class="panel-heading"><div><h2>Neraca saldo</h2><p>Ringkasan saldo debit dan kredit berdasarkan jurnal.</p></div></div>
      <div class="report-filters"><label class="field"><span>Saldo sampai tanggal</span><input type="date" id="trial-to"></label></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Kode</th><th>Nama akun</th><th>Debit</th><th>Kredit</th></tr></thead>
      <tbody id="trial-balance-rows"></tbody><tfoot id="trial-balance-total"></tfoot></table></div></section>`;
  }

  function updateLedger() {
    const tbody = document.querySelector('#ledger-rows');
    const accountId = document.querySelector('#ledger-account').value;
    if (!accountId) {
      tbody.innerHTML = '<tr><td class="table-empty" colspan="6">Pilih akun untuk menampilkan buku besar.</td></tr>';
      return;
    }
    const from = document.querySelector('#ledger-from').value;
    const to = document.querySelector('#ledger-to').value;
    const entries = allJournalDetails()
      .filter((detail) => String(detail.coa_id) === accountId)
      .sort((a, b) => a.journal.tanggal.localeCompare(b.journal.tanggal) || a.journal.no_jurnal.localeCompare(b.journal.no_jurnal));
    let balance = 0;
    const rows = [];
    entries.forEach((entry) => {
      const debit = Number(entry.debit || 0);
      const kredit = Number(entry.kredit || 0);
      balance += debit - kredit;
      if ((from && entry.journal.tanggal < from) || (to && entry.journal.tanggal > to)) return;
      const side = balance < 0 ? 'Kredit' : 'Debit';
      rows.push(`<tr><td>${dateLabel(entry.journal.tanggal)}</td><td><strong>${escape(entry.journal.no_jurnal)}</strong></td>
        <td>${escape(entry.keterangan || entry.journal.keterangan || '-')}</td><td>${debit ? formatMoney(debit) : '-'}</td>
        <td>${kredit ? formatMoney(kredit) : '-'}</td><td>${formatMoney(Math.abs(balance))} ${side}</td></tr>`);
    });
    tbody.innerHTML = rows.join('') || '<tr><td class="table-empty" colspan="6">Tidak ada mutasi pada periode ini.</td></tr>';
  }

  function updateTrialBalance() {
    const to = document.querySelector('#trial-to').value;
    const totals = new Map(state.coa.map((account) => [String(account.id), { debit: 0, kredit: 0 }]));
    journalDetailsInRange('', to).forEach((detail) => {
      const total = totals.get(String(detail.coa_id));
      if (!total) return;
      total.debit += Number(detail.debit || 0);
      total.kredit += Number(detail.kredit || 0);
    });
    let debitTotal = 0;
    let creditTotal = 0;
    const rows = state.coa.map((account) => {
      const total = totals.get(String(account.id));
      const balance = total.debit - total.kredit;
      const debit = Math.max(balance, 0);
      const kredit = Math.max(-balance, 0);
      debitTotal += debit;
      creditTotal += kredit;
      return `<tr><td>${escape(account.kode)}</td><td>${escape(account.nama)}</td><td>${debit ? formatMoney(debit) : '-'}</td><td>${kredit ? formatMoney(kredit) : '-'}</td></tr>`;
    }).join('');
    document.querySelector('#trial-balance-rows').innerHTML = rows || '<tr><td class="table-empty" colspan="4">COA belum tersedia.</td></tr>';
    document.querySelector('#trial-balance-total').innerHTML = `<tr><th colspan="2">Total saldo</th><th>${formatMoney(debitTotal)}</th><th>${formatMoney(creditTotal)}</th></tr>`;
  }

  function updateJournalBalance() {
    const rows = [...document.querySelectorAll('.journal-entry-row')];
    const debit = rows.reduce((total, row) => total + Number(row.querySelector('[name="debit"]').value || 0), 0);
    const kredit = rows.reduce((total, row) => total + Number(row.querySelector('[name="kredit"]').value || 0), 0);
    const status = document.querySelector('#journal-balance');
    if (status) {
      status.textContent = `Debit ${formatMoney(debit)} · Kredit ${formatMoney(kredit)}${Math.abs(debit - kredit) < 0.01 && debit > 0 ? ' · Seimbang' : ' · Belum seimbang'}`;
      status.classList.toggle('balanced', Math.abs(debit - kredit) < 0.01 && debit > 0);
    }
  }

  function render() {
    const content = {
      coa: renderCoa,
      jurnal: renderJournals,
      ledger: renderLedger,
      'trial-balance': renderTrialBalance
    }[state.tab];
    page.innerHTML = `<div class="page-heading"><div><span class="eyebrow">KEUANGAN</span><h1>Akuntansi</h1><p>Kelola akun dan pantau pencatatan transaksi toko.</p></div></div>${accountingTabs()}${content()}`;
    if (state.tab === 'ledger') {
      page.querySelectorAll('#ledger-account, #ledger-from, #ledger-to').forEach((input) => input.addEventListener('change', updateLedger));
    } else if (state.tab === 'trial-balance') {
      page.querySelectorAll('#trial-from, #trial-to').forEach((input) => input.addEventListener('change', updateTrialBalance));
      updateTrialBalance();
    } else if (state.tab === 'jurnal') {
      updateJournalBalance();
    }
  }

  async function renderAccounting() {
    setFeatureNavigation('Akuntansi');
    page.innerHTML = '<div class="empty-state">Memuat data akuntansi...</div>';
    try {
      await loadAccountingData();
      if (currentView === 'accounting') render();
    } catch (error) {
      page.innerHTML = `<div class="setup-card"><h2>Data akuntansi belum dapat dimuat</h2><p>${escape(error.message)}</p><p>Pastikan migrasi <code>database/return_accounting_migration.sql</code> sudah dijalankan di Supabase.</p></div>`;
      notify(error.message, true);
    }
  }

  function accountTabClick(event) {
    const tab = event.target.closest('[data-accounting-tab]');
    if (tab) {
      state.tab = tab.dataset.accountingTab;
      render();
      return;
    }
    if (event.target.closest('[data-add-journal-row]')) {
      const row = document.createElement('div');
      row.className = 'journal-entry-row';
      row.innerHTML = `<label class="field"><span>Akun</span><select name="coa_id" required>${coaOptions()}</select></label>
        <label class="field"><span>Debit (Rp)</span><input name="debit" type="number" min="0" step="0.01" value="0" required></label>
        <label class="field"><span>Kredit (Rp)</span><input name="kredit" type="number" min="0" step="0.01" value="0" required></label>
        <label class="field"><span>Keterangan baris</span><input name="keterangan" type="text"></label>
        <button class="row-remove" type="button" data-remove-journal-row aria-label="Hapus baris">×</button>`;
      document.querySelector('#journal-entry-list').append(row);
      updateJournalBalance();
      return;
    }
    if (event.target.closest('[data-remove-journal-row]')) {
      if (document.querySelectorAll('.journal-entry-row').length <= 2) {
        notify('Jurnal harus memiliki minimal dua baris.', true);
        return;
      }
      event.target.closest('.journal-entry-row').remove();
      updateJournalBalance();
    }
  }

  async function submitManualJournal(event) {
    if (event.target.id !== 'manual-journal-form') return;
    event.preventDefault();
    const form = event.target;
    const submit = form.querySelector('[type="submit"]');
    const rows = [...form.querySelectorAll('.journal-entry-row')];
    const details = rows.map((row) => ({
      coa_id: Number(row.querySelector('[name="coa_id"]').value),
      debit: Number(row.querySelector('[name="debit"]').value || 0),
      kredit: Number(row.querySelector('[name="kredit"]').value || 0),
      keterangan: row.querySelector('[name="keterangan"]').value.trim() || null
    }));
    const debit = details.reduce((sum, item) => sum + item.debit, 0);
    const kredit = details.reduce((sum, item) => sum + item.kredit, 0);
    if (details.some((item) => !item.coa_id || (item.debit > 0) === (item.kredit > 0)) || debit <= 0 || Math.abs(debit - kredit) >= 0.01) {
      notify('Lengkapi akun dan pastikan total debit sama dengan kredit.', true);
      return;
    }
    submit.disabled = true;
    try {
      await request('rpc/create_manual_journal', 'POST', '', {
        p_no_jurnal: form.elements.no_jurnal.value.trim(),
        p_tanggal: form.elements.tanggal.value,
        p_keterangan: form.elements.keterangan.value.trim() || null,
        p_details: details
      });
      notify('Jurnal berhasil disimpan.');
      await renderAccounting();
    } catch (error) {
      notify(error.message, true);
    } finally {
      submit.disabled = false;
    }
  }

  const featureRenderers = window.BabyCareFeatureRenderers || (window.BabyCareFeatureRenderers = {});
  const originalRender = window.render;
  featureRenderers.accounting = renderAccounting;
  window.render = function () {
    const featureRenderer = featureRenderers[currentView];
    if (featureRenderer) featureRenderer();
    else originalRender();
  };

  page.addEventListener('click', accountTabClick);
  page.addEventListener('input', (event) => {
    if (event.target.matches('.journal-entry-row input[type="number"]')) updateJournalBalance();
  });
  page.addEventListener('submit', submitManualJournal);

  window.BabyCareAccounting = {
    request,
    formatMoney,
    escape,
    dateLabel,
    today,
    notify,
    refresh: loadAccountingData,
    getCoa: () => state.coa,
    getJournals: () => state.journals
  };
})();
