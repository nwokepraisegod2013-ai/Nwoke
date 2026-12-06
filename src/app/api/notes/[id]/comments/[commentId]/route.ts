import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  deleteNoteComment,
  updateCommentInput,
  updateNoteComment,
} from "@/lib/note-comments";

type Context = {
  params: Promise<{ id: string; commentId: string }>;
};

async function getOwnedNote(id: string, ownerId: string) {
  return prisma.note.findFirst({
    where: { id, ownerId, isDeleted: false, projectLinks: { none: {} } },
    select: { id: true },
  });
}

export async function PATCH(request: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, commentId } = await params;
  const note = await getOwnedNote(id, user.id);

  if (!note) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateCommentInput.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await updateNoteComment(
      id,
      commentId,
      user.id,
      true,
      parsed.data.content
    );

    if (result.status === "note_not_found") {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }

    if (result.status === "not_found") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }

    return NextResponse.json({ comment: result.comment });
  } catch (error) {
    console.error("Note comment update failed:", error);
    return NextResponse.json(
      { error: "Could not update this comment. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, commentId } = await params;
  const note = await getOwnedNote(id, user.id);

  if (!note) {
    return NextResponse.json({ error: "Note not found" }, { status: 404 });
  }

  try {
    const result = await deleteNoteComment(id, commentId, user.id, true);

    if (result.status === "note_not_found") {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }

    if (result.status === "not_found") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Note comment deletion failed:", error);
    return NextResponse.json(
      { error: "Could not delete this comment. Please try again." },
      { status: 500 }
    );
  }
}
