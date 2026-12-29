// ============================================================
// pages-retired.test.ts — the web app serves no pages: every GET gets a
// plain-text notice pointing to the webapp, which also owns signup and
// MemberID numbering.
// ============================================================

import * as fs from 'fs';
import * as path from 'path';

require('../src/types');
require('../src/config');
require('../src/ui');

declare function doGet(e?: any): any;

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const sources = fs.readdirSync(SRC).map(f => fs.readFileSync(path.join(SRC, f), 'utf8'));

const saved = {
  HtmlService: (global as any).HtmlService,
  ContentService: (global as any).ContentService,
};
const htmlUsed = jest.fn();

beforeEach(() => {
  htmlUsed.mockClear();
  // Any touch of HtmlService is recorded, even if doGet catches the error.
  (global as any).HtmlService = new Proxy({}, {
    get: (_t, prop) => { htmlUsed(prop); throw new Error('HtmlService must not be used'); },
  });
  (global as any).ContentService = {
    MimeType: { TEXT: 'TEXT', JSON: 'JSON' },
    createTextOutput: (text: string) => {
      const out: any = { text, mimeType: null };
      out.setMimeType = (m: string) => { out.mimeType = m; return out; };
      return out;
    },
  };
});

afterAll(() => { Object.assign(global as any, saved); });

const PAGES = [
  'login', 'dashboard', 'profile', 'family', 'newmember', 'payment_proof',
  'payment', 'payment_history', 'image', 'admin', 'nonsense', '', '<script>x</script>',
];
const requests: Array<[string, any]> = [
  ...PAGES.map((p): [string, any] => [`page=${p}`, { parameter: { page: p, id: 'some-file-id' } }]),
  ['no page', { parameter: {} }],
  ['no parameter object', {}],
  ['no event', undefined],
];

describe('doGet', () => {
  it.each(requests)('answers %s with the plain-text notice, never HtmlService', (_name, e) => {
    const out = doGet(e);
    expect(htmlUsed).not.toHaveBeenCalled();
    expect(out.mimeType).toBe('TEXT');
    expect(out.text).toBe(doGet({ parameter: { page: 'login' } }).text);
  });

  it('gives both links in English and in Chinese', () => {
    const [en, zh] = doGet({ parameter: {} }).text.split('\n\n');
    expect(en).toContain('member portal has moved');
    expect(zh).toContain('已迁移');
    for (const part of [en, zh]) {
      expect(part).toContain('https://my.mmrunners.org/login');
      expect(part).toContain('https://my.mmrunners.org/join');
    }
  });
});

describe('source tree', () => {
  it('never calls HtmlService', () => {
    for (const s of sources) expect(s).not.toMatch(/HtmlService\s*[.[]/);
  });

  it('has no page files, and the build copies none', () => {
    expect(fs.existsSync(path.join(ROOT, 'frontend'))).toBe(false);
    const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    for (const cmd of Object.values(scripts)) expect(cmd).not.toMatch(/html|frontend/);
  });

  it('has no Sheet-based MemberID generator', () => {
    for (const s of sources) expect(s).not.toMatch(/generateMemberID|createNewMember/);
  });
});

export {};
