# Kandidat rilis Maps: patokan lokal dan GPS

Ini kandidat, bukan instruksi deploy otomatis. Mulai dari rilis Maps 57c207f dan
patch patokan pilot 52230bf. Tidak ada migrasi data atau perubahan tarif, skema,
Nginx, key, konfigurasi pembayaran, maupun batas kuota provider.

## Pemeriksaan sebelum aktivasi

1. Cocokkan SHA production aktif; berhenti kalau berbeda dari baseline atau
   ada perubahan lain yang akan tertimpa. Pertahankan rilis lama untuk rollback.
2. Jalankan CI termasuk MySQL 8 dan tes browser di lingkungan isolasi, kemudian
   smoke candidate pada runtime terpisah. Untuk tes lokal, gunakan fixture
   sintetis dan dua flag pilot pada dokumen LOCAL_LANDMARK_PILOT; jangan gunakan
   akun pelanggan, DB live, atau key asli.
3. Setelah rilis dan perubahan konfigurasi disetujui, uji tiga sampel kesehatan
   VPS. Pisahkan pemasangan kandidat dari pengaktifan indeks patokan. Flag
   WARKOST_LOCAL_LANDMARK_PRODUCTION_ENABLED default false dan hanya berlaku
   ketika DEPLOYMENT_ENV=production. Jangan salin flag pilot atau template env
   ke konfigurasi live. Pertahankan pre-launch dan penguncian QRIS/COD.
4. Setelah flag aktif, di HP Android lewat HTTPS: Akun > Pengaturan Akun >
   Alamat pengantaran > Pilih titik lokasi. Ketik SD dan pilih SDN Cidadap I
   Goalpara. Pastikan saran hanya patokan terkurasi dan pin berpindah setelah
   dipilih, tanpa request provider. Coba nama yang tidak ada, tanpa mengetuk
   tombol Cari alamat di Maps; tidak boleh ada credit Geoapify.
5. Uji GPS di lokasi fisik dengan izin Lokasi akurat. Bandingkan pin dengan
   patokan yang terlihat. Jika estimasi lebih dari 50 m atau data lama,
   gunakan pin manual; nilai yang ditampilkan adalah perkiraan perangkat,
   bukan jaminan. Pastikan batas 3 km gratis dan batas layanan 10 km tetap sama,
   serta hasil GPS di dekat batas meminta cek pin manual. Jangan simpan alamat,
   checkout, atau mengetes request provider asli tanpa izin terpisah.

## Hentikan atau rollback

Jika login, health, pin, atau aturan ongkir gagal, jangan lanjutkan uji. Set
WARKOST_LOCAL_LANDMARK_PRODUCTION_ENABLED=false untuk menghentikan indeks;
klien kandidat tetap tidak memakai provider saat baru mengetik. Klien lama
tanpa mode pencarian mempertahankan perilaku sebelumnya saat indeks mati.
Rollback seluruh artefak ke versi aktif sebelumnya bila terjadi regresi
aplikasi (termasuk GPS/UI). Cek kembali health, login dan kunci transaksi.
