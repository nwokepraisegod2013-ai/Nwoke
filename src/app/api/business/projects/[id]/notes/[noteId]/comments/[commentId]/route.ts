import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  commentSelect,
  updateCommentInput,
} from "@/lib/note-comments";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";

const contextSchema = z.object({
  content: updateCommentInput.shape.content,
});

type Context = {
  params: Promise<{ id: string; noteId: string; commentId: string }>;
};

async function findProject(id: string) {
  return prisma.businessProject.findFirst({
    where: { id },
    select: { id: true, workspaceId: true },
  });
}

async function mutateComment(
  projectId: string,
  noteId: string,
  commentId: string,
  userId: string,
  operation: "update" | "delete",
  content?: string
) {
  const existingProject = await findProject(projectId);

  if (!existingProject) {
    return {
      locked: true as const,
      value: { status: "project_not_found" as const },
    };
  }

  return withBusinessWorkspaceLock(
    existingProject.workspaceId,
    async (tx) => {
      const project = await tx.businessProject.findFirst({
        where: { id: projectId, workspaceId: existingProject.workspaceId },
        select: { id: true },
      });

      if (!project) {
        return { status: "project_not_found" as const };
      }

      const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
        tx,
        userId,
        existingProject.workspaceId
      );
      const access = buildProjectNoteAccess(workspaceAccess);

      if (!access) {
        return { status: "project_not_found" as const };
      }

      // Preserve workspace -> note -> comment lock ordering.
      const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Note"
        WHERE "id" = ${noteId}
          AND "isDeleted" = false
        FOR UPDATE
      `;

      if (lockedNotes.length === 0) {
        return { status: "note_not_found" as const };
      }

      const link = await tx.businessProjectNote.findUnique({
        where: {
          projectId_noteId: { projectId, noteId },
        },
        select: { id: true },
      });

      if (!link) {
        return { status: "note_not_found" as const };
      }

      const existing = await tx.noteComment.findFirst({
        where: { id: commentId, noteId },
        select: { id: true, authorId: true },
      });

      if (!existing) {
        return { status: "comment_not_found" as const };
      }

      if (existing.authorId !== userId && !access.canManage) {
        return { status: "forbidden" as const };
      }

      if (operation === "delete") {
        await tx.noteComment.delete({ where: { id: commentId } });
        return { status: "deleted" as const };
      }

      const comment = await tx.noteComment.update({
        where: { id: commentId },
        data: { content: content!, editedAt: new Date() },
        select: commentSelect,
      });

      return { status: "updated" as const, comment };
    }
  );
}

function mapMutationError(status: string) {
  if (status === "project_not_found") {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  if (status === "note_not_found") {
    return NextResponse.json(
      { error: "Project note not found." },
      { status: 404 }
    );
  }

  if (status === "comment_not_found") {
    return NextResponse.json({ error: "Comment not found." }, { status: 404 });
  }

  if (status === "forbidden") {
    return NextResponse.json(
      { error: "You do not have permission to modify this comment." },
      { status: 403 }
    );
  }

  return null;
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId, commentId } = await params;
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = contextSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await mutateComment(
      id,
      noteId,
      commentId,
      user.id,
      "update",
      parsed.data.content
    );

    if (!result.locked) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const errorResponse = mapMutationError(result.value.status);
    if (errorResponse) return errorResponse;

    if (result.value.status !== "updated") {
      return NextResponse.json(
        { error: "Could not update this comment." },
        { status: 500 }
      );
    }

    return NextResponse.json({ comment: result.value.comment });
  } catch (error) {
    console.error("Project note comment update failed:", error);
    return NextResponse.json(
      { error: "Could not update this comment. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(_: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId, commentId } = await params;
    const result = await mutateComment(
      id,
      noteId,
      commentId,
      user.id,
      "delete"
    );

    if (!result.locked) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const errorResponse = mapMutationError(result.value.status);
    if (errorResponse) return errorResponse;

    if (result.value.status !== "deleted") {
      return NextResponse.json(
        { error: "Could not delete this comment." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Project note comment deletion failed:", error);
    return NextResponse.json(
      { error: "Could not delete this comment. Please try again." },
      { status: 500 }
    );
  }
}
