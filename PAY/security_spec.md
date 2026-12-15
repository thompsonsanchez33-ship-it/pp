# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **Owner Isolation**: Every `UserWallet`, `PaymentMethod`, `Transaction`, and `MoneyRequest` belongs strictly to a single verified `request.auth.uid == userId`. No cross-user reads or list scraping is permitted.
2. **Master Gate Integrity**: Subcollections (`paymentMethods`, `transactions`, `moneyRequests`) verify that the parent `/users/{userId}` wallet document exists before allowing creation.
3. **Integer Balance & Monetary Bounds**: `balanceCents` must be an integer `>= 0 && <= 1000000000`; `amountCents` must be an integer `> 0 && <= 100000000`; `feeCents` must be an integer `>= 0 && <= 10000000`.
4. **Terminal State Locking**: Once a `Transaction` reaches `'completed'` or `'declined'`, its `status` cannot change. Once a `MoneyRequest` reaches `'paid'`, `'declined'`, or `'cancelled'`, it cannot transition again.
5. **Temporal & Key Strictness**: All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt` and `uid`/`ownerId` are immutable after creation; `hasAll` and `hasOnly` block shadow fields.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/uid_123`.
2. Authenticated User B attempting `get` or `list` on `/users/uid_A/transactions`.
3. Creating `/users/uid_A` with `uid: "uid_B"` (identity spoofing).
4. Creating `/users/uid_A` with extra shadow field `{ ..., isAdmin: true }`.
5. Creating `/users/uid_A` with negative `balanceCents: -500`.
6. Creating `/users/uid_A` with client-forged `createdAt` timestamp instead of `request.time`.
7. Creating `/users/uid_A/paymentMethods/bad..id` with invalid path characters.
8. Creating `/users/uid_A/paymentMethods/pm1` with `last4: "12345"` (fails `^[0-9]{4}$` regex).
9. Creating `/users/uid_A/transactions/tx1` with `amountCents: 0` or negative amount.
10. Updating a `Transaction` whose `status` is already `'completed'` to `'pending'`.
11. Updating a `MoneyRequest` whose `status` is `'paid'` back to `'open'`.
12. Deleting a completed `Transaction` ledger record (ledger immutability enforced; `allow delete: if false` on transactions).
