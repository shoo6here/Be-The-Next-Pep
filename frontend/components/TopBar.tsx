import Link from "next/link";

export default function TopBar() {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-pitch-line bg-pitch-ink/80 px-6 backdrop-blur">
      <Link href="/" className="group">
        <p className="font-display text-lg tracking-wideish text-chalk transition-colors group-hover:text-turf-bright">
          BE THE NEXT PEP
        </p>
      </Link>

      <div className="flex items-center gap-4">
        <div className="flare-badge">
          <span className="h-1.5 w-1.5 rounded-full bg-flare" />
          LEN 저하 감지
        </div>
        <button className="rounded-sm bg-turf px-4 py-2 font-display text-sm tracking-wideish text-chalk transition-colors hover:bg-turf-bright">
          시뮬레이션 실행
        </button>
      </div>
    </header>
  );
}
