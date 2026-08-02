import RadarChart from "@/components/RadarChart";
import FlowSection from "@/components/FlowSection";
import { getTeamTacticsByCountryCode } from "@/lib/team-tactics";
import type { HexStats } from "@/types";

// DB 미연결 상태(값이 없을 때)를 위한 최소 폴백
const FALLBACK: HexStats = { ATK: 50, BLD: 50, WID: 50, LEN: 50, DEF: 50, END: 50 };

// team_tactics 목데이터에서 KOR(baseline)/RSA(target) 지표를 가져와 렌더링한다.
// 실제 DB가 생기면 lib/team-tactics.ts 안의 구현만 쿼리 함수로 바꾸면 됨 (이 페이지는 그대로 둬도 됨).
export default function DashboardPage() {
  const baselineStats = getTeamTacticsByCountryCode("KOR") ?? FALLBACK;
  const targetStats = getTeamTacticsByCountryCode("RSA") ?? FALLBACK;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      {/* Hero */}
      <section className="tactic-panel relative overflow-hidden p-8">
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20"
          style={{ backgroundImage: 'url("/images/worldcup.png")' }}
        />
        <div className="relative z-10">
          <p className="font-mono text-xs text-flare">
            2026 FIFA WORLD CUP · GROUP STAGE · MATCH 03
          </p>
          <h1 className="mt-3 font-display text-4xl leading-tight tracking-wideish text-chalk md:text-5xl">
          당신이 감독이었다면,
          <br />
          <span className="text-turf-bright">남아공전</span>은 달라졌을까?
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-chalk-dim">
          경직된 포메이션, 전방 압박 타이밍 미스로 무너졌던 그날의 전술을
          데이터로 다시 마주합니다. 라인업을 재배치하고, 전술 슬라이더를
          조작해 육각형 지표가 실시간으로 바뀌는 과정을 직접 체감해보세요.
        </p>
        <div className="mt-6 flex gap-3">
          <a
            href="/simulation"
            className="rounded-sm bg-turf px-5 py-2.5 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
          >
            리벤지 매치 시작
          </a>
          <a
            href="/tactics"
            className="rounded-sm border border-pitch-line px-5 py-2.5 font-display text-sm tracking-wideish text-chalk-dim transition-colors hover:border-turf-bright hover:text-chalk"
          >
            전술부터 구성하기
          </a>
        </div>
      </div>
      </section>

      {/* Hex radar + diagnosis */}
      <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="tactic-panel col-span-3 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl tracking-wideish text-chalk">
              전술 판독 — 대한민국 vs 남아공
            </h2>
            <div className="flex gap-4 font-mono text-xs">
              <span className="flex items-center gap-1.5 text-turf-bright">
                <span className="h-2 w-2 rounded-full bg-turf-bright" /> 대한민국
              </span>
              <span className="flex items-center gap-1.5 text-whistle">
                <span className="h-2 w-2 rounded-full bg-whistle" /> 남아공
              </span>
            </div>
          </div>
          <div className="mx-auto mt-4 aspect-square max-w-md">
            <RadarChart
              series={[
                { label: "대한민국", values: baselineStats, color: "#4C9A66" },
                { label: "남아공", values: targetStats, color: "#C1483D" },
              ]}
            />
          </div>
        </div>

        <div className="tactic-panel col-span-2 flex flex-col gap-4 p-6">
          <h2 className="font-display text-xl tracking-wideish text-chalk">
            AI 코치 노트
          </h2>
          <div className="yard-divider pt-4 text-sm leading-relaxed text-chalk-dim">
            <p>
              <span className="text-flare">LEN {baselineStats.LEN}</span> — 공수
              간격이 남아공({targetStats.LEN})보다 벌어져 있어 전방 압박과
              수비 라인이 따로 놀았습니다.
            </p>
          </div>
          <div className="yard-divider pt-4 text-sm leading-relaxed text-chalk-dim">
            <p>
              <span className="text-flare">DEF {baselineStats.DEF}</span> — 수비
              지표가 남아공({targetStats.DEF})에 못 미쳐 측면 전환에
              취약했습니다.
            </p>
          </div>
          <div className="yard-divider pt-4 text-sm leading-relaxed text-chalk-dim">
            <p>
              WID·LEN은 전술 구성 보드의 슬라이더로 바로 조정되고,
              <span className="text-turf-bright"> ATK·BLD·DEF·END</span>는
              라인업(선수단 능력치)과 슬라이더가 함께 계산되어 정해집니다.
            </p>
          </div>
        </div>
      </section>

      {/* Flow */}
      <section className="mt-10">
        <h2 className="font-display text-xl tracking-wideish text-chalk">
          감독 체험 흐름
        </h2>
        <p className="mt-1 text-sm text-chalk-dim">
          국가대표팀을 선택하면 아래 02~04 단계가 열립니다.
        </p>
        <div className="mt-5">
          <FlowSection />
        </div>
      </section>
    </div>
  );
}
