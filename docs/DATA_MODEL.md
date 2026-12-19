# Universal relational model
PRD §12 is the entity inventory. db/catalog.sql implements the catalog subset.
The remaining relations below define intended ownership and keys for later
migrations. UUIDs identify entities, composite keys identify joins. Slugs,
names and upstream IDs can change. Keep external IDs unique per source.

## Executable catalog
Country → Place → localized PlaceName. Organization → Business ↔ Place via
BusinessLocation. Each Experience references that pair and a specific
(Vertical, schema version). ExperienceText uses one row per locale. Offer
has one current Price per currency and timed Availability with one Inventory
counter per slot. Money uses integer minor units. Slot instants use timestamptz,
with the local zone retained on Place. The prototype checks currency format,
coordinate bounds and JSON object shape. Production ingestion must check ISO
membership, currency exponent, IANA zone, BCP 47 and schema contents. Version
definitions become immutable once referenced.

## Planned relations
| Domain | Relations and invariants |
|---|---|
| Identity | UserProfile keyed by User. OrganizationMember unique on organization/user. MemberRole and RolePermission join Role to Permission within tenant. Agent belongs to a principal. AgentCredential holds a digest or vault reference. AgentAuthorization links grantor, agent, scope, expiry and revocation. AgentMemory carries owner, consent and retention deadline. |
| Geography | Region has country and optional parent. City belongs to region. Place can reference city. Venue references place. Address lines ordered per place with optional postal code, locality and country-specific subdivision. GeographicBoundary versions geometry per place. LocationAlias unique per place, locale and alias. |
| Supply | Category tree per vertical with ExperienceCategory join. AttributeDefinition keyed by schema and field. Event references experience, EventOccurrence links event, venue and slot. ProviderPolicy versions belong to business. Offer pins policy. MediaAsset links through entity joins. Review unique per completed booking and author. |
| Communication | ConversationParticipant joins principal and Conversation. Message references membership. Inquiry links conversation and offer. Quote revisions carry amount, currency and expiry. AgentTask references grant. AgentAction unique per task and idempotency key. Notification tracks recipient and delivery state. |
| Commerce | Reservation holds slot quantity until expiry. Booking consumes a unique hold. BookingItem freezes quantity, price, currency and policy. Payment references booking with unique processor ID. Refund references payment. Commission references item and rate version. MerchantPayout allocates settled commissions and proceeds via ledger entries. Subscription links principal to versioned SubscriptionProduct. Entitlement specifies capability and term. |
| Community | CommunityMember unique per community/user. Gathering belongs to community and place. Attendance unique per gathering/member. ConnectionRequest records sender, recipient and status, excluding self. |
| Trust | DataRevision records immutable subject version. DataProvenance joins revision to Source with field, license and retrieval time. Verification references revision, reviewer and expiry. AuditLog records actor, action and outcome. Consent records purpose, version and withdrawal. AbuseReport references subject and moderation state. Use typed subject joins with foreign keys. |
| Discovery | SearchDocument and PublicPage reference approved revision and locale. SEO metadata keyed by page. Unique canonical path with Redirect from retired path to current page. SearchAnalyticsEvent and AgentReferralEvent reference page and minimized attribution data. |

For holds, atomically decrement only if remaining covers quantity, record the
hold in the same transaction and release once on expiry. Lock payment when
checking cumulative refunds. Test concurrent retries before enabling writes.
See DEPLOYMENT.md for migration sequencing.
