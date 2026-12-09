// ============================================================
// lib/db/gala/paid-elsewhere.ts — "this unpaid cart's person already paid"
//
// A registrant who abandons a payment page and later starts over on another
// device (no resume token there, not signed in) ends up with TWO root orders:
// the abandoned one stays 'checkout'/'draft' while the new one is 'paid'
// (first case: A0388, 12-08). The abandoned one holds no seat and can't take
// money, but without this check it was still counted as "not paid yet" and —
// worse — "Send payment reminders" would email someone who already paid.
//
// Same person = the other order's registrant has the same verified MemberID,
// or the same email AND the same registrant name (names compared by the
// utf8mb4_unicode_ci collation, i.e. case-insensitive). Email alone is not
// enough: one parent may register two separate parties from one inbox.
// Only ROOT orders are compared — an unpaid top-up of a paid registration is
// a real "pay for the guests you added" and must still be reminded.
// ============================================================

/**
 * Correlated subquery: the order_id of a PAID root order of the same event
 * that already registers this order's registrant, else NULL.
 * `o` is the alias of the gala_orders row being tested.
 */
export function paidElsewhereSql(o = 'o'): string {
  return `(SELECT p.order_id FROM gala_orders p
            WHERE p.event_id = ${o}.event_id
              AND p.status = 'paid'
              AND p.parent_order_id IS NULL
              AND ${o}.parent_order_id IS NULL
              AND p.order_id <> ${o}.order_id
              AND ((${o}.email <> '' AND p.email = ${o}.email
                    AND p.first_name = ${o}.first_name AND p.last_name = ${o}.last_name)
                   OR EXISTS (SELECT 1 FROM gala_attendees pa
                                JOIN gala_attendees oa ON oa.order_id = ${o}.order_id AND oa.is_registrant = 1
                               WHERE pa.order_id = p.order_id AND pa.is_registrant = 1
                                 AND pa.cancelled_at IS NULL
                                 AND pa.member_id IS NOT NULL AND pa.member_id = oa.member_id))
            ORDER BY p.paid_at LIMIT 1)`
}
