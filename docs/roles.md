# Peran dan batas akses

| Aktor | Hak atau tanggung jawab |
|---|---|
| Pengunjung | Membuka form masuk atau registrasi. Akses halaman terlindungi membutuhkan sesi. |
| Pengguna terautentikasi (`user`) | Mengelola dokumen dan percakapan miliknya, melampirkan dokumen dari Library, serta membaca jawaban dan sitasi dalam scope percakapannya. |
| Administrator (`admin`) | Kode memiliki pemeriksaan role `admin`. Pemeriksaan itu sendiri tidak membuktikan adanya panel admin atau hak otomatis membaca dokumen pengguna lain. |
| Staf administrasi kampus | Persona target yang menggunakan akun biasa untuk pekerjaan SPJ. Jabatan kampus tidak memberi hak tambahan pada aplikasi. |
| Dosen atau penilai | Meninjau dokumen, bukti uji dan demo sebagai aktor akademik. |

Kepemilikan adalah hubungan antara akun dan objek. Pengguna yang memiliki dua chat dapat melihat keduanya di riwayat, tetapi Chat B hanya mengambil sumber yang dilampirkan pada Chat B. Pemeriksaan pada server tetap berlaku saat URL atau ID objek diberikan langsung. Registrasi memakai role default `user`.

Role pesan seperti `user` dan `assistant` mengatur struktur percakapan model. Role pesan terpisah dari role akun dan tidak memberi izin akses.

Sumber [model akun](../backend/app/models/user.py), [dependensi autentikasi](../backend/app/dependencies/auth.py), [model pesan](../backend/app/models/message.py), [handoff](../.docs/knowledge/project-handoff-context.md).
