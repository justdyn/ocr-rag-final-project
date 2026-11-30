# Guardrails Tensho

| Lapisan | Kontrol atau keputusan | Bukti yang harus dicatat |
|---|---|---|
| Sesi | Cookie httpOnly di BFF dan validasi JWT oleh backend. | Login normal, redirect, dan akses tanpa sesi. |
| Objek | Cek pemilik dan scope percakapan di backend. | Akses dengan akun berbeda dan relevansi Library setelah attach. |
| Unggahan | Validasi magic bytes di server. | Berkas yang diterima dan ditolak. |
| Konteks | Dokumen adalah sumber data. Jawaban perlu sitasi yang dapat diperiksa. | Kasus tanpa bukti, sumber bertentangan, dan dokumen yang berisi instruksi. |
| Keputusan berisiko | Pengguna membandingkan lampiran, nominal dan identitas dengan dokumen asli sebelum ekspor atau pengajuan resmi. | Catat siapa yang meninjau dan koreksi yang dilakukan. Titik ini berupa prosedur penggunaan. |

Uji CLI dengan gateway tiruan mencatat tiga hasil. Konfirmasi membuat satu draf baru, penolakan tidak membuat berkas, dan model yang terus meminta tool berhenti setelah enam panggilan. CLI hanya membaca delapan dokumen sintetis. Hasil tersebut berlaku untuk prototipe CLI. Evaluasi atas dokumen yang berisi instruksi pengalih dalam [set uji](set-uji/README.md) masih terbuka. [Kode uji](../backend/tests/test_course_agent_cli.py) · [Modul Minggu 13](../.docs/Kapita-Selekta-AI-Engineering-course/mahasiswa/05-modul-minggu-10-13.md)
