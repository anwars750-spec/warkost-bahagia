# Warkost local area search V1
Base: production Batch 3 commit 075eba28160a74193e7305115a7f855731b06f87.
This is a separate release. Customer ordering and payments are not changed.

The runtime index holds 302 public area names and aliases: 33 kelurahan, 88
desa, 20 kecamatan, one kota, one kabupaten, and 159 kampung. It stores no
customer data, precise delivery pins, or notes about excluded records. Its
area labels are not a complete list of all kampung or evidence that every
address in a partially intersecting polygon can be served.

Area selection does not set coordinates. Confirm the point with GPS or the
map before requesting a delivery quote. Ordinary searches prioritize known
landmarks. Explicit area queries distinguish administrative context. Results
are capped at three total. Geoapify remains an explicit Maps fallback; a
coarse provider result cannot provide a delivery pin.

Build-time coverage used the Warkost store coordinates (-6.9217, 106.9272)
and a 10 km straight-line area. These exact values were verified read-only
against the active service settings. A mismatched origin falls back to the
existing landmark-only search rather than using stale area coverage.
WARKOST_LOCAL_AREA_ENABLED must be explicitly enabled; leave it off until
the separate release passes the deployment gates. Rollback: disable this
flag, or restore verified Batch 3 if the application itself regresses.

Sources: [BIG administrative boundaries](https://geoservices.big.go.id/rbi/rest/services/BATASWILAYAH/BATAS_DESAKEL_AR/MapServer/0),
[KPU Kabupaten Sukabumi](https://jdih.kpu.go.id/data-kabko/sukabumi/data_kepkpud/2024kpt32021783.pdf)
and Kota Sukabumi government data, e.g. [Babakan Jampang and Layangan](https://portal.sukabumikota.go.id/pelaku-umkm-kampung-babakan-jampang-di-kelurahan-cisarua-memiliki-berbagai-produk-unggulan/).
The source audit is maintained separately from the runtime index.
