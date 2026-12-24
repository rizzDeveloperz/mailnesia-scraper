# Mailnesia Scraper

CLI dan module ESM untuk membaca inbox sementara **Mailnesia** (`mailnesia.com`). Tool ini membaca daftar email dan isi pesan lewat API Mailnesia, tanpa login.

Mailnesia bersifat **receive-only**: tool ini tidak mengirim email. Kalau ingin menguji, kirim email dari akun lain ke alamat mailbox yang dihasilkan.

Proyek ini independen dan tidak berafiliasi dengan Mailnesia.

## Isi

- [Fitur](#fitur)
- [Syarat](#syarat)
- [Cara cepat](#cara-cepat)
- [Perintah CLI](#perintah-cli)
- [Output JSON dan teks](#output-json-dan-teks)
- [Pakai sebagai module ESM](#pakai-sebagai-module-esm)
- [Cara kerja](#cara-kerja)
- [Batasan](#batasan)
- [Troubleshooting](#troubleshooting)
- [Keamanan dan privasi](#keamanan-dan-privasi)
- [Pengembangan](#pengembangan)
- [Kredit](#kredit)

## Fitur

- Membuat mailbox acak di Mailnesia.
- Membaca daftar pesan dari satu mailbox.
- Membaca isi satu pesan berdasarkan ID.
- Menunggu email masuk, dengan opsi pemfilteran berdasarkan ID pesan terakhir.
- CLI **default JSON** untuk dipakai oleh script/log, dengan `--text` untuk tampilan manusiawi.
- Dapat dipakai sebagai module ESM tanpa dependensi eksternal.

## Syarat

- Node.js 18 atau lebih baru, karena memakai `fetch` bawaan.
- Tidak ada dependensi npm.
- Koneksi internet ke Mailnesia.

## Cara cepat

Buat mailbox acak:

```bash
node mailnesia.js random
```

Contoh output default (JSON):

```json
{
  "mailbox": "hermesabcdef",
  "address": "hermesabcdef@mailnesia.com",
  "url": "https://mailnesia.com/mailbox/hermesabcdef",
  "source": "random"
}
```

Kalau mau tampilan teks:

```bash
node mailnesia.js random --text
```

Kirim email dari akun lain ke alamat tersebut, lalu lihat daftarnya:

```bash
node mailnesia.js list hermesabcdef@mailnesia.com
```

Contoh output default (JSON array):

```json
[
  {
    "id": "1322298775",
    "date": "2026-12-23 12:55:46+00:00",
    "from": "Hermes Test <hermes-test@gmail.com>",
    "to": "hermeszjvkby1ixd@mailnesia.com",
    "subject": "Test Mailnesia hermeszjvkby1ixd"
  }
]
```

Baca satu pesan. Kalau ID tidak dipasang, tool membaca pesan terbaru:

```bash
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775
node mailnesia.js read hermesabcdef@mailnesia.com
```

Tunggu email masuk:

```bash
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60
```

Contoh menunggu pesan yang lebih baru dari ID terakhir:

```bash
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60 --interval 3 --since 1322298775
```

Output CLI **default JSON**. Gunakan `--text` kalau mau tampilan manusiawi. Flag `--json` masih diterima sebagai kompatibilitas.

## Perintah CLI

```text
node mailnesia.js random
node mailnesia.js list <mailbox> [--limit 50] [--page 0]
node mailnesia.js read <mailbox> [id]
node mailnesia.js wait <mailbox> [--timeout 60] [--interval 3] [--since <id>]
```

| Perintah | Keterangan |
| --- | --- |
| `random` | Membuat mailbox acak dan menampilkan alamat mailbox |
| `list <mailbox>` | Membaca daftar pesan dari mailbox |
| `read <mailbox> [id]` | Membaca satu pesan; tanpa `id`, membaca pesan terbaru |
| `wait <mailbox> [--timeout ...] [--interval ...] [--since ...]` | Menunggu email masuk |

Catatan:

- `<mailbox>` bisa nama saja atau alamat lengkap, mis. `hermesabcdef@mailnesia.com`.
- `--limit` maksimum pesan yang dibaca; default `50`.
- `--page` dimulai dari `0`; API Mailnesia memberi sekitar 40 pesan per halaman.
- `--timeout` dan `--interval` untuk `wait`, dalam detik.
- `--since` memakai ID pesan. `wait` tanpa `--since` mengembalikan pesan terbaru yang ada; kalau inbox kosong, tool dapat menunggu.
- `--json` masih diterima sebagai kompatibilitas.

## Output JSON dan teks

Output CLI default adalah JSON. Ini cocok untuk log, script, atau pemrosesan otomatis.

```bash
node mailnesia.js random
node mailnesia.js list hermesabcdef@mailnesia.com
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60
```

Kalau mau tampilan manusiawi:

```bash
node mailnesia.js random --text
node mailnesia.js list hermesabcdef@mailnesia.com --text
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775 --text
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60 --text
```

Keterangan output:

- `random`: nama mailbox, alamat lengkap, URL halaman, dan sumber mailbox.
- `list`: array pesan dengan metadata seperti `id`, `date`, `from`, `to`, dan `subject`.
- `read`: detail pesan, termasuk isi teks/HTML yang disediakan API.
- `wait`: pesan yang ditemukan/ditunggu, sesuai opsi `--since`.

Error default juga keluar sebagai JSON di stderr. Dengan `--text`, error muncul sebagai teks biasa.

## Pakai sebagai module ESM

Proyek ini berbasis ESM (`package.json` berisi `"type": "module"`).

```js
import {
  createMailbox,
  getMessages,
  getMessage,
  waitForMessage
} from './mailnesia.js';

const inbox = await createMailbox();
console.log(inbox.address);

const messages = await getMessages(inbox.mailbox, { limit: 20 });
console.log(messages);

if (messages.length > 0) {
  const mail = await getMessage(inbox.mailbox, messages[0].id);
  console.log(mail.subject);
  console.log(mail.text);
}
```

Jika ingin menunggu pesan baru saja, lewati pesan lama dulu atau pakai opsi `sinceId`:

```js
const mail = await waitForMessage(inbox.mailbox, {
  timeoutMs: 60000,
  intervalMs: 3000,
  sinceId: '1322298775'
});
console.log(mail.subject);
```

## Cara kerja

1. `random` mengikuti endpoint `/random/` Mailnesia, dengan fallback generate nama acak jika halaman memblokir.
2. Daftar email diambil dari `https://m.mailnesia.com/api/mailbox/<mailbox>?page=...`.
3. Isi pesan diambil dari `/api/mailbox/<mailbox>/<id>`.
4. Metadata dari daftar digabung dengan isi detail: `id`, `from`, `to`, `subject`, `date`, `text`, dan `html`.
5. `wait` memakai parameter `newerthan` API untuk memfilter pesan baru.

API Mailnesia bersifat unofficial dan bisa berubah tanpa pemberitahuan. Tool ini tidak mencoba melewati Cloudflare, login, atau limit.

## Batasan

- Hanya membaca inbox Mailnesia; tidak ada login/password.
- Mailnesia receive-only, jadi tool ini tidak bisa mengirim email.
- Isi yang dibaca adalah teks/HTML body yang disediakan API. Attachment biner tidak diekstrak atau ditulis ke file.
- Pesan bisa hilang otomatis oleh Mailnesia setelah beberapa waktu.
- Inbox Mailnesia bisa dibaca siapa pun yang mengetahui nama mailbox. Gunakan nama acak dan jangan simpan data sensitif.
- Jangan memanggil tool berulang sangat cepat; Mailnesia bisa membatasi lalu lintas atau menampilkan penghalang.
- API dan struktur halaman bisa berubah tanpa pemberitahuan.

## Troubleshooting

- **`Tidak ada email.`**: inbox masih kosong, email belum masuk, atau mailbox salah. Cek alamat dan tunggu beberapa detik.
- **Timeout**: kirim email ulang, naikkan `--timeout`, atau pastikan tidak ada pembatasan IP.
- **HTTP 403/429**: tunggu dan ulangi dengan jeda. Jangan memanggil terus-menerus.
- **HTTP 404**: mailbox/id tidak ditemukan atau sudah dihapus.
- **Respons bukan JSON valid**: API mungkin sedang berubah atau kehalangan. Cek manual di browser dan ulangi.
- **Isi pesan kosong**: email mungkin hanya berisi HTML/attachment, atau detail belum siap. Coba `read` ulang.

## Keamanan dan privasi

- Jangan gunakan mailbox Mailnesia untuk data sensitif; ia tidak bersifat privat.
- Mailnesia menghapus pesan otomatis. Tool ini tidak menyimpan email ke disk.
- Jangan commit alamat mailbox yang dipakai untuk ujian penting ke publik, karena inbox Mailnesia bisa dibaca orang lain.
- Gunakan nama mailbox acak dan jangan menaruh kredensial atau data pribadi dalam inbox.

## Pengembangan

Cek sintaks:

```bash
node --check mailnesia.js
```

Uji dengan mailbox acak dan email yang dikirim dari akun lain:

```bash
node mailnesia.js random
node mailnesia.js list <alamat>
node mailnesia.js read <alamat> <id>
```

Kloning repo dan jalankan dari clone bersih untuk memastikan tidak ada file lokal yang dibutuhkan.

## Kredit

- **rizzDeveloperz** — [GitHub](https://github.com/rizzDeveloperz)
  Kredit untuk pemilik repo dan pengembangan CLI/module ini.
- Mailnesia adalah layanan pihak ketiga; tool ini tidak berafiliasi dengan Mailnesia.

Kalau kode ini dipakai ulang, beri kredit pada **rizzDeveloperz**.