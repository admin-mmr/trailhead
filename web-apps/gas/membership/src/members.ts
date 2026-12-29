// ============================================================
// Member profile management
// Depends on: config.ts, sheets.ts, logger.ts
// Exposed GAS functions: getOrCreateMemberProfile, updateMemberProfile, createNewMember
// ============================================================

// ✅ AFTER — trust the payload email only
function getOrCreateMemberProfile(jsonRequest: string): string {
  const req = JSON.parse(jsonRequest) as ApiRequest<{ email?: string; sessionID?: string }>;
  const payload = req.payload;
  try {
    // Auth already validated at login (handleGoogleLogin / verifyEmailOtp).
    // Trust the payload email directly — do NOT use Session.getActiveUser()
    // here, as GAS may resolve to the script owner's account instead of
    // the actual user when called from a loaded page.
    const resolvedEmail = (payload.email || '').trim().toLowerCase();
    console.log('[mmr] getOrCreateMemberProfile payload email:', payload.email,
      'resolved:', resolvedEmail);

    if (!resolvedEmail) {
      return jsonError(req.requestId, 'AUTH_REQUIRED', 'No email available. Please sign in again.');
    }

    const result = findMemberByEmail(resolvedEmail);
    if (!result) {
      console.log('[mmr] getOrCreateMemberProfile member not found for', resolvedEmail);
      return jsonError(req.requestId, 'NOT_FOUND', 'Member not found. Please sign in again.');
    }

    console.log('[mmr] getOrCreateMemberProfile found member', result.member.memberID);
    let familyMembers: Member[] = [];
    if (result.member.familyID) {
      familyMembers = findMembersByFamilyID(result.member.familyID).map(r => r.member);
    }
    console.log('[mmr] getOrCreateMemberProfile family members:', familyMembers.length);
    return jsonOk(req.requestId, { member: result.member, familyMembers });
  } catch (e: any) {
    console.error('[mmr] getOrCreateMemberProfile error', String(e));
    return jsonError(req.requestId, 'INTERNAL_ERROR', String(e));
  }
}

function updateMemberProfile(jsonRequest: string): string {
  const req = JSON.parse(jsonRequest) as ApiRequest<UpdateProfilePayload>;
  const { payload } = req;
  try {
    console.log('[mmr][updateMemberProfile] memberID:', payload.memberID);
    const result = findMemberByID(payload.memberID);
    if (!result) return jsonError(req.requestId, 'NOT_FOUND', 'Member not found.');

    const now = new Date().toISOString();
    const updates: Record<string, any> = {
      LAST_UPDATED: now,
    };
    if (payload.firstName   !== undefined) updates['FIRST_NAME']   = payload.firstName.trim();
    if (payload.lastName    !== undefined) updates['LAST_NAME']    = payload.lastName.trim();
    if (payload.phoneNumber !== undefined) updates['PHONE_NUMBER'] = payload.phoneNumber.trim();
    if (payload.wechatID    !== undefined) updates['WECHAT_ID']    = payload.wechatID.trim();
    if (payload.district    !== undefined) updates['DISTRICT']     = payload.district.trim();
    if (payload.joinYear    !== undefined) updates['JOIN_YEAR']    = payload.joinYear.trim();
    // NOTE: Type is intentionally excluded. Membership type changes
    // (Individual ↔ Family) are handled exclusively via upgrade.ts.

    console.log('[mmr][updateMemberProfile] updating fields:', Object.keys(updates));
    logMainTableRow(payload.memberID);
    updateMemberRow(result.rowIndex, updates);
    auditLog('PROFILE_UPDATE', { memberID: payload.memberID, state: payload });

    const updated = findMemberByID(payload.memberID);
    console.log('[mmr][updateMemberProfile] update complete for:', payload.memberID);
    return jsonOk(req.requestId, { member: updated?.member });
  } catch (e: any) {
    console.error('[mmr][updateMemberProfile] error:', String(e));
    return jsonError(req.requestId, 'INTERNAL_ERROR', String(e));
  }
}

// Signup is CLOSED here: this app picked MemberIDs from the Sheet without checking
// MySQL, so the same ID could go to two people. New members join on the webapp.
// Kept as an endpoint because pages opened before the change still call it; they
// show errorMessage as plain text, so it carries both languages and the URL.
function createNewMember(jsonRequest: string): string {
  const req = JSON.parse(jsonRequest) as ApiRequest<{ email?: string; sessionID?: string }>;
  const { payload } = req;
  try {
    const email = (payload.email || '').trim().toLowerCase();

    const existing = email ? findMemberByEmail(email) : null;
    if (existing) {
      return jsonOk(req.requestId, { member: existing.member, alreadyExisted: true });
    }

    console.log('[mmr][createNewMember] signup closed, sending to webapp:', email);
    auditLog('SIGNUP_REDIRECTED', { email, sessionID: payload.sessionID });

    const joinUrl = `${WEBAPP_URL}/join`;
    return jsonError(req.requestId, 'SIGNUP_MOVED',
      `New member signup has moved. Please join at ${joinUrl} — nothing was saved here. ` +
      `新会员注册已迁移，请前往 ${joinUrl} 注册。此页面未保存任何信息。`);
  } catch (e: any) {
    console.error('[mmr][createNewMember] error:', String(e));
    return jsonError(req.requestId, 'INTERNAL_ERROR', String(e));
  }
}

