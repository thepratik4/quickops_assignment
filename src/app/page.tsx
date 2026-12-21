import OpsQueueApp from "@/components/OpsQueueApp";
import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const store = getStore();
  const agents = store.listAgents();
  const requests = store.listRequests();

  return <OpsQueueApp initialAgents={agents} initialRequests={requests} />;
}
