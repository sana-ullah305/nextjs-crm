"use client";

import { TrashView } from "@/components/trash-view";
import { Sparkles } from "lucide-react";

export default function LeadsTrashPage() {
  return <TrashView type="lead" icon={Sparkles} isAdmin={true} />;
}
