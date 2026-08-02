import type { FormationName, HexStats, TacticalSettings } from "@/types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type MatchStage =
  | "group"
  | "round_of_32"
  | "round_of_16"
  | "quarterfinal"
  | "semifinal"
  | "third_place"
  | "final";

export interface MatchSummary {
  id: number;
  stage: MatchStage;
  groupName: string | null;
  matchDate: string | null;
  homeCountryCode: string;
  awayCountryCode: string;
  homeScore: number;
  awayScore: number;
  wentToExtraTime: boolean;
  wentToPenalties: boolean;
  penaltyHomeScore: number | null;
  penaltyAwayScore: number | null;
  venue: string | null;
}

type MatchSummaryApi = MatchSummary & {
  group_name?: string | null;
  match_date?: string | null;
  home_country_code?: string;
  away_country_code?: string;
  home_score?: number;
  away_score?: number;
  went_to_extra_time?: boolean;
  went_to_penalties?: boolean;
  penalty_home_score?: number | null;
  penalty_away_score?: number | null;
};

export interface TacticPresetOut {
  id: number;
  name: string;
  formation: FormationName;
  lineup: Record<string, string | null>;
  settings: TacticalSettings;
  stats: HexStats;
  passFrequency: number;
  tackleFrequency: number;
  note: string | null;
  createdAt: string;
}

const STAGE_LABELS: Record<MatchStage, string> = {
  group: "조별리그",
  round_of_32: "32강",
  round_of_16: "16강",
  quarterfinal: "8강",
  semifinal: "4강",
  third_place: "3·4위전",
  final: "결승",
};

export function stageLabel(stage: MatchStage): string {
  return STAGE_LABELS[stage] ?? stage;
}

function normalizeMatchSummary(raw: MatchSummaryApi): MatchSummary {
  return {
    id: raw.id,
    stage: raw.stage,
    groupName: raw.groupName ?? raw.group_name ?? null,
    matchDate: raw.matchDate ?? raw.match_date ?? null,
    homeCountryCode: raw.homeCountryCode ?? raw.home_country_code ?? "",
    awayCountryCode: raw.awayCountryCode ?? raw.away_country_code ?? "",
    homeScore: raw.homeScore ?? raw.home_score ?? 0,
    awayScore: raw.awayScore ?? raw.away_score ?? 0,
    wentToExtraTime: raw.wentToExtraTime ?? raw.went_to_extra_time ?? false,
    wentToPenalties: raw.wentToPenalties ?? raw.went_to_penalties ?? false,
    penaltyHomeScore: raw.penaltyHomeScore ?? raw.penalty_home_score ?? null,
    penaltyAwayScore: raw.penaltyAwayScore ?? raw.penalty_away_score ?? null,
    venue: raw.venue ?? null,
  };
}

export async function getMatchesByCountryCode(countryCode: string): Promise<MatchSummary[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/teams/${countryCode}/matches`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { matches: MatchSummaryApi[] };
    return data.matches.map(normalizeMatchSummary);
  } catch (err) {
    console.error(`[match-history] ${countryCode} 경기 조회 실패:`, err);
    return [];
  }
}

export async function getTacticPresets(countryCode: string): Promise<TacticPresetOut[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/teams/${countryCode}/tactics`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { presets: TacticPresetOut[] };
    return data.presets;
  } catch (err) {
    console.error(`[match-history] ${countryCode} 전술 프리셋 조회 실패:`, err);
    return [];
  }
}

export async function saveTacticPreset(
  countryCode: string,
  preset: {
    name: string;
    formation: FormationName;
    lineup: Record<string, string | null>;
    settings: TacticalSettings;
    stats: HexStats;
    passFrequency?: number;
    tackleFrequency?: number;
    note?: string;
  }
): Promise<TacticPresetOut | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/teams/${countryCode}/tactics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preset),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as TacticPresetOut;
  } catch (err) {
    console.error(`[match-history] ${countryCode} 전술 저장 실패:`, err);
    return null;
  }
}
