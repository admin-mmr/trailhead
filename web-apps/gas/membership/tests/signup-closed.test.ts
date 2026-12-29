// ============================================================
// signup-closed.test.ts — no page may offer signup in this app;
// new members are sent to the webapp, which owns MemberID numbering.
// ============================================================

import * as fs from 'fs';
import * as path from 'path';

require('../src/types');
require('../src/config');
require('../src/ui');

declare function doGet(e: any): any;

const FRONTEND = path.join(__dirname, '../frontend');
const SRC = path.join(__dirname, '../src');
const page = (name: string) => fs.readFileSync(path.join(FRONTEND, `page_${name}.html`), 'utf8');

// Serve the real page files through doGet and capture the HTML it outputs.
function serve(name: string): string {
  const svc = (global as any).HtmlService;
  let html = '';
  (global as any).HtmlService = {
    ...svc,
    createHtmlOutputFromFile: (file: string) => ({
      getContent: () => fs.readFileSync(path.join(FRONTEND, `${file}.html`), 'utf8'),
    }),
    createHtmlOutput: (content: string) => {
      html = content;
      return { setTitle: () => ({ setXFrameOptionsMode: () => ({}) }) };
    },
  };
  try {
    doGet({ parameter: { page: name } });
  } finally {
    (global as any).HtmlService = svc;
  }
  return html;
}

describe('signup is closed', () => {
  it('no page calls createNewMember', () => {
    for (const f of fs.readdirSync(FRONTEND).filter(n => n.endsWith('.html'))) {
      expect(fs.readFileSync(path.join(FRONTEND, f), 'utf8')).not.toMatch(/createNewMember/);
    }
  });

  it('the Sheet-based MemberID generator is gone', () => {
    for (const f of fs.readdirSync(SRC)) {
      expect(fs.readFileSync(path.join(SRC, f), 'utf8')).not.toMatch(/generateMemberID/);
    }
  });

  it.each(['newmember', 'login'])('%s page links to the webapp join page, in both languages', name => {
    const html = serve(name);
    expect(html).toContain('href="https://my.mmrunners.org/join" target="_top"');
    expect(html).toMatch(/signup has moved/i);
    expect(html).toContain('注册已迁移');
    expect(html).not.toContain('__WEBAPP_URL__');
  });

  it('family page sends new family members to the webapp portal', () => {
    const html = serve('family');
    expect(html).toContain("const webappUrl = 'https://my.mmrunners.org';");
    expect(html).toContain('href="${webappUrl}/portal"');
  });

  it('login page keeps the existing-member sign-in calls', () => {
    const html = page('login');
    for (const fn of ['lookupEmail', 'requestEmailOtp', 'verifyEmailOtp']) {
      expect(html).toContain(`callApi('${fn}'`);
    }
  });
});
