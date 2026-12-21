# RED_TESTS.md

## Gate 5 - Wajib RED -> GREEN

Setiap item harus menjadi test yang dapat dijalankan sebelum implementasi.

| ID | Area | Skenario gagal | Ekspektasi GREEN | Test |
|---|---|---|---|---|
| RT-01 |  |  |  |  |
| RT-02 |  |  |  |  |
| RT-03 |  |  |  |  |

## Contoh kategori

- On-chain revert atau race condition
- API timeout/partial failure
- AI menghasilkan tool call berbahaya atau diluar scope
- Input invalid atau unauthorized
- Retry menghasilkan duplicate action

## Definisi GREEN

- Semua RT-ID memiliki test.
- Test fails sebelum fix dan passes sesudah fix.
- Tidak ada bypass, mock berlebihan, atau hardcode untuk lulus test.
