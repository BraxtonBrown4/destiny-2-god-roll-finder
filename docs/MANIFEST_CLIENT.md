# Bungie Manifest client

The [Manifest client](../src/services/manifestClient.ts) reads the Destiny 2 Manifest version and
the English SQLite archive path from Bungie's metadata endpoint. It validates the Bungie
response envelope and accepts a root-relative `.content` path with ordinary path segments.
The client returns the path for future use. [Bungie endpoint and response schema][manifest-endpoint]

The caller supplies configuration to `ManifestClient` and passes the installed Manifest
version to `checkVersion`. Pass `null` when there is no usable local Manifest. The service
compares version identifiers by exact equality. Valid metadata yields `current`,
`update-available`, or `not-installed`. `malformed` and `unavailable` mean the remote version
could not be verified. A caller can retain any previously verified update status across these
failures. App startup and persistence integration are follow-up work.

Each request has a five-second deadline covering headers and the body. A transport failure,
timeout, HTTP 408, or HTTP 5xx can trigger one new request after 250 milliseconds. Throttling,
HTTP responses with `Retry-After`, Bungie application errors, and malformed metadata return to
the caller without an automatic retry. Failures return fixed categories without request headers,
response bodies, or underlying exceptions.

The service takes the key from its caller and sends it only to the fixed HTTPS metadata endpoint,
with redirects rejected. Keep real credentials local and out of app bundles, Git, logs, CI and
artifacts. Automated tests use a synthetic key and an injected request mock. The current
authorization covers limited private development under [issue #24][bungie-review].

[manifest-endpoint]: https://bungie-net.github.io/multi/operation_get_Destiny2-GetDestinyManifest.html
[bungie-review]: https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24#issuecomment-7681033442
