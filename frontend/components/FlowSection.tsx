"use client";

import { useEffect, useState } from "react";
import FlowCard from "./FlowCard";
import { getSelectedTeamCode } from "@/lib/selected-team-client";

interface FlowItem {
  step: string;
  title: string;
  description: string;
  href: string;
  /** true면 국가대표팀이 선택되기 전까지 잠금 */
  requiresTeam: boolean;
}

const FLOW: FlowItem[] = [
  {
    step: "02 · 전력 분석",
    title: "선수단 분석 보드",
    description: "26인 명단의 개인 역량과 장단점을 확인합니다.",
    href: "/squad",
    requiresTeam: true,
  },
  {
    step: "03 · 전술 재구성",
    title: "전술 구성 보드",
    description: "포메이션, 압박, 빌드업 등 세부 전술을 편집합니다.",
    href: "/tactics",
    requiresTeam: true,
  },
  {
    step: "04 · 저장",
    title: "전술 템플릿 DB",
    description: "구성한 전술을 저장하고 다시 불러옵니다.",
    href: "/templates",
    requiresTeam: true,
  },
  {
    step: "05 · 실행",
    title: "리벤지 매치 시뮬레이션",
    description: "재구성한 전술로 남아공전을 다시 치릅니다.",
    href: "/simulation",
    requiresTeam: false,
  },
];

export default function FlowSection() {
  // 첫 렌더(서버와 동일한 화면)는 항상 "선택 안 됨" 상태로 시작해 hydration mismatch를 피하고,
  // 마운트 후 localStorage 값으로 갱신한다.
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTeam(getSelectedTeamCode());
  }, []);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {FLOW.map((item) => (
        <FlowCard
          key={item.step}
          step={item.step}
          title={item.title}
          description={item.description}
          href={item.href}
          disabled={item.requiresTeam && !selectedTeam}
        />
      ))}
    </div>
  );
}
