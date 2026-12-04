import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import {
  deleteSharedNoteComment,
  updateCommentInput,
  updateSharedNoteComment,
} from "@/lib/note-comments";

type Context = {
  params: Promise<{ token: string; commentId: string }>;
};

export async function PATCH(request: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { token, commentId } = await params;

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
    const result = await updateSharedNoteComment(
      token,
      commentId,
      user.id,
      parsed.data.content
    );

    if (result.status === "unavailable") {
      return NextResponse.json({ error: "Share link is unavailable." }, { status: 404 });
    }

    if (result.status === "not_found") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }

    if (result.status === "forbidden") {
      return NextResponse.json(
        { error: "You can only edit your own comments." },
        { status: 403 }
      );
    }

    return NextResponse.json({ comment: result.comment });
  } catch (error) {
    console.error("Shared note comment update failed:", error);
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

  const { token, commentId } = await params;

  try {
    const result = await deleteSharedNoteComment(token, commentId, user.id);

    if (result.status === "unavailable") {
      return NextResponse.json({ error: "Share link is unavailable." }, { status: 404 });
    }

    if (result.status === "not_found") {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }

    if (result.status === "forbidden") {
      return NextResponse.json(
        { error: "You can only delete your own comments." },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Shared note comment deletion failed:", error);
    return NextResponse.json(
      { error: "Could not delete this comment. Please try again." },
      { status: 500 }
    );
  }
}