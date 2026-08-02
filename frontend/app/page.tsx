import Link from "next/link";
import WorldCupBackground from "@/components/WorldCupBackground";

export default function LandingPage() {
  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center">
      <WorldCupBackground />

      <div className="mx-auto max-w-md px-6 text-center">
        <p className="font-mono text-xs text-flare">2026 FIFA WORLD CUP · REVENGE MATCH</p>
        <h1 className="mt-3 font-display text-4xl tracking-wideish text-chalk">
          BE THE NEXT PEP
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-chalk-dim">
          남아공전을 다시 지휘할 국가대표팀을 먼저 선택하세요.
        </p>

        <div className="mt-8 flex flex-col gap-3">
          <Link
            href="/teams"
            className="tactic-panel flex flex-col gap-1 p-5 text-left transition-colors hover:border-turf-bright"
          >
            <span className="font-mono text-xs text-turf-bright">01 · 새 게임</span>
            <span className="font-display text-lg tracking-wideish text-chalk">
              48개 국가대표팀 선택
            </span>
            <span className="text-sm text-chalk-dim">
              그룹 A~L, 48개국 중 관리할 팀을 고릅니다.
            </span>
          </Link>

          {/* 아직 저장/불러오기 백엔드가 없어서 비활성 상태로 둠 */}
          <div className="tactic-panel flex cursor-not-allowed flex-col gap-1 p-5 text-left opacity-50">
            <span className="font-mono text-xs text-chalk-dim">02 · 이어하기</span>
            <span className="font-display text-lg tracking-wideish text-chalk">
              저장된 게임 불러오기
            </span>
            <span className="text-sm text-chalk-dim">🔒 준비 중인 기능입니다.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
