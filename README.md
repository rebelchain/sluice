# hackathon-starter

Template awal untuk mengerjakan hackathon berbasis AI dan/atau blockchain secara terstruktur.

Alur kerja wajib:

1. Isi fase riset di `.research/`.
2. Tetapkan kontrak dan gate di `.context/`.
3. Jalankan skenario RED sebelum implementasi di `contracts/`, `apps/api/`, atau `apps/web/`.
4. Implementasi sampai skenario wajib menjadi GREEN.
5. Rekam perubahan penting di dokumentasi terkait.

## Struktur

```text
.research/       Riset, validasi ide, dan red-team
.context/        Scope, teknologi, arsitektur, kontrak, dan red tests
contracts/       Smart contracts dan red tests on-chain
apps/api/        Backend, AI orchestrator, dan policy guardrail
apps/web/        Frontend demo
tests/red/       Skenario gagal lintas backend dan AI guardrail
```

## Mulai

1. Baca `AGENTS.md` sebelum mengubah atau menghasilkan kode.
2. Isi sumber kebenaran di `.context/refs/`.
3. Lengkapi semua dokumen `.research/` dan `.context/`.
4. Tambahkan red tests.
5. Baru mulai implementasi.

## Prinsip repo

- Rencana dan kontrak lebih dulu; kode mengimplementasikan kontrak.
- Versi dependency, chain ID, RPC, ABI, dan alamat testnet harus eksplisit.
- Demo 3 menit harus dapat dijalankan ulang.
- Jangan mengganti logika produk untuk menghilangkan red test.
- Jangan memasukkan secret, private key, seed phrase, atau token ke repo.

## Tambahkan di .gitignore

```
.research/
.context/
AGENTS.md
CLAUDE.md
GEMINI.md
.cursorrules
.cursor/
.claude/
/DESIGN.md
```