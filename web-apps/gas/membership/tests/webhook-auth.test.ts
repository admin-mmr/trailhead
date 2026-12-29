// ============================================================
// webhook-auth.test.ts — doPost must reject requests without the shared secret
// ============================================================

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

require('../src/types');
require('../src/ui');
require('../src/config');
require('../src/sheets');
require('../src/logger');
require('../src/webhook_auth');
require('../src/email_hook');
require('../src/webhook');

declare function doPost(e: any): any;
declare function __seedSheet(name: string, rows: any[][]): void;
declare function __getSheet(name: string): any[][];

const SECRET = 'correct-horse-battery-staple';
const SRC = path.join(__dirname, '../src');
const source = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

let props: Record<string, string>;
const sendEmail = jest.fn();
let logged: string[];

beforeEach(() => {
  props = { WEBHOOK_SECRET: SECRET };
  sendEmail.mockReset();
  logged = [];
  for (const level of ['log', 'warn', 'error'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: any[]) => {
      logged.push(args.map(String).join(' '));
    });
  }
  const g = global as any;
  g.PropertiesService = {
    getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null }),
  };
  g.Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    // Apps Script returns signed bytes.
    computeDigest: (_alg: string, s: string) =>
      Array.from(new Int8Array(crypto.createHash('sha256').update(s, 'utf8').digest())),
  };
  g.ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: (text: string) => ({ setMimeType: () => ({ text }) }),
  };
  g.GmailApp = { sendEmail };
  __seedSheet('Payment-History', [['PaymentID']]);
});

afterEach(() => jest.restoreAllMocks());

const postRaw = (contents: string) => JSON.parse(doPost({ postData: { contents } }).text);
const post = (body: Record<string, any>) => postRaw(JSON.stringify(body));

const EMAIL = { action: 'email_send', to: 'a@example.com', subject: 's', html_content: '<p>h</p>' };
const PAYMENT = { action: 'payment_created', paymentId: 'P1', memberId: 'A0001' };

// Read from the dispatcher, so an action added later is covered too.
const ACTIONS = [...source('webhook.ts').matchAll(/case '(\w+)':/g)].map(m => m[1]);

describe('enforcing (the default)', () => {
  it('finds the actions in the dispatcher', () => {
    expect(ACTIONS).toEqual(expect.arrayContaining(['get_members', 'write_range', 'update_payments', 'email_send']));
  });

  it.each([...ACTIONS, 'no_such_action'])('rejects %s without a secret', action => {
    expect(post({ action })).toEqual({ ok: false, error: 'unauthorized' });
  });

  it.each([
    ['wrong', 'nope'],
    ['a prefix of the real one', SECRET.slice(0, -1)],
    ['empty', ''],
    ['not a string', { a: 1 }],
    ['an array holding the real one', [SECRET]],
  ])('rejects a secret that is %s, with no side effects', (_label, secret) => {
    expect(post({ ...EMAIL, secret })).toEqual({ ok: false, error: 'unauthorized' });
    expect(post({ ...PAYMENT, secret })).toEqual({ ok: false, error: 'unauthorized' });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(__getSheet('Payment-History')).toHaveLength(1);
  });

  it('sends email and writes rows with the right secret', () => {
    expect(post({ ...EMAIL, secret: SECRET })).toMatchObject({ ok: true, status: 'sent' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(post({ ...PAYMENT, secret: SECRET })).toEqual({ ok: true, paymentId: 'P1' });
    expect(__getSheet('Payment-History')).toHaveLength(2);
  });

  it('ignores whitespace pasted around either copy', () => {
    props.WEBHOOK_SECRET = `${SECRET}\n`;
    expect(post({ ...PAYMENT, secret: ` ${SECRET}` }).ok).toBe(true);
  });

  it.each([undefined, '', '   '])('rejects everything when the property is %p', value => {
    if (value === undefined) delete props.WEBHOOK_SECRET;
    else props.WEBHOOK_SECRET = value;
    expect(post({ ...PAYMENT, secret: value ?? '' }).error).toBe('unauthorized');
    expect(post(PAYMENT).error).toBe('unauthorized');
  });

  it('an unknown mode still enforces', () => {
    props.WEBHOOK_SECRET_MODE = 'reprot';
    expect(post(PAYMENT).error).toBe('unauthorized');
  });
});

describe('report mode (rollout and rollback)', () => {
  beforeEach(() => { props.WEBHOOK_SECRET_MODE = 'report'; });

  it.each([
    ['no secret', {}, 'no secret sent'],
    ['a wrong secret', { secret: 'nope' }, 'wrong secret'],
  ])('lets %s through and logs it', (_label, extra, reason) => {
    expect(post({ ...PAYMENT, ...extra }).ok).toBe(true);
    expect(logged.join('\n')).toContain(`WOULD REJECT action="payment_created": ${reason}`);
  });

  it('logs good requests as OK, so every caller can be confirmed', () => {
    post({ ...PAYMENT, secret: SECRET });
    expect(logged.join('\n')).toContain('[webhook-auth] OK action="payment_created"');
  });

  it('works before the secret exists', () => {
    delete props.WEBHOOK_SECRET;
    expect(post(PAYMENT).ok).toBe(true);
  });
});

describe('the secret stays out of logs and responses', () => {
  it.each(['report', ''])('mode %p', mode => {
    props.WEBHOOK_SECRET_MODE = mode;
    const responses = [
      post({ secret: SECRET, ...PAYMENT }),
      post({ secret: SECRET, ...EMAIL }),
      post({ secret: SECRET, action: 'no_such_action' }),
      postRaw(`{"secret":"${SECRET}", oops`),
    ];
    expect(responses[3]).toEqual({ ok: false, error: 'Invalid JSON body' });
    expect(JSON.stringify(responses) + logged.join('\n')).not.toContain(SECRET);
    expect(JSON.stringify(__getSheet('Payment-History'))).not.toContain(SECRET);
  });

  it('rejects a JSON null body cleanly', () => {
    expect(postRaw('null')).toEqual({ ok: false, error: 'Invalid JSON body' });
  });
});

// A trailing "_" makes a function private in Apps Script.
describe('doPost is the only way to reach the handlers', () => {
  it('every function doPost dispatches to is private', () => {
    const handlers = [...source('webhook.ts').matchAll(/return (\w+)\(payload\)/g)].map(m => m[1]);
    expect(handlers).toHaveLength(ACTIONS.length);
    expect(handlers.filter(h => !h.endsWith('_'))).toEqual([]);
  });

  it('every function in webhook_auth.ts is private', () => {
    const names = [...source('webhook_auth.ts').matchAll(/^function (\w+)/gm)].map(m => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter(n => !n.endsWith('_'))).toEqual([]);
  });
});