function getMemberPaymentHistory(jsonRequest: string): string {
  const req = JSON.parse(jsonRequest) as ApiRequest<{ email: string; sessionID: string }>;
  const payload = req.payload;
  try {
    const email = payload.email.trim().toLowerCase();
    console.log('[mmr][getMemberPaymentHistory] fetching for email:', email, '| sessionID:', payload.sessionID);

    // 1. Resolve member
    const found = findMemberByEmail(email);
    if (!found) {
      console.log('[mmr][getMemberPaymentHistory] member not found for email:', email);
      return jsonError(req.requestId, 'MEMBER_NOT_FOUND', 'Member not found.');
    }
    const member = found.member;
    const memberID = member.memberID;
    console.log('[mmr][getMemberPaymentHistory] found member:', memberID, '| status:', member.status, '| expiration:', member.expiration);

    // 2. Expand to family scope: self + anyone sharing the same FamilyID
    let allMemberIDs: string[] = [memberID];
    if (member.familyID) {
      const familyMembers = getMembersByFamilyID(member.familyID);
      const familyIDs = familyMembers
        .map(m => m.memberID)
        .filter(id => id !== memberID);
      allMemberIDs = [memberID, ...familyIDs];
      console.log('[mmr][getMemberPaymentHistory] family scope expanded:', allMemberIDs.join(','));
    }

    // 3. Gather data across entire family scope
    const payments = allMemberIDs.flatMap(id => getPaymentHistoryByMemberID(id));
    const events   = allMemberIDs.flatMap(id => getWebAppEventsByMemberID(id));

    console.log('[mmr][getMemberPaymentHistory] found', payments.length, 'payments and', events.length, 'events');
    console.log('[mmr][getMemberPaymentHistory] payment details:', payments.map(p => ({ intent: p.paymentIntent, amount: p.amount, date: p.paymentDate })).join(' | '));

    // Find pending payment events
    // Include: dues_payment, family_switch, family_upgrade, AND PaymentProof (payment screenshot awaiting review)
    const PAYMENT_TYPES = ['dues_payment', 'family_switch', 'family_upgrade', 'PaymentProof'];
    const pendingPayments = events.filter(e => PAYMENT_TYPES.includes(e.eventType) && e.status === 'Pending');
    console.log('[mmr][getMemberPaymentHistory] event summary - total:', events.length, '| pending payments:', pendingPayments.length);
    if (pendingPayments.length > 0) {
      console.log('[mmr][getMemberPaymentHistory] pending payment details:', pendingPayments.map(p => ({
        eventType: p.eventType,
        status: p.status,
        timestamp: p.timestamp,
        amount: p.amount
      })).join(' | '));
    }

    auditLog('PAYMENTHISTORY_VIEW', {
      sessionID: payload.sessionID,
      memberID: memberID,
      state: {
        paymentCount: payments.length,
        eventCount: events.length,
        pendingPaymentCount: pendingPayments.length,
        memberStatus: member.status,
        expiration: member.expiration
      }
    });

    // Return memberID so frontend knows who "self" is (to label family entries)
    // Also return pending count so frontend can show correct status without re-filtering
    return jsonOk(req.requestId, { memberID, payments, events, pendingPaymentCount: pendingPayments.length });
  } catch (e: any) {
    console.error('[mmr][getMemberPaymentHistory] error:', String(e));
    auditLog('PAYMENTHISTORY_ERROR', {
      sessionID: payload.sessionID,
      errorMessage: String(e)
    });
    return jsonError(req.requestId, 'INTERNAL_ERROR', String(e));
  }
}

function testMemberHistory() {
   console.log(getMemberPaymentHistory(JSON.stringify({'payload':{'email':'cathylin@gmail.com'}}))); 
}

(globalThis as any).getOrCreateMemberProfile  = getOrCreateMemberProfile;
(globalThis as any).updateMemberProfile       = updateMemberProfile;
(globalThis as any).getMemberPaymentHistory   = getMemberPaymentHistory;
(globalThis as any).createNewMember            = createNewMember;            // ← 