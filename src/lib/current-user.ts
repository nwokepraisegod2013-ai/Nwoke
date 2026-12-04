import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";

export async function getAppUser() {
  const { userId } = await auth();
  if (!userId) return null;

  const clerkUser = await currentUser();
  if (!clerkUser) return null;

  const primaryEmail = clerkUser.emailAddresses.find(
    (entry) => entry.id === clerkUser.primaryEmailAddressId
  );

  const verifiedPrimaryEmail =
    primaryEmail?.verification?.status === "verified"
      ? primaryEmail.emailAddress
      : null;

  const profile = {
    name:
      [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
      null,
    imageUrl: clerkUser.imageUrl,
  };

  return prisma.user.upsert({
    where: { clerkId: userId },
    update: {
      ...(verifiedPrimaryEmail ? { email: verifiedPrimaryEmail } : {}),
      ...profile,
    },
    create: {
      clerkId: userId,
      email: verifiedPrimaryEmail,
      ...profile,
    },
  });
}