import { NextResponse } from "next/server";
import { subDays, startOfDay } from "date-fns";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const since = subDays(new Date(), 6);
  const [totalNotes, favorites, activities, aiRequests, folders] = await Promise.all([
    prisma.note.count({ where: { ownerId: user.id, isDeleted: false } }),
    prisma.note.count({ where: { ownerId: user.id, isFavorite: true, isDeleted: false } }),
    prisma.activity.findMany({ where: { userId: user.id, createdAt: { gte: since } }, orderBy: { createdAt: "asc" } }),
    prisma.activity.count({ where: { userId: user.id, type: "AI_REQUESTED" } }),
    prisma.folder.count({ where: { ownerId: user.id } })
  ]);
  const daily = Array.from({ length: 7 }, (_, i) => {
    const date = startOfDay(subDays(new Date(), 6 - i));
    return { date: date.toISOString().slice(0, 10), activity: activities.filter(a => a.createdAt >= date && a.createdAt < new Date(date.getTime() + 86400000)).length };
  });
  return NextResponse.json({ totalNotes, favorites, aiRequests, folders, activity: daily, recentActivity: activities.slice(-12).reverse() });
}
