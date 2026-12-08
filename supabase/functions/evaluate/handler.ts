// Edge Function evaluate (prepared, not deployed; Florian, Dez. 2026, item 1).
// Computes values, master score, tasks and the catalogue of measures on the
// server, so that weights, scoring rules and measures can later be removed
// from the public app bundle. The app still calculates locally until the
// questions are final; then the app switches to this function (see docs/ip-schutz.md).
//
// Bundle with `npm run build:evaluate-function` into index.ts and deploy as "evaluate".

import { blankContext } from '../../../src/lib/context';
import { migrateAnswers } from '../../../src/model/answers';
import { buildResult } from '../../../src/model/plan';
import type { AnswerMap, AssessmentContext } from '../../../src/model/types';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };
const env = (k: string, d = '') => Deno.env.get(k) ?? d;

function cors(req: Request): Record<string, string> {
  const allowed = env('ALLOWED_ORIGINS', 'https://exitiq-atares.vercel.app,https://exitregeln.de,https://www.exitregeln.de,https://exitiq.atares.team,http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
  const origin = req.headers.get('Origin') ?? '';
  return { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return new Response('{"error":"method_not_allowed"}', { status: 405, headers: cors(req) });
  const body = await req.json().catch(() => null) as { ctx?: Partial<AssessmentContext>; answers?: AnswerMap } | null;
  if (!body || typeof body !== 'object' || JSON.stringify(body).length > 100_000) return new Response('{"error":"bad_request"}', { status: 400, headers: cors(req) });
  const base = blankContext();
  const ctx: AssessmentContext = { ...base, ...(body.ctx ?? {}), company: { ...base.company, ...(body.ctx?.company ?? {}) } };
  const r = buildResult(ctx, migrateAnswers(body.answers ?? {}));
  // Only what the app shows: no weights and no question definitions.
  const out = {
    versions: r.versions, dataStatus: r.dataStatus, crisis: r.crisis, master: r.master, measures: r.measures,
    dimensions: r.dimensions, risks: r.risks, tasks: r.tasks, topSteps: r.topSteps, groups: r.groups, checklist: r.checklist,
    scopeOpenNote: r.scopeOpenNote, adviserNote: r.adviserNote, remainingLater: r.remainingLater,
  };
  return new Response(JSON.stringify(out), { headers: { ...cors(req), 'Content-Type': 'application/json' } });
});
