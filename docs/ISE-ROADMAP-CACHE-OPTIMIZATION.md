# Roadmap Optimasi Caching — AI English Learning

Tanggal: 20 Desember 2026 (WIB)  
Repository: septian-padli/i-serve; branch audit: dev-padli  
Referensi: ISE-RPT-CACHE-AUDIT-dev-padli.md, audit snapshot merge PR #86.  
Status: proposal implementasi; tidak ada perubahan kode/deployment.

## 1. Target dan cara mengurutkan prioritas

Urutan berdasarkan dampak gabungan: pengalaman navigasi siswa, beban request/DB, correctness data pembelajaran, dan biaya AI/infrastructure. Effort dicantumkan sebagai informasi, bukan penentu ranking. Skor bersifat kualitatif karena belum ada benchmark runtime. Baseline, security gate, serta validasi setiap tahap adalah prasyarat, bukan item yang boleh ditunda karena dampak UX-nya tidak terlihat langsung.

| Rank | Paket | Dampak | Dev effort (person-days) | QA effort (person-days) |
|---|---|---|---:|---:|
| 0 (prasyarat) | Baseline dan data classification | Gate | 1–2 | 0.5–1 |
| 1 | Shared frontend server-state cache | Sangat tinggi | 4–7 | 2–3 |
| 2 | Eliminasi N+1 dan optimasi katalog siswa | Sangat tinggi | 3–5 | 1–2 |
| 3 | Cache invalidation dan assessment lifecycle | Sangat tinggi | 3–5 | 2–3 |
| 4 | Optimasi halaman dan API dosen | Tinggi | 2–4 | 1–2 |
| 5 | Optimasi query/aggregate PostgreSQL | Tinggi | 2–4 | 1–2 |
| 6 | Caching media dan reuse aset AI | Menengah–tinggi | 1–3 | 0.5–1 |
| 7 | Prefetching & optimasi initial render | Menengah | 1–3 | 0.5–1 |
| 8 (conditional) | Server-side cache / distributed cache | Bergantung hasil pengukuran | 2–4+ | 1–2+ |
| Gate akhir | Full regression, observability, rollout | Gate | 1–2 | 1–2 |

Paket 1–7: 16–31 developer person-days dan 8–14 QA person-days. Termasuk baseline dan release gate: 18–35 developer person-days serta 9.5–17 QA person-days. Paket 8 tidak termasuk. Estimasi kasar untuk tim 2 developer + 1 QA: 2–4 minggu kerja tergantung overlap, kapasitas, dependensi, dan temuan QA; lebih lama jika tim tidak full-time atau scope perlu revisi. Bukan komitmen delivery/date.

## 2. Prasyarat dan gate

### R0 — Baseline (1–2 dev days)

- Staging atau production build, data/akun representatif, catat cold/warm navigation.
- Ukur navigation-to-meaningful-content p50/p95; JSON/RSC/media request terpisah; DB query count/duration, bytes, CPU/RAM, TTS/Speech/LLM usage, worker queue latency. Bandingkan workload sama.
- Klasifikasikan cache: published metadata, personal display, mutable draft, restricted/auth, live attempt/evidence. Finalisasi kebijakan publish/unpublish, revoke, assessment withheld, dan retention.
- Siapkan fixture, Playwright/API regression, instrumentation tanpa log token/evidence/data sensitif.

## 3. Paket pekerjaan

### R1 — Shared frontend server-state cache

Dampak: paling luas; revisit menu tidak harus mengulang fetch. Dependensi: R0.

- TanStack Query, provider stabil pada ProtectedDashboardSession (di atas focused practice branch), isolated user/role scope; key factory untuk filter, slug, version dan locale yang benar.
- requestJson menerima AbortSignal; query dedup, bounded lifecycle (gcTime awal 5 menit), retry transient terbatas, staleTime explicit, background refresh dan initial-only skeleton. Pertahankan HTTP private/no-store.
- Migrasikan student dashboard/banner/catalog/detail/history/result read views dan read-only lecturer views bertahap. Jangan cache mutation, auth, credential, realtime ticket atau upload URL.
- Setiap vertical slice wajib punya invalidasi basic on mutation, clear/cancel saat logout/switch/401/403, serta fresh access gate ketika data dibatasi. Jangan menunggu R3 untuk safety.
- Baseline TTL: general 30–60s; published metadata 2–5m (access/publish gate tetap); personal projection 15–30s; pending fresh; draft/role mutation fresh precondition.
- Done: warm revisit = 0 unneeded JSON GET dalam fresh lifetime, kecuali revalidation wajib; background refresh tidak mengganti seluruh halaman; tidak ada cache lintas akun, data pribadi tidak persisted ke browser storage.

