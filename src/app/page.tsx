import RadarApp from "@/components/RadarApp";
import { getAvailableDates, getBriefing } from "@/lib/briefing";

export default async function Home() {
  const dates = await getAvailableDates();
  const initial = dates[0] ? await getBriefing(dates[0]) : null;
  if (!initial) {
    return <main className="flex h-full items-center justify-center text-mute">표시할 브리핑이 없습니다.</main>;
  }
  return <RadarApp dates={dates} initialBriefing={initial} />;
}
