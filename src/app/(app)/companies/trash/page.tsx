"use client";

import { TrashView } from "@/components/trash-view";
import { Building2 } from "lucide-react";

export default function CompaniesTrashPage() {
  return <TrashView type="company" icon={Building2} isAdmin={true} />;
}