### R2 — Eliminasi N+1 & optimasi katalog siswa

Dampak: penghematan cold load dan query DB; pageSize sekarang 6, 8 GET normal terdiri dari list + 6 detail + projection.

- Extend list DTO backward-compatible atau endpoint card summary: slug/title/summary, available activity types/count dan metadata yang dibutuhkan.
- Availability berdasarkan published hierarchy/enabled configs; filter, search, stable sort, pagination/count dilakukan di PostgreSQL, bukan read-all lalu slice di JS.
- Batch projection personal terpisah; cache key berdasarkan page/search/version; search debounce dan cancel, jangan fetch detail semua kartu.
- Contract/schema dan API integration tests; plan query dengan EXPLAIN di staging, indexes hanya jika terbukti perlu.
- Done: 8 → maksimal 2 JSON GET saat cold page penuh (tidak termasuk RSC/auth/media); warm fresh tidak fetch ulang yang tak perlu; search/pagination/publication semantics sama. Pengurangan 75% adalah request count jalur contoh, bukan penghematan latency/CPU terukur.

### R3 — Invalidation lengkap, worker dan assessment lifecycle

Dampak: correctness tinggi sekaligus menghentikan polling mubazir; basic invalidation ada sejak R1. R3 melengkapi dependency graph, worker dan cross-device behavior.

- Finish/cancel → invalidate history/dashboard/projection; assessment terminal → result, history, stats, lecturer views yang terdampak. Statistik async jangan dianggap selesai jika rekomputasi worker pending.
- Publish/unpublish/disable, edit draft, koreksi score, banner, profile/status/role → invalidate key yang relevan setelah commit.
- Pending status single-flight, hormati pollAfterMs, backoff/jitter pada transient errors, stop terminal/unmount, resume saat visible/reconnect. Pertahankan live WebSocket dan idempotency.
- Cross-tab logout/revoke; cross-account changes tidak otomatis di-propagate oleh local invalidate. Validasi online saat menampilkan kembali restricted content jika kebijakan immediate revocation; fresh access gate atau fail-closed. Jangan use cache untuk keputusan otorisasi, nilai atau export.
- Done: pending→terminal tepat, statistik eventually consistent dapat dijelaskan, result export sesuai DB authoritative snapshot, unpublish/revoke dan account switching tes pass. Tidak ada retry storm atau cached result lintas attempt.

### R4 — Optimasi halaman dan API dosen

Dampak: beban admin per halaman berkurang dengan pertumbuhan unit/siswa.

- Unit management: list + per-unit scenario count + per-unit stats → row summary/bulk counts, maksimal 1–2 GET pada jalur normal.
- Result monitoring: lookup unit/student/scenario terpisah dari result page dan global stats; minimal DTO, cache lookup, searchable paginated students. Filter hanya memicu key yang berubah.
- Lazy-load active tabs pada unit/scenario detail, batch draft/readiness/config reads, tetap fresh ETag/readiness saat write/publish; jangan overwrite dirty draft.
- User, banner, admin settings/read-only lists menggunakan scoped query cache; sign-in methods, account status/permission changes tetap fresh.
- Done: tidak ada per-row fan-out pada management, data/filter dan akses benar, cache invalidation mutation tersedia.

### R5 — Database aggregate dan query tuning

Dampak: query cost per request dan concurrency; manfaat bergantung telemetry.

- Profiling dashboard siswa/dosen, history, results, statistics; EXPLAIN (ANALYZE, BUFFERS) di staging/dataset representatif; ukur index dan query count.
- Pertahankan bounded projection dan persisted statistics existing. Gunakan aggregate existing jika semantik identik, hindari recompute seluruh history untuk read.
- Optimasi projection/SQL joins, index targeted, batch queries. Jangan mengganti authoritative result dengan cache yang lebih stale.
- Done: query duration/count/DB CPU turun terukur pada jalur hot; tetap benar saat concurrent mutation, statistik pending dan export.

### R6 — Aset media dan reuse reference TTS

Dampak: pengurangan object-storage requests/bytes dan biaya provider; ukur volume sebelum perluasan.

- Pisahkan metadata aset dari signed URL; reuse read URL hanya di scope sah dan sebelum expiry, refresh dekat expiry. Jangan reuse signed upload URL atau cache recording siswa.
- Manfaatkan immutable hashed frontend assets; verifikasi cache header di staging/CDN. Public immutable media hanya jika memang published/approved; jangan menjadikan protected endpoint public.
- Pertahankan TTS operation-key idempotency; opsional reference audio fingerprint berdasarkan exact text, locale, voice, model, provider, settings/version, policy. Reuse hanya asset approved/ready, manual regenerate menghasilkan versi baru.
- Done: request/bytes dan duplicate reference TTS terukur berkurang; expiry dan retention/consent pass; Azure speech assessment/score/conversation tidak di-cache lintas student attempt.

