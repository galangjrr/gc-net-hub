import { getDB } from "@/lib/db";
import HomeClient from "./home-client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialDb = await getDB().catch(() => null);
  return <HomeClient initialDb={initialDb} />;
}
