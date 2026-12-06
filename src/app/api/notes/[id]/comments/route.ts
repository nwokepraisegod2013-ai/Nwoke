import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  createCommentInput,
  createNoteComment,
  listNoteComments,
} from "@/lib/note-comments";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const note = await prisma.note.findFirst({
    where: { id, ownerId: user.id, isDeleted: false, projectLinks: { none: {} } },
    select: { id: true },
  });

  if (!note) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  try {
    const comments = await listNoteComments(id);
    return NextResponse.json({ comments, currentUserId: user.id });
  } catch (error) {
    console.error("Note comments retrieval failed:", error);
    return NextResponse.json(
      { error: "Could not load comments. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const note = await prisma.note.findFirst({
    where: { id, ownerId: user.id, isDeleted: false, projectLinks: { none: {} } },
    select: { id: true },
  });

  if (!note) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createCommentInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await createNoteComment(id, user.id, parsed.data);

    if (result.status === "note_not_found") {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }

    if (result.status === "invalid_parent") {
      return NextResponse.json(
        { error: "Reply target was not found or is not a top-level comment." },
        { status: 400 }
      );
    }

    return NextResponse.json({ comment: result.comment }, { status: 201 });
  } catch (error) {
    console.error("Note comment creation failed:", error);
    return NextResponse.json(
      { error: "Could not create this comment. Please try again." },
      { status: 500 }
    );
  }
}
