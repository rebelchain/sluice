# AGENTS.md

## Aturan wajib

AI agent yang bekerja pada repo ini harus mengikuti aturan berikut:

1. **Jalankan fase riset dulu**
   - Isi `.research/01-hackathon-intel.md` sampai `.research/05-validation.md`.
   - Jangan mulai implementasi jika ide atau scope belum divalidasi.

2. **Patuhi sumber kebenaran**
   - Gunakan `.context/refs/` sebagai sumber untuk rules, SDK, ABI, RPC, dan alamat testnet.
   - Jika dokumen bertentangan dengan sumber eksternal, berhenti dan minta klarifikasi.

3. **Jaga scope**
   - `SCOPE.md` adalah batas fitur.
   - Jangan menambah fitur yang tidak tercantum tanpa persetujuan.

4. **Gunakan kontrak tertulis**
   - Implementasi harus sesuai `SYSTEM.md`, `CONTRACTS.md`, dan `TECH_STACK.md`.
   - Perubahan API, interface, ABI, schema, atau dependency harus dicatat dan diuji.

5. **RED sebelum GREEN**
   - Masukkan skenario `.context/RED_TESTS.md` ke kontrak red test.
   - Jalankan test yang harus gagal sebelum implementasi.
   - Setelah implementasi, jalankan test terkecil yang membuktikan perilaku, lalu test yang lebih luas.

6. **Keamanan**
   - Jangan log atau commit secret.
   - Gunakan environment variables dan daftar secret yang jelas.
   - Audit on-chain/off-chain boundary, authorization, replay, timeout, dan failure mode.

7. **Verifikasi measurable**
   - Sebutkan command dan hasil test.
   - Pastikan demo dapat dijalankan dari README.
   - Jangan menyatakan selesai bila build/test belum dijalankan.

## Urutan pekerjaan

```text
Riset -> Scope -> Tech Stack -> System Design -> Contracts -> RED Tests -> Implementasi -> Demo
```