### R7 — Prefetch dan initial render

Dampak: mempercepat cold navigation/next action setelah duplicate fetch dan N+1 selesai.

- Intent-based prefetch pada alur Dashboard→Learning→Unit→Scenario; batasi concurrency, data saver/network, dan TTL fresh. Jangan prefetch start-session, upload atau ticket.
- Bila first visit masih lambat, hydrate DTO penting dari authorized server loader dengan QueryClient per request. Hindari server-to-self API dan client fetch duplikat. Gunakan skeleton lokal dan previous data hanya bila key/akses kompatibel.
- Jangan set experimental staleTimes global atau force-static protected routes.
- Done: p95 meaningful content turun vs baseline tanpa meningkatkan total request/cost; akses tetap benar.

### R8 — Server cache kondisional

- Tidak direkomendasikan sebagai default. Tinjau setelah R1–R7 jika metrics menunjukkan repeated shared published read masih DB hotspot.
- Mulai bounded version-aware in-process cache/single-flight pada metadata published nonpersonal (role/access check sebelum lookup). Short TTL, invalidate setelah commit, max entries; multi-instance/worker invalidation perlu desain.
- Redis/Valkey baru jika multi-instance dan distributed invalidation/locking/hit ratio membenarkan tambahan resource/ops; bukan authoritative auth/score/permission.
- Exit decision: buktikan manfaat vs biaya, atau dokumentasikan NOT REQUIRED. Tidak harus mengimplementasikan R8 untuk menyatakan roadmap selesai.

## 4. Urutan eksekusi untuk 2 dev + 1 QA

- Gelombang 0: R0 bersama QA.
- Gelombang 1: Dev A provider + slice student, Dev B catalog API/SQL (R1/R2). Kontrak dan query keys disejajarkan sebelum integrasi. QA menguji warm/cold, logout/switch, publication dan basic invalidation sejak awal.
- Gelombang 2: Dev A R3 invalidation/lifecycle; Dev B R4 admin/bulk. QA uji worker, terminal, concurrent drafts, results dan revoke.
- Gelombang 3: Dev B R5 profiling/index/aggregate; Dev A R6 media + R7 prefetch/hydration (hanya setelah metrics dan core selesai); QA performance/security regression.
- Gate akhir: staging, baseline comparison, regression dan rollback. R8 merupakan decision gate setelah telemetry; bisa ditunda atau tidak dikerjakan.

Jika jadwal feature freeze/release yang sebelumnya pernah dibahas masih berlaku, jangan memaksakan refactor besar masuk release tanpa baseline dan regression. Gunakan branch/PR kecil per paket, staging rollout, approval sebelum production. Jangan mencampur perubahan cache dengan perubahan algoritma scoring. Selesaikan scope security/freshness setiap PR, bukan mengaktifkan cache dulu dan menambal kemudian.

## 5. Definition of done

- [ ] Warm revisit dalam TTL: 0 unnecessary JSON read requests; auth/RSC tetap dapat melakukan validasi.
- [ ] Catalog 6 item: maksimal 2 JSON GET pada jalur normal; management admin tidak per-row N+1.
- [ ] Loading awal, cold/slow network, focus/reconnect, search/filter dan draft concurrency bekerja.
- [ ] Cache identity scoped, bounded dan clear saat logout/revoke; tidak menyimpan private payload permanen.
- [ ] Unpublish/disable tidak memungkinkan konten restricted atau attempt baru dari cache lama.
- [ ] Assessment status poll satu loop, terminal stop; nilai/progres/statistik dan export tetap benar; no cross-attempt reuse.
- [ ] Media expiry, consent/retention, signed URL, no-store protected APIs diverifikasi.
- [ ] Metrik p50/p95, request, DB latency/count, CPU/RAM, bytes, usage provider dibandingkan sebelum/sesudah dengan workload sama.
- [ ] Tidak ada regression fungsional kritis, rollout/rollback direview, keputusan server cache terdokumentasi.

Estimasi dan ranking merupakan proposal berdasarkan static source audit, bukan benchmark aktual. Implementasi harus mengikuti hasil profiling dan kebijakan akses; phase dapat dibagi menjadi PR lebih kecil. Tidak ada perubahan repository yang dilakukan saat penyusunan roadmap.

