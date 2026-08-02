"use client";

import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";

const HIDDEN_SIDEBAR_PATHS = ["/teams", "/squad", "/tactics"];

export default function ConditionalSidebar() {
  const pathname = usePathname();

  if (HIDDEN_SIDEBAR_PATHS.some((path) => pathname?.startsWith(path))) {
    return null;
  }

  return <Sidebar />;
}
