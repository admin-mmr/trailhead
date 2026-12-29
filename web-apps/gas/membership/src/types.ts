// ============================================================
// Core domain types
// ============================================================

interface Member {
  memberID: string;          // Axxxx
  status: 'active' | 'inactive' | 'pending_upgrade';
  created: string;
  expiration: string;
  email: string;
  firstName: string;
  lastName: string;
  type: 'Individual' | 'Family';
  familyID: string;          // Bxxx or blank
  gender: string;
  wechatID: string;
  district: string;
  info: string;
  lastUpdated: string;
  membershipFeePaid: string;
  paymentDate: string;
  paymentTransaction: string;
  // New columns
  joinYear: string;
  phoneNumber: string;
  lastLogin: string;         // renamed from lastLoginDate
  notes: string;
}

// PaymentIntent describes the financial transaction type
type PaymentIntent = 'Individual Membership' | 'Family Membership' | 'Family Upgrade';

// EventType aligns with the action that triggered the event
type EventType =
  | 'dues_payment'          // Regular dues submission (Individual or Family)
  | 'family_switch'         // Individual switching to Family (full dues, triggered by initiateSwitch)
  | 'family_upgrade'        // Individual upgrading to Family mid-cycle (delta, triggered by initiateUpgrade)
  | 'membership_application'// New member application
  | 'admin_request';        // Admin-initiated event

interface WebAppEvent {
  eventID: string;
  eventType: EventType | string;
  timestamp: string;
  expiresAt: string;         // Timestamp + PaymentProofReviewDays; after this, event auto-expires
  memberID: string;
  email: string;
  paymentIntent: PaymentIntent;
  amount: number;
  paymentMethod: string;
  payerName: string;
  memoField: string;
  last4Digits: string;
  familyMemberEmails: string;
  status: 'Pending' | 'Matched' | 'Approved' | 'Rejected' | 'Expired' | 'Error';
  matchedMessageId: string;
  matchedTransactionNumber: string;
  adminApprover: string;
  approvalDate: string;
  notes: string;
  // Payment-proof fields (populated when user attaches a proof to this event)
  paymentDate?: string;
  screenshotFileId?: string;
  gdriveFilePath?: string;
  ocrText?: string;
  ocrTimestamp?: string;
}

interface PaymentRecord {
  paymentID: string;
  eventID: string;
  memberID: string;
  paymentDate: string;
  amount: number;
  paymentIntent: string;
  paymentMethod: string;
  payerName: string;
  memoField: string;
  last4Digits: string;
  transactionReference: string;
  periodStart: string;
  periodEnd: string;
  processedBy: string;
  processedDate: string;
  source: string;
  notes: string;
}

interface ActivityLogEntry {
  logID: string;
  timestamp: string;
  sessionID: string;
  memberID: string;
  email: string;
  eventID: string;
  action: string;
  state: string;
  errorCode: string;
  errorMessage: string;
}

interface ConfigMap {
  [key: string]: string;
}

interface FetchGmailRow {
  timestamp: string;
  sender: string;
  amount: number;
  memo: string;
  transactionDate: string;
  transactionNumber: string;
  messageId: string;
  subject: string;
  originalMemo: string;
  notes: string;
  processedTime: string | null;
  source: string;
  paymentID: string;
  rowIndex: number;
}

// ============================================================
// API envelope types
// ============================================================

interface ApiRequest<TPayload> {
  requestId: string;
  actorEmail?: string;
  payload: TPayload;
}

interface ApiResponseSuccess<TPayload> {
  ok: true;
  requestId: string;
  payload: TPayload;
}

interface ApiResponseError {
  ok: false;
  requestId: string;
  errorCode: string;
  errorMessage: string;
}

// ============================================================
// Payload types
// ============================================================

interface ApproveDuesPayload {
  eventID: string;
  adminEmail: string;
  notes?: string;
}

