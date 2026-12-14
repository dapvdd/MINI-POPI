# MINPOP TUI — virtual office di terminal

Prototipe: "kantor"-mu yang versi terminal. Ngobrol sama Hermes Gateway
yang sama dengan dashboard web `hermes-office`, tapi dari terminal —
dengan animasi boot, spinner saat Hermes mikir, jawaban yang mengalir
kata per kata, dan panel status tool.

Satu-satunya dependency: `ws` (sama kayak `hermes-ws-poc`).

## Cara jalanin

```powershell
cd minpop-tui
npm install
```

### Lawan gateway asli

Gateway harus jalan di `127.0.0.1:9119` (default). Token diambil dari
root HTML gateway — sama kayak prosedur di README `hermes-office`:

```powershell
(Invoke-WebRequest http://localhost:9119/).Content
# salin nilai window.__HERMES_SESSION_TOKEN__
$env:HERMES_TOKEN = "<token>"
npm start
```

Kalau token ditolak (401/403), TUI berhenti sendiri dan ngasih tahu
cara pulihkannya — dia tidak akan nge-hammer gateway dengan retry.

### Lawan mock gateway (tanpa gateway asli)

Terminal 1:

```powershell
npm run mock
```

Terminal 2:

```powershell
$env:HERMES_TOKEN = "test-token"
npm start
```

Mock-nya ngomong protokol yang sama: `gateway.ready`, `session.create`,
`prompt.submit`, lalu streaming `message.delta` + `message.complete`.
Kalau prompt-mu mengandung kata "tool" atau "terminal", mock juga
ngirim sepasang event `tool.start` / `tool.complete` biar panel tool-nya
kelihatan.

## Yang bisa dilakukan di dalam TUI

- Ketik prompt lalu Enter — Hermes jawab dengan streaming.
- `/status` — lihat status, session id, dan alamat gateway.
- `/retry` — sambung ulang ke gateway.
- `/quit` atau `/exit` atau Ctrl+C — keluar dengan rapi.
- Kalau koneksi putus, TUI reconnect sendiri dengan backoff 1s → 15s
  (maks 15 detik), kayak dashboard web-nya.

## Env vars

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `HERMES_TOKEN` | — (wajib) | Token session dashboard gateway. `HERMES_SESSION_TOKEN` juga dibaca sebagai fallback (poc5 pakai nama itu). |
| `HERMES_WS_URL` | `ws://127.0.0.1:9119/api/ws` | Alamat WebSocket gateway. |
| `NO_COLOR` | — | Matikan warna ANSI. |

## Protokol (dari `hermes-ws-poc/poc2..poc5`)

JSON-RPC 2.0 lewat WebSocket. Setelah connect, tunggu event
`gateway.ready`, kirim `session.create`, lalu `prompt.submit`
dengan `{ session_id, text }`. Event yang ditangani: `message.start`,
`thinking.delta`, `reasoning.delta`, `tool.generating`, `tool.start`,
`tool.complete`, `message.delta` (`payload.delta`), `message.complete`
(`payload.status`).

## Batasan prototipe (jujur)

- Tampilan masih append-only (log mengalir ke bawah), bukan panel
  fullscreen dengan alternate screen buffer. Panel beneran + daftar
  session + riwayat adalah langkah berikutnya (v2).
- `thinking.delta` tidak ditampilkan kata per kata — cuma bikin
  spinner tetap jalan supaya log tidak berisik.
- Belum ada multi-session / ganti session dari dalam TUI.
- Token dibaca dari env var saat start; ganti token harus restart TUI.
