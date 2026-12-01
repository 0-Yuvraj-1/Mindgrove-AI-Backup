# Mindgrove Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`nodes`, `connections`, `memories`, `deadlines`, `tasks`, `decisions`) belongs strictly to `{userId}` (`ownerId == request.auth.uid`), verified with `request.auth.token.email_verified == true`.
2. Every subcollection document requires the parent `/users/{userId}` document to exist (`exists(...)`) on `create`, and enforces `ownerId == existing().ownerId` and `createdAt == existing().createdAt` on `update`.
3. Every `allow list` rule evaluates `resource.data.ownerId == request.auth.uid` directly without calling `get()` or `exists()`.
4. `NodeConnectionDoc` forbids self-connections (`fromNodeId != toNodeId`) and strictly validates `relationshipType` against the 6 allowed labels.
5. `DeadlineSuggestionDoc` locks updates once `status` reaches terminal states (`approved` or `dismissed`).
6. All `createdAt` and `updatedAt` timestamps are strictly validated against `request.time`.

## 2. Dirty Dozen Attack Payloads (All Rejected with PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/memories/mem1` -> denied (`request.auth == null`).
2. Authenticated Bob reading `/users/alice/nodes/node1` -> denied (`isOwner(userId)` false).
3. Authenticated Bob listing `/users/alice/tasks` -> denied (`resource.data.ownerId == request.auth.uid` false).
4. Authenticated Alice creating a node with `ownerId: "bob"` -> denied (Identity Integrity check).
5. Authenticated Alice sending an extra ghost field `{ isAdmin: true }` in `nodes` create/update -> denied (`hasOnly` / `affectedKeys().hasOnly`).
6. Authenticated Alice creating a self-connection `{ fromNodeId: "n1", toNodeId: "n1" }` -> denied (`fromNodeId != toNodeId`).
7. Authenticated Alice creating a document with forged `createdAt` timestamp != `request.time` -> denied.
8. Authenticated Alice modifying immutable `createdAt` or `ownerId` during task update -> denied.
9. Authenticated Alice injecting a 1.5KB string into `{nodeId}` path variable -> denied (`isValidId`).
10. Authenticated Alice updating an already `approved` deadline suggestion back to `pending` -> denied (Terminal State Locking).
11. Authenticated user with `email_verified: false` attempting a write -> denied.
12. Authenticated Alice listing top-level `/users` collection -> denied (PII isolation).
