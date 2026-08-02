"use client";

import { useRouter } from "next/navigation";
import { setSelectedTeamCode } from "@/lib/selected-team-client";

interface SelectTeamButtonProps {
  countryCode: string;
  teamName: string;
}

export default function SelectTeamButton({ countryCode, teamName }: SelectTeamButtonProps) {
  const router = useRouter();

  return (
    <button
      onClick={() => {
        setSelectedTeamCode(countryCode);
        router.push("/squad");
      }}
      className="w-full rounded-sm bg-turf px-4 py-2.5 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright"
    >
      {teamName}(으)로 시작하기
    </button>
  );
}
