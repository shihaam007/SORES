import { redirect } from "next/navigation";

// Profile and preferences now live on /account.
export default function Page() {
  redirect("/account");
}
