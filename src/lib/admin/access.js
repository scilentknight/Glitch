import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";

// Layouts can persist across navigation: check at each server data boundary too.
export const adminPageUser = cache(async () => {
  const user = await currentUser();
  if (!user) redirect("/?auth=login&next=%2Fadmin");
  if (user.role !== "ADMIN") notFound();
  return user;
});
