# Operations UAT candidate — 26 December 2026
Base: a4cc4eac69e5a51fd7e50eecdb93e7ef890666b2.
No production activation is included.

## Fulfillment
`WARKOST_DIRECT_DELIVERY_ENABLED=false` pauses NEW Warkost delivery on both server checkout and public menu. Existing delivery orders and driver history remain available. Explicitly set this at approved install; omitted keeps previous behavior.
Pickup Ojol is a PICKUP order with separate persisted `pickup_method=OJOL`, paid QRIS only. Customer orders and pays their own ride/courier. Fee to Warkost zero; no address estimate, no dispatch to Warkost drivers. Admin confirms actual handover when ready/paid. SELF uses existing pickup flow. Historical rows can remain NULL and show SELF for pickup. Apply additive migration 039 only after an approved backup and disposable MySQL verification. Rollback can restore old code and leave the additive nullable column (do not drop history).

## Staff & receipts
Owner can deactivate/reactivate managed Admin and Manager accounts; sessions revoked; no hard-delete or loss of audit/transaction records. Existing driver active-delivery protection retained. Guest copy clarifies no vouchers. QRIS unavailable is explicit and checkout disabled.
Receipts preserve station routing (Admin all, Kitchen food-only). Persisted UTC order-creation time is converted to Asia/Jakarta; no fabricated timestamp for missing historical data. Pickup receipt identifies OJOL and omits shipping fee. Partial cut is a model-specific setting, not hardware acceptance.

## Verification
- npm test, npm run build.
- Dedicated isolated browser run with WARKOST_DIRECT_DELIVERY_ENABLED=false, demo/staging local QRIS simulation, disposable SQLite, no real provider. Run tests/uat/pickup-ojol.spec.mjs on desktop/mobile against loopback with SEED_DEMO_PASSWORD.
- Required next gate: disposable MySQL 8 migration (039), integrity and rollback, CI on approved branch. Existing payment/production flags remain OFF unless authorized separately.
- Actual two-printer UAT still pending: isolate bridge origin/queues, pair Admin and Kitchen only with authorized station codes, keep simulation off only at isolated test stage, inspect physical paper and actual partial cut, verify no duplicates and no old job reprint, then confirm handover. Model and network configuration remain private operational data outside this repo.

### Bukti Pickup Ojol (revisi tambahan 26 Des)
- Admin/Owner hanya menyelesaikan Pickup Ojol yang QRIS lunas dan READY setelah foto serah terima valid. Foto dan status disimpan dalam satu transaksi; retry tidak membuat bukti atau poin ganda. SELF tetap tanpa foto wajib.
- Bukti adalah serah terima ke kurir pilihan pelanggan, bukan tanda sudah sampai ke alamat pelanggan. Foto barang/kemasan saat serah terima; hindari wajah, identitas, dan nomor HP.
- Foto maksimal 8 MB, dioptimasi ke WebP (maks. sisi 1280 px), disimpan di UPLOAD_DIRECTORY yang sudah dibackup; akses hanya pemilik order, Admin/Owner dan pengunggah. Tidak dipublikasikan ke katalog/CDN, tidak dikirim ke ojol.
- Migration MySQL 040 harus diterapkan sesudah 039; validasi schema dan backup sebelum switch. Riwayat pelanggan menampilkan waktu WIB dan foto; order historis tanpa foto tetap historis tanpa foto palsu.
- UAT browser fixture: QRIS simulasi, Admin ditolak tanpa foto, foto sintetis diunggah dengan UI, status selesai, riwayat customer mengambil foto privat, akses kitchen/anonim ditolak. UAT fisik di outlet tetap menunggu jadwal.
