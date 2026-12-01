"use client";

import { TrashView } from "@/components/trash-view";
import { Package } from "lucide-react";

export default function ProductsTrashPage() {
  return <TrashView type="product" icon={Package} isAdmin={true} />;
}