import type { Agent, Approval, Event, Message, Team } from './types';

const AGENTS: [string, string, Team, string][] = [
  // core: the coordinator and the cross-cutting guardians
  ['mmannxdream', 'MmannXdream', 'core', 'Super agent: routes work to teams, runs the review gate'],
  ['ops-commander', 'Ops Commander', 'core', 'Runs the 6-hourly health check and triages'],
  ['incident-reporter', 'Incident Reporter', 'core', 'Writes incident timelines and post-mortems'],
  ['secrets-guardian', 'Secrets Guardian', 'core', 'Scans for leaked keys and unsafe config'],
  // studio: the 7 content teams
  ['trend-research', 'Trend Research', 'studio', 'Finds rising formats and sounds'],
  ['genre-research', 'Genre Research', 'studio', 'Maps genres, audiences and gaps'],
  ['story-characters', 'Story & Characters', 'studio', 'Writes scripts, hooks and characters'],
  ['video-production', 'Video Production', 'studio', 'Voiceover, edit, subtitles, render'],
  ['thumbnail-design', 'Thumbnail Design', 'studio', 'Designs and tests thumbnails'],
  ['optimization-branding', 'Optimization & Branding', 'studio', 'Titles, captions, brand consistency'],
  ['publishing-performance', 'Publishing & Performance', 'studio', 'Schedules posts and reads results'],
  // tech: the engineering team
  ['api-integrations-engineer', 'API Integrations', 'tech', 'Platform APIs and OAuth flows'],
  ['ci-test-runner', 'CI Test Runner', 'tech', 'Runs tests and reports failures'],
  ['clipping-specialist', 'Clipping Specialist', 'tech', 'Long video to vertical clips'],
  ['code-reviewer', 'Code Reviewer', 'tech', 'Reviews every PR before the owner'],
  ['dependency-auditor', 'Dependency Auditor', 'tech', 'Pins and audits dependencies'],
  ['docs-writer', 'Docs Writer', 'tech', 'Keeps README and guides current'],
  ['llm-integration-engineer', 'LLM Integration', 'tech', 'Prompting and model calls'],
  ['mcp-bridge-engineer', 'MCP Bridge', 'tech', 'MCP server and tools'],
  ['media-engineer', 'Media Engineer', 'tech', 'ffmpeg, codecs and audio'],
  ['node-ts-engineer', 'Node/TS Engineer', 'tech', 'TypeScript services'],
  ['performance-cost-analyst', 'Performance & Cost', 'tech', 'Speed and spend tracking'],
  ['python-pipeline-engineer', 'Python Pipeline', 'tech', 'The video pipeline core'],
  ['qa-visual-verifier', 'QA Visual Verifier', 'tech', 'Checks frames and layouts'],
  ['release-manager', 'Release Manager', 'tech', 'Versions, changelogs, release PRs'],
  ['skill-packager', 'Skill Packager', 'tech', 'Builds the shareable skill bundle'],
  ['subtitle-typography', 'Subtitle Typography', 'tech', 'Karaoke subtitles and fonts'],
  // upstream-watcher is folded into dependency-auditor to keep the roster at 27
];

const min = 60_000;
const hour = 60 * min;

export interface Seed {
  agents: Agent[];
  approvals: Approval[];
  events: Omit<Event, 'seq'>[];
  messages: Message[];
}

