"use client";

import { TrashView } from "@/components/trash-view";
import { Users } from "lucide-react";

export default function ContactsTrashPage() {
  return <TrashView type="contact" icon={Users} isAdmin={true} />;
}
