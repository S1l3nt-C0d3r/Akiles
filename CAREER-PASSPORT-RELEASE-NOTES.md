# Akiles Career Passport Release Notes

- Adds athlete-owned career identity, goals and pathway interests.
- Adds qualifications, certifications, achievements, competition history, experience and milestone records.
- Adds private-by-default, scoped, expiring and revocable share grants.
- Adds one-time share-token issuance; only SHA-256 token hashes are persisted.
- Adds a read-only public share projection with no-store caching and access logging.
- Preserves the existing Kyron integration routes and workout synchronization contracts.
- Adds API tests for account isolation, sharing and revocation.
- Medical/injury data is excluded. Migration is additive; back up SQLite before deploying.
