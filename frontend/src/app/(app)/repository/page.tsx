import { redirect } from "next/navigation";

// The old roadmap placeholder now lives at /repositories.
export default function Page() {
  redirect("/repositories");
}
