import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { askGemini } from "@/lib/gemini";

const schema = z.object({ prompt: z.string().min(1).max(12000), context: z.string().max(24000).optional() });
export async function POST(req: Request) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid AI request." }, { status: 400 });
  try {
    const answer = await askGemini(parsed.data.prompt, parsed.data.context || "");
    await prisma.activity.create({ data: { userId: user.id, type: "AI_REQUESTED", metadata: { promptLength: parsed.data.prompt.length } } });
    return NextResponse.json({ answer });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI service unavailable." }, { status: 503 });
  }
}
