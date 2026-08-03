import { BookingQueueView } from "@/components/booking-queue/BookingQueueView";
import { getDashboardData } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function BookingQueuePage() {
  const supabase = await createClient();
  const { deliveries, drivers } = await getDashboardData(supabase);
  return <BookingQueueView initialDeliveries={deliveries} drivers={drivers} />;
}
