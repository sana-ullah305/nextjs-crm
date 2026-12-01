"use client";

import { TrashView } from "@/components/trash-view";
import { Tag } from "lucide-react";

export default function PricelistsTrashPage() {
  return <TrashView type="pricelist" icon={Tag} isAdmin={true} />;
}