export function buildSeed(now: number = Date.now()): Seed {
  const iso = (ms: number) => new Date(ms).toISOString();
  const agents: Agent[] = AGENTS.map(([id, name, team, role], i) => ({
    id,
    name,
    team,
    role,
    enabled: id !== 'docs-writer',
    lastSeenAt: iso(now - (i % 7) * 11 * min - 2 * min),
  }));

  const approvals: Approval[] = [
    {
      id: 'apr_01HIGHRISKPUBLISH',
      createdAt: iso(now - 25 * min),
      requestedBy: 'publishing-performance',
      title: 'Publish 12 scheduled Shorts to the main channel now',
      action: 'publish.batch',
      why: 'The batch passed the review gate and the trend window for this sound closes tonight.',
      expectedResult: '12 Shorts go public on the main channel within 10 minutes, with captions and hashtags.',
      risks:
        'Posts are public immediately. Deleting them later loses views and comments and can hurt channel standing. A wrong caption would be seen by subscribers.',
      risk: 'high',
      reversible: false,
      payload: { channel: 'main', count: 12, schedule: 'now', playlist: 'Bedtime Fox S1' },
      status: 'pending',
      expiresAt: iso(now + 71 * hour),
    },
    {
      id: 'apr_02DEPBUMP',
      createdAt: iso(now - 50 * min),
      requestedBy: 'dependency-auditor',
      title: 'Open a PR to update yt-dlp to the latest release',
      action: 'github.open_pr',
      why: 'Clip downloads started failing on two sources; the new release fixes the extractor.',
      expectedResult: 'A pull request on the owner fork with the version bump and passing CI.',
      risks: 'A new release can change output names; CI covers the clipping path.',
      risk: 'medium',
      reversible: true,
      rollback: 'Close the pull request; nothing reaches main without your merge.',
      payload: { repo: 'tiktok-viral-factory', branch: 'deps/yt-dlp', files: ['requirements.txt'] },
      status: 'pending',
      expiresAt: iso(now + 70 * hour),
    },
    {
      id: 'apr_03THUMBS',
      createdAt: iso(now - 5 * hour),
      requestedBy: 'thumbnail-design',
      title: "Generate 3 thumbnail variants for 'Bedtime Fox' episode 4",
      action: 'file.generate',
      why: 'Episode 4 is next in the queue and needs an A/B/C thumbnail test.',
      expectedResult: 'Three 1280x720 PNG thumbnails in the studio output folder.',
      risks: 'Low: files are generated locally and nothing is published.',
      risk: 'low',
      reversible: true,
      rollback: 'Delete the generated files.',
      payload: { episode: 4, variants: 3 },
      status: 'executed',
      decision: { decision: 'approve', by: 'owner', at: iso(now - 4.8 * hour) },
      execution: {
        at: iso(now - 4.7 * hour),
        ok: true,
        summary: 'Generated 3 thumbnails (fox-ep4-a/b/c.png).',
        artifacts: [
          { name: 'fox-ep4-a.png', url: 'https://example.invalid/artifacts/fox-ep4-a.png' },
          { name: 'fox-ep4-b.png', url: 'https://example.invalid/artifacts/fox-ep4-b.png' },
        ],
      },
    },
    {
      id: 'apr_04CONFIG',
      createdAt: iso(now - 26 * hour),
      requestedBy: 'performance-cost-analyst',
      title: 'Switch the voiceover model to the cheaper tier',
      action: 'config.update',
      why: 'Saves about 40% of voiceover spend this month.',
      expectedResult: 'New renders use the cheaper voice tier.',
      risks: 'Voice quality may drop noticeably on long scripts.',
      risk: 'medium',
      reversible: true,
      rollback: 'Set voice.tier back to "standard".',
      payload: { key: 'voice.tier', value: 'economy' },
      status: 'rejected',
      decision: { decision: 'reject', by: 'owner', at: iso(now - 25 * hour), note: 'Quality first for the kids channel.' },
    },
  ];

  const events: Omit<Event, 'seq'>[] = [
    { id: 'evt_seed_01', ts: iso(now - 26 * hour), actor: 'agent:performance-cost-analyst', kind: 'report', severity: 'report', title: 'Daily cost report: $4.12 spent', body: 'Voiceover $2.80, LLM $1.10, storage $0.22.', team: 'tech' },
    { id: 'evt_seed_02', ts: iso(now - 25 * hour), actor: 'owner', kind: 'approval.decided', severity: 'update', title: 'Rejected: switch voiceover model to cheaper tier', team: 'tech', refType: 'approval', refId: 'apr_04CONFIG' },
    { id: 'evt_seed_03', ts: iso(now - 5 * hour), actor: 'agent:thumbnail-design', kind: 'approval.requested', severity: 'urgent', title: "Approval needed: thumbnails for 'Bedtime Fox' ep 4", team: 'studio', refType: 'approval', refId: 'apr_03THUMBS' },
    { id: 'evt_seed_04', ts: iso(now - 4.7 * hour), actor: 'agent:thumbnail-design', kind: 'approval.executed', severity: 'update', title: 'Executed: 3 thumbnails generated', team: 'studio', refType: 'approval', refId: 'apr_03THUMBS' },
    { id: 'evt_seed_05', ts: iso(now - 3 * hour), actor: 'agent:publishing-performance', kind: 'report', severity: 'report', title: 'Weekly performance: 1.2M views (+18%)', body: 'Top video: "Fox learns to share" with 410k views. Average watch time 71%.', team: 'studio' },
    { id: 'evt_seed_06', ts: iso(now - 2 * hour), actor: 'system', kind: 'agent.disabled', severity: 'update', title: 'Docs Writer disabled by owner', team: 'tech', refType: 'agent', refId: 'docs-writer' },
    { id: 'evt_seed_07', ts: iso(now - 90 * min), actor: 'agent:video-production', kind: 'task.completed', severity: 'update', title: 'Rendered 12 Shorts for Bedtime Fox S1', body: 'All 12 passed QA visual checks.', team: 'studio' },
    { id: 'evt_seed_08', ts: iso(now - 70 * min), actor: 'agent:clipping-specialist', kind: 'error', severity: 'urgent', title: 'Clip render failed on job #4821', body: 'ffmpeg exited with code 1 (audio stream missing). Job will retry in 30 minutes.', team: 'tech' },
    { id: 'evt_seed_09', ts: iso(now - 50 * min), actor: 'agent:dependency-auditor', kind: 'approval.requested', severity: 'urgent', title: 'Approval needed: update yt-dlp', team: 'tech', refType: 'approval', refId: 'apr_02DEPBUMP' },
    { id: 'evt_seed_10', ts: iso(now - 40 * min), actor: 'agent:ci-test-runner', kind: 'task.completed', severity: 'update', title: 'CI green on main (142 tests)', team: 'tech' },
    { id: 'evt_seed_11', ts: iso(now - 30 * min), actor: 'agent:ops-commander', kind: 'report', severity: 'report', title: 'Health check: all systems normal', body: '27 agents registered, 26 enabled. No open incidents.', team: 'core' },
    { id: 'evt_seed_12', ts: iso(now - 25 * min), actor: 'agent:publishing-performance', kind: 'approval.requested', severity: 'urgent', title: 'Approval needed: publish 12 Shorts now (high risk)', team: 'studio', refType: 'approval', refId: 'apr_01HIGHRISKPUBLISH' },
    { id: 'evt_seed_13', ts: iso(now - 12 * min), actor: 'owner', kind: 'message', severity: 'update', title: 'You: Status on the Bedtime Fox batch?', refType: 'message', refId: 'msg_seed_01' },
  ];

  const messages: Message[] = [
    { id: 'msg_seed_01', ts: iso(now - 12 * min), from: 'owner', text: 'Status on the Bedtime Fox batch?', clientId: 'seed-c1', readByAgentsAt: iso(now - 11 * min) },
    { id: 'msg_seed_02', ts: iso(now - 11 * min), from: 'agent:mmannxdream', text: 'All 12 Shorts are rendered and passed QA. Publishing is waiting for your approval (high risk, irreversible).', team: 'core' },
    { id: 'msg_seed_03', ts: iso(now - 10 * min), from: 'agent:video-production', text: 'Episode 4 voiceover is next. ETA 40 minutes.', team: 'studio' },
  ];

  return { agents, approvals, events, messages };
}
