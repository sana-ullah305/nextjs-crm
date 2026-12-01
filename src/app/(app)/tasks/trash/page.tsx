"use client";

import { TrashView } from "@/components/trash-view";
import { CheckSquare } from "lucide-react";

export default function TasksTrashPage() {
  return <TrashView type="task" icon={CheckSquare} isAdmin={true} />;
}