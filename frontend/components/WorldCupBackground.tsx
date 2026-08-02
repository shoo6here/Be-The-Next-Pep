/**
 * 실제 FIFA 월드컵 사진/로고는 저작권 문제로 코드에 포함할 수 없어서,
 * 우리 디자인 톤(경기장 야간 조명 + 육각형 모티프)으로 그 분위기를 낸 추상 배경.
 *
 * 나중에 라이선스 확보한 실제 사진을 쓰고 싶다면:
 *   1) 이미지를 /public/images/wc-hero.jpg 로 저장
 *   2) 아래 최상단 div의 style에 backgroundImage를 추가하면 blur는 이미 적용되어 있어서
 *      바로 "블러된 월드컵 배경"이 완성됨
 */
export default function WorldCupBackground() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-pitch-ink">
      {/* 실제 사진을 넣게 되면 여기에 backgroundImage: url(...) 를 추가하고 blur-2xl 유지 */}
      <div className="absolute inset-0 scale-110 blur-3xl">
        <div className="absolute -left-20 top-[-10%] h-[60%] w-[60%] rounded-full bg-turf/30" />
        <div className="absolute right-[-10%] top-[10%] h-[50%] w-[50%] rounded-full bg-line-blue/25" />
        <div className="absolute bottom-[-15%] left-[20%] h-[55%] w-[55%] rounded-full bg-flare/15" />
        <svg
          viewBox="0 0 800 800"
          className="absolute inset-0 h-full w-full opacity-40"
        >
          {Array.from({ length: 6 }).map((_, i) => {
            const r = 60 + i * 70;
            return (
              <polygon
                key={i}
                points={Array.from({ length: 6 })
                  .map((_, k) => {
                    const angle = (Math.PI / 3) * k - Math.PI / 2;
                    return `${400 + r * Math.cos(angle)},${400 + r * Math.sin(angle)}`;
                  })
                  .join(" ")}
                fill="none"
                stroke="#4C9A66"
                strokeWidth={1.5}
              />
            );
          })}
        </svg>
      </div>

      {/* 카드/텍스트 가독성을 위한 비네트 오버레이 */}
      <div className="absolute inset-0 bg-pitch-ink/70" />
      <div className="bg-pitch-grid absolute inset-0 opacity-60" />
    </div>
  );
}
