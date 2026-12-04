import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import {
  createCommentInput,
  createSharedNoteComment,
  listSharedNoteComments,
} from "@/lib/note-comments";

type Context = { params: Promise<{ token: string }> };

export async function GET(_: Request, { params }: Context) {
  const user = await getAppUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { token } = await params;

  try {
    const result = await listSharedNoteComments(token);

    if (result.status === "unavailable") {
      return NextResponse.json({ error: "Share link is unavailable." }, { status: 404 });
    }

    return NextResponse.json({ comments: result.comments, currentUserId: user.id, ownerId: result.ownerId });
  } catch (error) {
    console.error("Shared note comments retrieval failed:", error);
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

  const { token } = await params;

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
    const result = await createSharedNoteComment(token, user.id, parsed.data);

    if (result.status === "unavailable") {
      return NextResponse.json({ error: "Share link is unavailable." }, { status: 404 });
    }

    if (result.status === "invalid_parent") {
      return NextResponse.json(
        { error: "Reply target was not found or is not a top-level comment." },
        { status: 400 }
      );
    }

    return NextResponse.json({ comment: result.comment }, { status: 201 });
  } catch (error) {
    console.error("Shared note comment creation failed:", error);
    return NextResponse.json(
      { error: "Could not create this comment. Please try again." },
      { status: 500 }
    );
  }
}