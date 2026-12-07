# Geoapify address search only – guarded rollout

This candidate connects the existing authenticated address suggestions to
Geoapify. Do not change the local map, GPS, manual pin, stored addresses,
delivery thresholds, payments, or order enablement. This file is a runbook,
not approval to deploy or enable a provider.

## Budget

- Use a dedicated Geoapify Free project/key for Warkost, no credit card,
  paid upgrade, shared automation, or automatic top-up. Confirm its
  dashboard limits before activation. Provider terms and plan can change:
  [Pricing](https://www.geoapify.com/pricing/) and
  [Autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/).
- One outbound address-autocomplete call costs one credit. Warkost pauses
  new calls at 1,200 reserved credits over a rolling 24 hours and has a
  separate ceiling of 1,500; max 2 requests/second globally, 10/customer,
  30/IP and 5/attempt. An outgoing failure or ambiguous completion is
  counted, not retried or refunded by the app. Successful repeat lookups
  may be served from the app cache. Limits cover this app, not external
  consumers of the provider account. Keep key dedicated and monitor the
  actual provider usage as well as Owner metrics.
- The existing search-result attribution to Geoapify and OpenStreetMap
  stays visible. Geoapify is called only when an authenticated Customer
  explicitly searches. GPS, manual pin, map drawing and quotes stay local.
  Do not log search text or the upstream URL. Check the customer privacy
  notice before activation; queried text is sent to a geocoding provider.

## Before any production switch

1. Validate the exact candidate against a disposable SQLite or MySQL
   fixture with fake transport. After permission, run 1–3 genuine
   lookups for public Sukabumi locations with a dedicated Free key, in a
   separately authorised private UAT process. Never use a home address.
   Record only sanitised results, observed usage and fallback behaviour.
2. Verify the trusted proxy and loopback binding. The default proxy
   intentionally clears `X-Warkost-Client-IP`. For an approved ingress
   that connects directly to Nginx, the operator must overwrite that
   header with its trusted `$remote_addr`. For a CDN/proxy, establish
   the authentic client address through the allowlisted proxy chain
   first. Keep the application reachable only through this ingress.
   Test the approved configuration with the operator before enabling
   provider access. Never trust a caller-supplied IP header.
3. Put the dedicated API key in the existing restricted server
   environment/secret store as `GEOAPIFY_API_KEY`. Never put it in
   GitHub, chat, client code, screenshots, or deployment receipts.
   Restrict the key to the server egress IP when applicable and verify
   that this does not break the approved origin.
4. After the operator's explicit activation decision, set
   `WARKOST_GEOAPIFY_APPROVED=true`,
   `GEOLOCATION_EXTERNAL_ENABLED=true`, and
   `GEOLOCATION_TRUST_PROXY=true` on the approved candidate. The
   checked-in template keeps these disabled. Preserve pre-launch,
   `CUSTOMER_ORDERING_ENABLED=false`, `PAYMENT_PROVIDER_MODE=disabled`
   and both Midtrans flags false. Do not enable checkout, restart an
   unrelated service, change data, or run a real payment.
5. Use an authorised Customer test account to check search results,
   select a public-location suggestion and compare the pin; no order or
   saved customer address is required. Confirm Owner metrics and provider
   account free-plan usage, fallback, and that transactions remain
   locked using the approved smoke procedure. Record evidence privately.

Rollback/stop: disable `GEOLOCATION_EXTERNAL_ENABLED` with the approved
runtime procedure. The local map, pin, GPS and address quotes remain.
Do not raise caps or pay to resolve exhausted quota. If traffic exceeds
the expected range or rate control cannot be proven, leave search off.
