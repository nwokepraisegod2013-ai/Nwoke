import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  commentSelect,
  createCommentInput,
} from "@/lib/note-comments";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";

type Context = {
  params: Promise<{ id: string; noteId: string }>;
};

async function findProject(id: string) {
  return prisma.businessProject.findFirst({
    where: { id },
    select: { id: true, workspaceId: true },
  });
}

export async function GET(_: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId } = await params;
    const existingProject = await findProject(id);

    if (!existingProject) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const result = await withBusinessWorkspaceLock(
      existingProject.workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId: existingProject.workspaceId },
          select: { id: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          existingProject.workspaceId
        );
        const access = buildProjectNoteAccess(workspaceAccess);

        if (!access?.canView) {
          return { status: "not_found" as const };
        }

        const link = await tx.businessProjectNote.findUnique({
          where: {
            projectId_noteId: { projectId: id, noteId },
          },
          select: {
            note: { select: { id: true, isDeleted: true } },
          },
        });

        if (!link || link.note.isDeleted) {
          return { status: "note_not_found" as const };
        }

        const comments = await tx.noteComment.findMany({
          where: { noteId },
          orderBy: { createdAt: "desc" },
          take: 100,
          select: commentSelect,
        });

        return {
          status: "success" as const,
          comments: comments.reverse(),
          canManage: access.canManage,
        };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "Project note not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      comments: result.value.comments,
      currentUserId: user.id,
      canManage: result.value.canManage,
    });
  } catch (error) {
    console.error("Project note comments retrieval failed:", error);
    return NextResponse.json(
      { error: "Could not load project note comments. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId } = await params;
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = createCommentInput.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existingProject = await findProject(id);

    if (!existingProject) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const result = await withBusinessWorkspaceLock(
      existingProject.workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId: existingProject.workspaceId },
          select: { id: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          existingProject.workspaceId
        );
        const access = buildProjectNoteAccess(workspaceAccess);

        if (!access?.canView) {
          return { status: "not_found" as const };
        }

        // Workspace lock is acquired first; lock the note before comments.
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
            projectId_noteId: { projectId: id, noteId },
          },
          select: { id: true },
        });

        if (!link) {
          return { status: "note_not_found" as const };
        }

        if (parsed.data.parentId) {
          const parent = await tx.noteComment.findFirst({
            where: {
              id: parsed.data.parentId,
              noteId,
              parentId: null,
            },
            select: { id: true },
          });

          if (!parent) {
            return { status: "invalid_parent" as const };
          }
        }

        const comment = await tx.noteComment.create({
          data: {
            noteId,
            authorId: user.id,
            content: parsed.data.content,
            ...(parsed.data.parentId
              ? { parentId: parsed.data.parentId }
              : {}),
          },
          select: commentSelect,
        });

        await tx.activity.create({
          data: {
            userId: user.id,
            type: "NOTE_COMMENTED",
            metadata: {
              noteId,
              commentId: comment.id,
              projectId: id,
              action: "PROJECT_NOTE_COMMENTED",
            },
          },
        });

        return { status: "created" as const, comment };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "Project note not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "invalid_parent") {
      return NextResponse.json(
        { error: "Reply target was not found or is not a top-level comment." },
        { status: 400 }
      );
    }

    return NextResponse.json({ comment: result.value.comment }, { status: 201 });
  } catch (error) {
    console.error("Project note comment creation failed:", error);
    return NextResponse.json(
      { error: "Could not create this comment. Please try again." },
      { status: 500 }
    );
  }
}
