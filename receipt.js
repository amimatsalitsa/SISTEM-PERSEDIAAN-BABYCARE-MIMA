(function () {
  const dialog = document.querySelector('#receipt-dialog');
  const reference = document.querySelector('#receipt-reference');
  const date = document.querySelector('#receipt-date');
  const type = document.querySelector('#receipt-type');
  const items = document.querySelector('#receipt-items');
  const page = document.querySelector('#page-content');
  const receiptPaper = document.querySelector('#receipt-paper');
  const pdfButton = dialog.querySelector('[data-save-receipt-pdf]');
  const notify = window.BabyCareAccounting.notify;

  function open(receipt) {
    reference.textContent = receipt.reference || '-';
    date.textContent = receipt.date || '-';
    type.textContent = receipt.type || '-';
    items.replaceChildren();
    receipt.items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'receipt-item';
      const name = document.createElement('span');
      name.textContent = item.name;
      const quantity = document.createElement('strong');
      quantity.textContent = `${item.quantity} ${item.unit || ''}`.trim();
      row.append(name, quantity);
      items.append(row);
    });
    dialog.showModal();
  }

  page.addEventListener('click', (event) => {
    const movementButton = event.target.closest('[data-print-receipt]');
    if (movementButton) {
      open({
        reference: movementButton.dataset.receiptReference,
        date: movementButton.dataset.receiptDate,
        type: movementButton.dataset.receiptType,
        items: [{
          name: movementButton.dataset.receiptProduct,
          quantity: Number(movementButton.dataset.receiptQuantity),
          unit: ''
        }]
      });
      return;
    }

    const transactionButton = event.target.closest('[data-print-payload]');
    if (transactionButton) open(JSON.parse(transactionButton.dataset.printPayload));
  });

  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-receipt]')) dialog.close();
    if (event.target.closest('[data-save-receipt-pdf]')) savePdf();
  });

  async function savePdf() {
    if (typeof window.html2pdf !== 'function') {
      notify('Library PDF belum termuat. Periksa koneksi internet, lalu coba lagi.', true);
      return;
    }

    pdfButton.disabled = true;
    const safeReference = (reference.textContent || 'tanpa-referensi').replace(/[^a-zA-Z0-9_-]+/g, '-');
    const safeDate = (date.textContent || 'tanpa-tanggal').replace(/[^a-zA-Z0-9_-]+/g, '-');
    const filename = `Struk-${safeReference}-${safeDate}.pdf`;
    const heightMm = Math.max(35, Math.ceil(receiptPaper.getBoundingClientRect().height * 25.4 / 96 * 100) / 100);
    const orientation = heightMm > 80 ? 'portrait' : 'landscape';

    try {
      await window.html2pdf().set({
        margin: 0,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: [80, heightMm], orientation }
      }).from(receiptPaper).save();
      dialog.close();
    } catch (error) {
      notify(`PDF tidak dapat dibuat: ${error.message}`, true);
    } finally {
      pdfButton.disabled = false;
    }
  }

  window.BabyCareReceipt = { open };
})();
