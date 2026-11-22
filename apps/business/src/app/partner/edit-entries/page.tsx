import { EditEntriesInstructions } from "@/components/edit-entries-instructions";
import { EditEntriesPage } from "@/components/edit-entries-page";

export default function Page() {
  return <EditEntriesInstructions><EditEntriesPage owner={false} /></EditEntriesInstructions>;
}
