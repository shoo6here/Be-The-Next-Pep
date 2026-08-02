/** 실제 축구장 마킹(하프라인/센터서클/페널티박스/골대/코너)을 그리는 SVG 오버레이. */
export default function PitchMarkings() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
      {/* 터치라인 (전체 테두리는 부모 div의 border로 이미 그려짐) */}

      {/* 하프라인 */}
      <line x1={0} y1={50} x2={100} y2={50} stroke="rgba(237,234,224,0.3)" strokeWidth={0.4} />
      {/* 센터서클 */}
      <circle cx={50} cy={50} r={9} fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <circle cx={50} cy={50} r={0.6} fill="rgba(237,234,224,0.3)" />

      {/* 상단 골대(상대) & 페널티박스 */}
      <rect x={38} y={0} width={24} height={7} fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <rect x={30} y={0} width={40} height={16} fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <rect x={44} y={-1.5} width={12} height={1.5} fill="rgba(237,234,224,0.4)" />

      {/* 하단 골대(우리) & 페널티박스 */}
      <rect x={38} y={93} width={24} height={7} fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <rect x={30} y={84} width={40} height={16} fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <rect x={44} y={100} width={12} height={1.5} fill="rgba(237,234,224,0.4)" />

      {/* 코너 아크 4개 */}
      <path d="M 0 3 A 3 3 0 0 1 3 0" fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <path d="M 97 0 A 3 3 0 0 1 100 3" fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <path d="M 100 97 A 3 3 0 0 1 97 100" fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
      <path d="M 3 100 A 3 3 0 0 1 0 97" fill="none" stroke="rgba(237,234,224,0.25)" strokeWidth={0.4} />
    </svg>
  );
}
