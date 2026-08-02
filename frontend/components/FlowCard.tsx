interface FlowCardProps {
  step: string;
  title: string;
  description: string;
  href: string;
  /** true면 링크 대신 잠금 상태의 카드로 렌더링 (예: 국가대표팀 선택 전) */
  disabled?: boolean;
  /** disabled일 때 표시할 안내 문구 */
  disabledReason?: string;
}

export default function FlowCard({
  step,
  title,
  description,
  href,
  disabled = false,
  disabledReason,
}: FlowCardProps) {
  const content = (
    <>
      <span className={`font-mono text-xs ${disabled ? "text-chalk-dim" : "text-turf-bright"}`}>
        {step}
      </span>
      <h3 className="font-display text-lg tracking-wideish text-chalk">
        {title}
      </h3>
      <p className="text-sm leading-relaxed text-chalk-dim">{description}</p>
      {disabled ? (
        <span className="mt-2 inline-flex items-center gap-1.5 font-mono text-xs text-chalk-dim/70">
          🔒 {disabledReason ?? "먼저 국가대표팀을 선택하세요"}
        </span>
      ) : (
        <span className="mt-2 font-mono text-xs text-chalk-dim transition-colors group-hover:text-turf-bright">
          이동 →
        </span>
      )}
    </>
  );

  if (disabled) {
    return (
      <div className="tactic-panel flex cursor-not-allowed flex-col gap-3 p-5 opacity-50">
        {content}
      </div>
    );
  }

  return (
    <a
      href={href}
      className="tactic-panel group flex flex-col gap-3 p-5 transition-colors hover:border-turf-bright"
    >
      {content}
    </a>
  );
}
