const navSections = [
  {
    label: "매치 준비",
    items: [
      { name: "대시보드", href: "/dashboard", active: true },
      { name: "국가대표팀 선택", href: "/teams" },
      { name: "선수단 분석 보드", href: "/squad" },
    ],
  },
  {
    label: "전술",
    items: [
      { name: "전술 구성 보드", href: "/tactics" },
      { name: "전술 템플릿 DB", href: "/templates" },
    ],
  },
  {
    label: "시뮬레이션",
    items: [
      { name: "리벤지 매치 시나리오", href: "/simulation" },
    ],
  },
];

export default function Sidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-pitch-line bg-pitch-panel">
      <div className="px-5 py-6">
        <p className="font-display text-lg leading-none tracking-wideish text-chalk">
          BE THE NEXT
        </p>
        <p className="font-display text-2xl leading-none tracking-wideish text-turf-bright">
          PEP
        </p>
      </div>

      <nav className="flex-1 space-y-6 px-3 pb-6">
        {navSections.map((section) => (
          <div key={section.label}>
            <p className="px-3 pb-2 font-mono text-[11px] uppercase tracking-wideish text-chalk-dim/70">
              {section.label}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => (
                <a
                  key={item.name}
                  href={item.href}
                  className={`nav-item ${item.active ? "nav-item-active" : ""}`}
                >
                  {item.name}
                </a>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="yard-divider mx-3 px-3 py-4">
        <p className="font-mono text-[11px] text-chalk-dim">
          SCENARIO
        </p>
        <p className="mt-1 text-sm text-chalk">
          2026 북중미 W.C · 조별리그 3차전
        </p>
        <p className="font-mono text-xs text-flare">
          KOR 1 – 2 RSA (실제 결과)
        </p>
      </div>
    </aside>
  );
}
