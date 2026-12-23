# Mailnesia Scraper

CLI dan module ESM untuk membaca inbox sementara **Mailnesia** (`mailnesia.com`). Tool ini membaca daftar email dan isi pesan lewat API Mailnesia, tanpa login.

Mailnesia bersifat **receive-only**: tool ini tidak mengirim email. Kalau ingin menguji, kirim email dari akun lain ke alamat mailbox yang dihasilkan.

## Cara pakai

Butuh Node.js 18 atau lebih baru karena memakai `fetch` bawaan. Tidak ada dependensi eksternal.

Output CLI **default JSON**. Gunakan `--text` kalau mau tampilan manusiawi. Flag `--json` masih diterima sebagai kompatibilitas.

### Buat mailbox acak

```bash
node mailnesia.js random
```

Contoh default (JSON):

```json
{
  "mailbox": "hermesabcdef",
  "address": "hermesabcdef@mailnesia.com",
  "url": "https://mailnesia.com/mailbox/hermesabcdef",
  "source": "random"
}
```

Kalau mau teks:

```bash
node mailnesia.js random --text
```

Kirim email dari akun lain ke alamat tersebut, lalu cek:

```bash
node mailnesia.js list hermesabcdef@mailnesia.com
```

Contoh default (JSON array):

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

Kalau mau teks:

```bash
node mailnesia.js list hermesabcdef@mailnesia.com --text
```

### Baca satu pesan

```bash
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775
```

Kalau ID tidak dipasang, `read` membaca pesan terbaru:

```bash
node mailnesia.js read hermesabcdef@mailnesia.com
```

Output default JSON. Untuk teks, tambah `--text`.

### Tunggu email masuk

```bash
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60
```

Default JSON. Tambah `--text` untuk tampilan biasa.

- Tanpa `--since`, tool mengembalikan pesan terbaru yang sudah ada (atau menunggu kalau inbox kosong).
- Dengan `--since <id>`, tool menunggu pesan yang lebih baru dari ID tersebut.

Contoh menunggu pesan baru setelah ID terakhir:

```bash
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60 --interval 3 --since 1322298775
```

### Output default JSON

```bash
node mailnesia.js random
node mailnesia.js list hermesabcdef@mailnesia.com
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775
node mailnesia.js wait hermesabcdef@mailnesia.com --timeout 60
```

Kalau mau teks:

```bash
node mailnesia.js list hermesabcdef@mailnesia.com --text
node mailnesia.js read hermesabcdef@mailnesia.com 1322298775 --text
node mailnesia.js random --text
```

Flag `--json` tetap bisa dipakai untuk kebutuhan script lama.

## Pemakaian sebagai module ESM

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

const latest = await waitForMessage(inbox.mailbox, {
  timeoutMs: 60000,
  intervalMs: 3000
});
console.log(latest.subject);
```

Jika ingin menunggu pesan baru saja, lewati pesan lama dulu atau pakai opsi `sinceId`:

```js
const mail = await waitForMessage(inbox.mailbox, {
  timeoutMs: 60000,
  sinceId: '1322298775'
});
```

## Perintah CLI

```text
node mailnesia.js random
node mailnesia.js list <mailbox> [--limit 50] [--page 0]
node mailnesia.js read <mailbox> [id]
node mailnesia.js wait <mailbox> [--timeout 60] [--interval 3] [--since <id>]
```

- Output default JSON; tambah `--text` untuk format manusiawi.
- `--json` masih diterima sebagai kompatibilitas.
- `<mailbox>` bisa `nama` atau `nama@mailnesia.com`.
- `--limit` maksimum pesan yang dibaca; default 50.
- `--page` dimulai dari 0; API Mailnesia memberi 40 pesan per halaman.
- `--timeout` dan `--interval` untuk `wait` dalam detik.
- `--since` memakai ID pesan; `wait` tanpa `--since` mengembalikan pesan terbaru yang ada.

## Cara kerja

1. `random` mengikuti `/random/` Mailnesia, dengan fallback generate nama acak jika halaman memblokir.
2. Daftar email diambil dari `https://m.mailnesia.com/api/mailbox/<mailbox>?page=...`.
3. Isi pesan diambil dari `/api/mailbox/<mailbox>/<id>`.
4. Metadata dari daftar digabung dengan isi detail: `id`, `from`, `to`, `subject`, `date`, `text`, `html`.
5. `wait` memakai parameter `newerthan` API untuk memfilter pesan baru.

API Mailnesia bersifat unofficial dan bisa berubah. Tool ini tidak mencoba melewati Cloudflare/login/limit.

## Batasan

- Hanya membaca inbox publik Mailnesia; tidak ada login/password.
- Mailnesia receive-only, jadi tool ini tidak bisa kirim email.
- Isi yang dibaca adalah teks/HTML body yang disediakan API. Attachment biner tidak diekstrak/ditulis ke file.
- Pesan bisa hilang otomatis oleh Mailnesia setelah beberapa waktu.
- Inbox Mailnesia bisa dibaca siapa pun yang mengetahui nama mailbox. Gunakan nama acak dan jangan simpan data sensitif.
- Jangan scrape berulang sangat cepat; Mailnesia bisa membatasi lalu lintas atau menampilkan penghalang.
- API dan struktur halaman bisa berubah tanpa pemberitahuan.

## Troubleshooting

- **`Tidak ada email.`**: inbox masih kosong, email belum masuk, atau mailbox salah. Cek alamat dan tunggu beberapa detik.
- **Timeout**: kirim email ulang, naikkan `--timeout`, atau pastikan tidak ada pembatasan IP.
- **HTTP 403/429**: tunggu dan ulangi dengan jeda. Jangan memanggil terus-menerus.
- **HTTP 404**: mailbox/id tidak ditemukan atau sudah dihapus.
- **Respons bukan JSON valid**: API mungkin sedang berubah/kehalangan. Cek manual di browser dan ulangi.
- **Isi pesan kosong**: email mungkin hanya berisi HTML/attachment, atau detail belum siap. Coba `read` ulang.

## Keamanan/privasi

- Jangan gunakan mailbox Mailnesia untuk data sensitif; ia tidak bersifat privat.
- Kalau mau hapus jejak, Mailnesia menghapus pesan otomatis; tool ini tidak menyimpan email ke disk.
- Jangan commit alamat mailbox yang dipakai untuk ujian penting ke publik, karena inbox Mailnesia bisa dibaca orang lain.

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