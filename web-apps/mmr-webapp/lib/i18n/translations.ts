export type Lang = 'en' | 'zh'

export const translations = {
  // ─── Nav ────────────────────────────────────────────────────
  'nav.home':       { en: 'Home',       zh: '首页' },
  'nav.events':     { en: 'Events',     zh: '活动' },
  'nav.blog':       { en: 'News',       zh: '新闻' },
  'nav.join':       { en: 'Join',       zh: '加入' },
  'nav.portal':     { en: 'My Portal',  zh: '会员中心' },
  'nav.login':      { en: 'Login',      zh: '登录' },
  'nav.logout':     { en: 'Logout',     zh: '退出' },
  'nav.donate':     { en: 'Donate',     zh: '捐赠' },
  'nav.hof':        { en: 'Hall of Fame', zh: '荣誉殿堂' },
  'nav.lookup':     { en: 'Find my ID', zh: '查会员号' },
  'nav.strength':   { en: 'Strength', zh: '力量训练' },
  'nav.admin':      { en: 'Admin',      zh: '管理' },

  // ─── Hero ───────────────────────────────────────────────────
  'hero.title':     { en: 'Misty Mountain Runners', zh: '岚山跑团' },
  'hero.subtitle':  {
    en: 'New York\'s premier Chinese-American running community',
    zh: '纽约华人跑步社区',
  },
  'hero.cta.join':  { en: 'Join the Club',   zh: '加入跑团' },
  'hero.cta.events':{ en: 'View Events',     zh: '查看活动' },

  // ─── Stats ─────────────────────────────────────────────────
  'stats.members':  { en: '400+ Members',    zh: '400+ 会员' },
  'stats.runs':     { en: '12 Runs/Month',   zh: '每月12次' },
  'stats.team':     { en: 'NYRR Team',       zh: 'NYRR 队伍' },
  'stats.nonprofit':{ en: '501(c)(3)',        zh: '非盈利' },

  // ─── Events ─────────────────────────────────────────────────
  'events.title':   { en: 'Upcoming Events', zh: '近期活动' },
  'events.empty':   { en: 'No upcoming events.', zh: '暂无活动。' },
  'events.register':{ en: 'Register',        zh: '报名' },
  'events.details': { en: 'Details',         zh: '详情' },

  // ─── Join / Membership ──────────────────────────────────────
  'join.title':        { en: 'Become a Member', zh: '成为会员' },
  'join.individual':   { en: 'Individual',      zh: '个人会员' },
  'join.family':       { en: 'Family',          zh: '家庭会员' },
  'join.price.ind':    { en: '$30 / year',      zh: '$30 / 年' },
  'join.price.fam':    { en: '$50 / year',      zh: '$50 / 年' },
  'join.cta':          { en: 'Join Now',         zh: '立即加入' },
  'join.benefit1':     { en: 'Official MMR membership ID', zh: '官方会员编号' },
  'join.benefit2':     { en: 'NYRR club team eligibility', zh: 'NYRR 队伍资格' },
  'join.benefit3':     { en: 'Member-only group runs',     zh: '专属集体跑步' },
  'join.benefit4':     { en: 'Race gear discounts',        zh: '装备折扣' },

  // ─── Auth ────────────────────────────────────────────────────
  'auth.email.label':  { en: 'Email address',  zh: '邮箱地址' },
  'auth.email.ph':     { en: 'you@example.com',zh: '你的邮箱' },


  // ─── Portal ──────────────────────────────────────────────────
  'portal.dashboard':  { en: 'Dashboard',    zh: '概览' },
  'portal.nyrr':       { en: 'NYRR Results', zh: '比赛成绩' },
  'portal.events':     { en: 'Events',       zh: '活动' },
  'portal.profile':    { en: 'Profile',      zh: '个人信息' },

  // ─── Blog ────────────────────────────────────────────────────
  'blog.title':        { en: 'News & Stories', zh: '新闻与故事' },
  'blog.readmore':     { en: 'Read more',       zh: '查看更多' },

  // ─── Editor ──────────────────────────────────────────────────
  'editor.title':      { en: 'Content Editor',  zh: '内容编辑' },
  'editor.publish':    { en: 'Publish',          zh: '发布' },
  'editor.preview':    { en: 'Preview',          zh: '预览' },
  'editor.add.block':  { en: 'Add block',        zh: '添加内容块' },

  // ─── Admin NYRR Dashboard ─────────────────────────────────────
  'nyrr.title':            { en: 'NYRR Dashboard',        zh: 'NYRR 管理面板' },
  'nyrr.overview':         { en: 'Overview',              zh: '概览' },
  'nyrr.events':           { en: 'Events',                zh: '赛事' },
  'nyrr.matchReview':      { en: 'Match Review',          zh: '匹配审核' },
  'nyrr.totalEvents':      { en: 'Total Events',          zh: '赛事总数' },
  'nyrr.upcomingEvents':   { en: 'Upcoming Events',       zh: '即将举行' },
  'nyrr.totalRunners':     { en: 'MMR Runners',           zh: 'MMR 跑者' },
  'nyrr.unmatchedQueue':   { en: 'Unmatched Queue',       zh: '待匹配队列' },
  'nyrr.processingStatus': { en: 'Processing Status',     zh: '处理状态' },
  'nyrr.recentEvents':     { en: 'Recent Events',         zh: '近期赛事' },
  'nyrr.syncHistory':      { en: 'Sync History',          zh: '同步记录' },
  'nyrr.eventName':        { en: 'Event',                 zh: '赛事名称' },
  'nyrr.date':             { en: 'Date',                  zh: '日期' },
  'nyrr.distance':         { en: 'Distance',              zh: '距离' },
  'nyrr.status':           { en: 'Status',                zh: '状态' },
  'nyrr.mmrCount':         { en: 'MMR',                   zh: 'MMR' },
  'nyrr.matched':          { en: 'Matched',               zh: '已匹配' },
  'nyrr.matchPct':         { en: 'Match %',               zh: '匹配率' },
  'nyrr.runner':           { en: 'Runner',                zh: '跑者' },
  'nyrr.bib':              { en: 'Bib',                   zh: '号码布' },
  'nyrr.age':              { en: 'Age',                   zh: '年龄' },
  'nyrr.gender':           { en: 'Gender',                zh: '性别' },
  'nyrr.time':             { en: 'Time',                  zh: '成绩' },
  'nyrr.place':            { en: 'Place',                 zh: '名次' },
  'nyrr.team':             { en: 'Team',                  zh: '队伍' },
  'nyrr.matchStatus':      { en: 'Match Status',          zh: '匹配状态' },
  'nyrr.member':           { en: 'Member',                zh: '会员' },
  'nyrr.all':              { en: 'All',                   zh: '全部' },
  'nyrr.mmrOnly':          { en: 'MMR Only',              zh: '仅MMR' },
  'nyrr.unmatched':        { en: 'Unmatched',             zh: '未匹配' },
  'nyrr.notMember':        { en: 'Not Member',            zh: '非会员' },
  'nyrr.confirmMatch':     { en: 'Confirm Match',         zh: '确认匹配' },
  'nyrr.markNotMember':    { en: 'Not a Member',          zh: '非会员' },
  'nyrr.skip':             { en: 'Skip',                  zh: '跳过' },
  'nyrr.candidates':       { en: 'Member Candidates',     zh: '候选会员' },
  'nyrr.selectRunner':     { en: 'Select a runner to find matches', zh: '选择跑者以查找匹配' },
  'nyrr.noCandidates':     { en: 'No matching candidates found',    zh: '未找到匹配候选人' },
  'nyrr.raceHistory':      { en: 'Race History',          zh: '比赛记录' },
  'nyrr.nyrrName':         { en: 'NYRR Name',             zh: 'NYRR 姓名' },
  'nyrr.yearBorn':         { en: 'Year Born',             zh: '出生年份' },
  'nyrr.yearBornGuess':    { en: 'Year Born (est.)',      zh: '出生年份(估)' },
  'nyrr.unlinkMatch':      { en: 'Unlink Match',          zh: '取消匹配' },
  'nyrr.editName':         { en: 'Edit NYRR Name',        zh: '编辑NYRR姓名' },
  'nyrr.noResults':        { en: 'No results found.',     zh: '暂无结果。' },
  'nyrr.viewEvent':        { en: 'View Event',            zh: '查看赛事' },
  'nyrr.viewMember':       { en: 'View Member',           zh: '查看会员' },
  'nyrr.location':         { en: 'Location',              zh: '地点' },
  'nyrr.totalRunnerCount': { en: 'Total Runners',         zh: '总跑者数' },
  'nyrr.pending':          { en: 'Pending',               zh: '待处理' },
  'nyrr.completed':        { en: 'Completed',             zh: '已完成' },
  'nyrr.error':            { en: 'Error',                 zh: '错误' },
  'nyrr.inProgress':       { en: 'In Progress',           zh: '处理中' },

  // ─── Event calendar (P1L) ─────────────────────────────────────
  'cal.title':          { en: 'Race Calendar',      zh: '赛事日历' },
  'cal.subtitle':       { en: 'Upcoming NYRR races — tell your teammates if you\'re running or volunteering.',
                          zh: '即将到来的 NYRR 赛事 — 告诉队友你是参赛还是志愿服务。' },
  'cal.viewMonth':      { en: 'Month',              zh: '月历' },
  'cal.viewList':       { en: 'List',               zh: '列表' },
  'cal.today':          { en: 'Today',              zh: '今天' },
  'cal.prevMonth':      { en: 'Previous month',     zh: '上个月' },
  'cal.nextMonth':      { en: 'Next month',         zh: '下个月' },
  'cal.virtual':        { en: 'Virtual',            zh: '线上' },
  'cal.running':        { en: 'Running',            zh: '参赛' },
  'cal.volunteering':   { en: 'Volunteering',       zh: '志愿服务' },
  'cal.interested':     { en: 'Interested',         zh: '感兴趣' },
  'cal.notGoing':       { en: 'Not going',          zh: '不参加' },
  'cal.youreRunning':   { en: 'You\'re running',    zh: '你已报名参赛' },
  'cal.youreVolunteering': { en: 'You\'re volunteering', zh: '你已报名志愿服务' },
  'cal.youreInterested':   { en: 'You\'re interested',   zh: '你感兴趣' },
  'cal.noEvents':       { en: 'No races in this window.', zh: '此时间范围内没有赛事。' },
  'cal.noEventsHint':   { en: 'NYRR publishes its calendar about eight weeks ahead, so later months fill in closer to race day.',
                          zh: 'NYRR 通常只提前约八周公布赛程，之后的月份会在临近比赛时陆续更新。' },
  'cal.lastKnown':      { en: 'Latest race we know about:', zh: '目前已知的最后一场赛事：' },
  'cal.loadFailed':     { en: 'Could not load the calendar.', zh: '无法加载日历。' },
  'cal.retry':          { en: 'Try again',          zh: '重试' },
  'cal.details':        { en: 'Race details',       zh: '赛事详情' },

  // ─── RSVP + roster (P1L session 3) ────────────────────────────
  'rsvp.imRunning':     { en: "I'm running",        zh: '我要参赛' },
  'rsvp.imVolunteering':{ en: "I'm volunteering",   zh: '我要做志愿者' },
  'rsvp.interested':    { en: 'Interested',         zh: '感兴趣' },
  'rsvp.notGoing':      { en: 'Not going',          zh: '不参加' },
  'rsvp.clear':         { en: 'Clear my response',  zh: '清除我的回复' },
  'rsvp.saving':        { en: 'Saving…',            zh: '保存中…' },
  'rsvp.failed':        { en: 'Could not save your response.', zh: '无法保存你的回复。' },
  'rsvp.pastRace':      { en: 'This race has already happened.', zh: '这场比赛已经结束。' },
  'rsvp.notePlaceholder': { en: 'Optional note — pace group, volunteer shift…',
                            zh: '可选备注 — 配速组、志愿者班次…' },
  'rsvp.whosGoing':     { en: "Who's going",        zh: '谁会参加' },
  'rsvp.showRoster':    { en: "See who's going",    zh: '查看参加人员' },
  'rsvp.hideRoster':    { en: 'Hide',               zh: '收起' },
  'rsvp.nobodyYet':     { en: 'Nobody has responded yet — be first.', zh: '还没有人回复 — 来当第一个吧。' },
  'rsvp.hiddenOne':     { en: '1 member is counted but chose not to be listed.',
                          zh: '有 1 位会员已计入但选择不公开姓名。' },
  'rsvp.hiddenMany':    { en: 'members are counted but chose not to be listed.',
                          zh: '位会员已计入但选择不公开姓名。' },
  'rsvp.rosterFailed':  { en: 'Could not load the roster.', zh: '无法加载参加人员。' },

  // ─── NYRR results linking (P1L session 5) ─────────────────────
  'link.heading':       { en: 'Find my NYRR results',  zh: '查找我的 NYRR 成绩' },
  'link.intro':         { en: 'We match NYRR finisher records to members by name and age. Enter your details exactly as they appear on NYRR.org, then confirm which results are yours.',
                          zh: '我们通过姓名和年龄将 NYRR 完赛记录与会员匹配。请填写与 NYRR.org 上完全一致的信息，然后确认哪些成绩属于你。' },
  'link.nameLabel':     { en: 'Name in the NYRR system', zh: 'NYRR 系统中的姓名' },
  'link.nameHint':      { en: 'Must match NYRR.org exactly.', zh: '必须与 NYRR.org 完全一致。' },
  'link.yearLabel':     { en: 'Birth year in the NYRR system', zh: 'NYRR 系统中的出生年份' },
  'link.yearHint':      { en: 'Used to tell apart runners who share a name.', zh: '用于区分同名的跑者。' },
  'link.search':        { en: 'Search for my results', zh: '搜索我的成绩' },
  'link.searching':     { en: 'Searching…',           zh: '搜索中…' },
  'link.invalid':       { en: 'Enter your NYRR name and a valid birth year.', zh: '请输入你的 NYRR 姓名和有效的出生年份。' },
  'link.failed':        { en: 'Search failed. Please try again.', zh: '搜索失败，请重试。' },
  'link.noneFound':     { en: 'No matching results found.', zh: '未找到匹配的成绩。' },
  'link.noneHint':      { en: 'Check the spelling against NYRR.org. Results are only loaded for races the club has already imported, so a very recent race may not be available yet.',
                          zh: '请对照 NYRR.org 检查拼写。成绩仅包含跑团已导入的赛事，最近的比赛可能尚未同步。' },
  'link.candidates':    { en: 'Confirm which of these are you', zh: '请确认以下哪些是你' },
  'link.candidatesHint':{ en: 'Only tick races you actually ran — a wrong link is hard to untangle.',
                          zh: '请只勾选你确实参加过的比赛 — 错误的关联很难撤销。' },
  'link.selectAll':     { en: 'Select all',           zh: '全选' },
  'link.clearAll':      { en: 'Clear',                zh: '清除' },
  'link.confirm':       { en: 'Link selected results', zh: '关联所选成绩' },
  'link.confirming':    { en: 'Linking…',             zh: '关联中…' },
  'link.confirmFailed': { en: 'Could not link those results.', zh: '无法关联这些成绩。' },
  'link.linkedCount':   { en: 'results linked.',      zh: '条成绩已关联。' },
  'link.startOver':     { en: 'Search again',         zh: '重新搜索' },
  'link.age':           { en: 'age',                  zh: '年龄' },

  // ─── NYRR "find me in one race" ───────────────────────────────
  'race.tabRace':       { en: 'Find me in one race',  zh: '在某场比赛中查找我' },
  'race.tabAll':        { en: 'Search all races by name', zh: '按姓名搜索所有比赛' },
  'race.heading':       { en: 'Find me in a race',    zh: '在比赛中找到我' },
  'race.intro':         { en: 'Pick one NYRR race you ran, then enter your bib number — or your name and age on race day. We\'ll tell you if we find you.',
                          zh: '选择一场你参加过的 NYRR 比赛，然后输入你的号码布号码，或比赛当天的姓名和年龄。我们会告诉你是否找到。' },
  'race.eventLabel':    { en: 'Race',                 zh: '比赛' },
  'race.eventPlaceholder': { en: 'Choose a race…',    zh: '选择比赛…' },
  'race.teamOnly':      { en: 'For this race we only have runners registered under team MMR.',
                          zh: '这场比赛我们只有以 MMR 团队名义报名的跑者数据。' },
  'race.byBib':         { en: 'Bib number',           zh: '号码布' },
  'race.byName':        { en: 'Name & age',           zh: '姓名和年龄' },
  'race.bibLabel':      { en: 'Your bib number',      zh: '你的号码布号码' },
  'race.ageLabel':      { en: 'Age on race day',      zh: '比赛当天年龄' },
  'race.invalidBib':    { en: 'Enter your bib number.', zh: '请输入你的号码布号码。' },
  'race.invalidName':   { en: 'Enter your name and your age on race day.', zh: '请输入你的姓名和比赛当天的年龄。' },
  'race.search':        { en: 'Find me',              zh: '查找' },
  'race.found':         { en: 'We found you!',        zh: '找到你了！' },
  'race.runner':        { en: 'Runner',               zh: '跑者' },
  'race.race':          { en: 'Race',                 zh: '比赛' },
  'race.bib':           { en: 'Bib',                  zh: '号码布' },
  'race.time':          { en: 'Finish time',          zh: '完赛时间' },
  'race.thatsMe':       { en: 'That\'s me — link it', zh: '是我 — 关联' },
  'race.notMe':         { en: 'Not me',               zh: '不是我' },
  'race.notFound':      { en: 'No match found in this race.', zh: '在这场比赛中未找到匹配。' },
  'race.notFoundHint':  { en: 'Double-check the bib, or try your name exactly as on NYRR.org.',
                          zh: '请核对号码布，或输入与 NYRR.org 完全一致的姓名。' },
  'race.ambiguous':     { en: 'More than one runner matches.', zh: '有多位跑者匹配。' },
  'race.ambiguousHint': { en: 'Search by your bib number instead.', zh: '请改用号码布号码查找。' },
  'race.taken':         { en: 'This result is already linked to another member.', zh: '此成绩已关联到其他会员。' },
  'race.takenHint':     { en: 'If it is yours, please contact a club admin.', zh: '如果这是你的成绩，请联系跑团管理员。' },
  'race.linkedOne':     { en: 'Linked! Your result is now on your profile.', zh: '已关联！该成绩已加入你的档案。' },
  'race.othersTitle':   { en: 'We also found these races — are they you?', zh: '我们还找到了这些比赛 — 是你吗？' },
  'race.skip':          { en: 'Skip for now',         zh: '暂时跳过' },

  // ─── Roster privacy (profile) ─────────────────────────────────
  'privacy.heading':    { en: 'Roster Privacy',     zh: '名单隐私' },
  'privacy.showMe':     { en: 'Show my name on event rosters', zh: '在赛事名单中显示我的姓名' },
  'privacy.explain':    { en: 'When on, teammates can see that you\'re running or volunteering. When off, you still count toward the totals but your name is not listed.',
                          zh: '开启后，队友可以看到你参赛或做志愿者。关闭后，你仍计入总数，但不显示姓名。' },

  // ─── Common ───────────────────────────────────────────────────
  'common.loading':    { en: 'Loading…',         zh: '加载中…' },
  'common.save':       { en: 'Save',             zh: '保存' },
  'common.cancel':     { en: 'Cancel',           zh: '取消' },
  'common.edit':       { en: 'Edit',             zh: '编辑' },
  'common.delete':     { en: 'Delete',           zh: '删除' },
  'common.back':       { en: 'Back',             zh: '返回' },
  'common.submit':     { en: 'Submit',           zh: '提交' },
  'common.success':    { en: 'Success!',         zh: '成功！' },
  'common.error':      { en: 'Something went wrong.', zh: '出现错误。' },
} as const

export type TranslationKey = keyof typeof translations

export function t(key: TranslationKey, lang: Lang): string {
  return translations[key][lang]
}

/**
 * Both languages for one key, for the bilingual inline nav.
 *
 * Peer club newbeerunning.org shows "Home 主页" stacked inline rather than
 * hiding one language behind a toggle — so a member who reads either language
 * never has to find a control before they can read the menu. The language
 * toggle still exists and still controls body copy; the nav just stops
 * depending on it.
 */
export function pair(key: TranslationKey): { en: string; zh: string } {
  return translations[key]
}
