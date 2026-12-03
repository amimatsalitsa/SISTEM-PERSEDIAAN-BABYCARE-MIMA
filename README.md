# Frontend BabyCare

Buka `index.html` langsung dari folder ini. Klik **Pengaturan** untuk memasukkan Project URL dan publishable key Supabase. Koneksi dilakukan dari browser menggunakan Supabase REST API, tanpa package frontend.

## Retur, akuntansi, penjualan, dan pembelian

Jalankan berurutan pada Supabase SQL Editor:

1. `../database/schema.sql`
2. `../database/return_accounting_migration.sql`
3. `../database/sales_purchase_migration.sql`
4. `../database/automatic_stock_journals_migration.sql`

Menu **Penjualan & Pembelian** membuat jurnal dan pergerakan stok secara atomik. Penjualan tunai mendebit Kas; penjualan kredit mendebit Piutang Usaha. Pembelian tunai mengkredit Kas; pembelian kredit mengkredit Utang Usaha. HPP memakai rata-rata bergerak dari harga pembelian.

Untuk produk yang sudah memiliki stok sebelum migrasi, tetapkan HPP awal per unit dari menu transaksi. Pengaturan ini tidak mengubah jumlah stok. Setelah HPP tersedia, pembelian baru akan memperbarui rata-rata biaya; penjualan memakai rata-rata tersebut untuk jurnal HPP.

Migrasi otomatis stok memproses riwayat `stock_movements` dan memasang trigger untuk catatan stok baru. Sesuai asumsi otomatis, stok masuk umum dianggap pembelian tunai dari pemasok default produk dengan harga unit sebesar HPP (atau harga produk sebagai HPP awal jika belum ada biaya); stok keluar umum dianggap penjualan tunai dengan harga jual produk dan HPP rata-rata. Pergerakan yang dibuat oleh fitur retur dan transaksi khusus tidak diposting dua kali. Tinjau hasil konversi riwayat sebelum dipakai sebagai laporan keuangan resmi.

## Cetak struk

Tombol **Cetak Struk** pada pergerakan terbaru dan tombol **Cetak** pada transaksi membuka preview thermal 80 mm. Pilih **Simpan PDF** untuk mengunduh PDF dengan lebar kertas 80 mm; tombol pada form transaksi menyimpan draft yang sedang diisi, dan transaksi tersimpan juga dapat diekspor dari riwayat. Fitur PDF memuat `html2pdf.js` dari CDN sehingga memerlukan koneksi internet. Sesuaikan alamat dan nomor telepon toko pada bagian header `#receipt-heading` di `index.html` sebelum penggunaan.