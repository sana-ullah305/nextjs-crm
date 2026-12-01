"use client";

import { TrashView } from "@/components/trash-view";
import { DollarSign } from "lucide-react";

export default function DealsTrashPage() {
  return <TrashView type="deal" icon={DollarSign} isAdmin={true} />;
}