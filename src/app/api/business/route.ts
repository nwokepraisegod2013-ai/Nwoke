import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
const schema = z.object({ name: z.string().trim().min(2).max(100), description: z.string().max(500).optional() });
export async function POST(req: Request) {
  const user = await getAppUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = schema.safeParse(await req.json()); if (!data.success) return NextResponse.json({ error: "Enter a valid workspace name." }, { status: 400 });
  const workspace = await prisma.businessWorkspace.create({ data: { ...data.data, ownerId: user.id } });
  return NextResponse.json({ workspace }, { status: 201 });
}
