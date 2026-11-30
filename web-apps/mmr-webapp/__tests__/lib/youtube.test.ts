import { parseYouTubeUrl, youTubeEmbedUrl, formatStart } from '@/lib/youtube'
import { CORE_EXERCISES, OPTIONAL_EXERCISES } from '@/app/(public)/strength-training/exercises'

describe('parseYouTubeUrl', () => {
  it('parses watch URLs with and without a start time', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=VPhhE6bBzZE'))
      .toEqual({ id: 'VPhhE6bBzZE', start: 0, isShort: false })
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=HVp9ku40t2w&t=313s'))
      .toEqual({ id: 'HVp9ku40t2w', start: 313, isShort: false })
  })

  it('parses shorts as vertical', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/shorts/5paDavNMjGM'))
      .toEqual({ id: '5paDavNMjGM', start: 0, isShort: true })
  })

  it('parses youtu.be and h/m/s start formats', () => {
    expect(parseYouTubeUrl('https://youtu.be/zdGjwa-WMvo?t=2m8s'))
      .toEqual({ id: 'zdGjwa-WMvo', start: 128, isShort: false })
    expect(parseYouTubeUrl('https://youtu.be/zdGjwa-WMvo?t=1h0m5s')?.start).toBe(3605)
    expect(parseYouTubeUrl('https://youtu.be/zdGjwa-WMvo?t=garbage')?.start).toBe(0)
  })

  it('rejects other hosts, bad ids and non-http schemes', () => {
    expect(parseYouTubeUrl('https://evil.example/watch?v=VPhhE6bBzZE')).toBeNull()
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=short')).toBeNull()
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=VPhhE6bBzZE"><x')).toBeNull()
    expect(parseYouTubeUrl('javascript:alert(1)')).toBeNull()
    expect(parseYouTubeUrl('not a url')).toBeNull()
  })

  it('recognises every video on the strength training page', () => {
    const urls = [...CORE_EXERCISES, ...OPTIONAL_EXERCISES].flatMap(e => (e.video ? [e.video] : []))
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) expect(parseYouTubeUrl(url)).not.toBeNull()
  })
})

describe('embed helpers', () => {
  it('builds a privacy-enhanced embed with start and no autoplay', () => {
    const url = youTubeEmbedUrl({ id: 'HVp9ku40t2w', start: 313, isShort: false })
    expect(url).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/HVp9ku40t2w\?/)
    expect(url).not.toContain('autoplay')
    expect(url).toContain('start=313')
    expect(youTubeEmbedUrl({ id: 'VPhhE6bBzZE', start: 0, isShort: false })).not.toContain('start=')
  })

  it('formats start times', () => {
    expect(formatStart(9)).toBe('0:09')
    expect(formatStart(313)).toBe('5:13')
    expect(formatStart(3605)).toBe('1:00:05')
  })
})
