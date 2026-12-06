import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  content: z.record(z.string(), z.unknown()).optional(),
  plainText: z.string().max(500_000).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

type Context = {
  params: Promise<{ id: string; noteId: string }>;
};

async function findProject(id: string) {
  return prisma.businessProject.findFirst({
    where: { id },
    select: { id: true, workspaceId: true, name: true },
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
          select: { id: true, name: true, workspaceId: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          project.workspaceId
        );
        const access = buildProjectNoteAccess(workspaceAccess);

        if (!access?.canView) {
          return { status: "not_found" as const };
        }

        const link = await tx.businessProjectNote.findUnique({
          where: {
            projectId_noteId: { projectId: project.id, noteId },
          },
          include: {
            note: {
              include: { folder: false },
            },
          },
        });

        if (!link || link.note.isDeleted) {
          return { status: "note_not_found" as const };
        }

        return {
          status: "success" as const,
          project: { id: project.id, name: project.name },
          note: link.note,
          canManage: access.canManage,
          role: access.role,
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

    return NextResponse.json(result.value);
  } catch (error) {
    console.error("Project note retrieval failed:", error);
    return NextResponse.json(
      { error: "Unable to retrieve this project note." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const hasChanges =
      data.title !== undefined ||
      data.content !== undefined ||
      data.plainText !== undefined;

    if (!hasChanges) {
      return NextResponse.json(
        { error: "No note changes were provided." },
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
          select: { id: true, workspaceId: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          project.workspaceId
        );
        const access = buildProjectNoteAccess(workspaceAccess);

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManage) {
          return { status: "forbidden" as const };
        }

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
            projectId_noteId: { projectId: project.id, noteId },
          },
          select: { id: true },
        });

        if (!link) {
          return { status: "note_not_found" as const };
        }

        const existing = await tx.note.findFirst({
          where: { id: noteId, isDeleted: false },
        });

        if (!existing) {
          return { status: "note_not_found" as const };
        }

        const contentChanged =
          (data.title !== undefined && data.title !== existing.title) ||
          (data.plainText !== undefined &&
            data.plainText !== existing.plainText) ||
          (data.content !== undefined &&
            JSON.stringify(data.content) !== JSON.stringify(existing.content));

        if (contentChanged && !data.expectedUpdatedAt) {
          return { status: "precondition_required" as const };
        }

        if (
          contentChanged &&
          data.expectedUpdatedAt &&
          new Date(data.expectedUpdatedAt).getTime() !==
            existing.updatedAt.getTime()
        ) {
          return {
            status: "conflict" as const,
            updatedAt: existing.updatedAt.toISOString(),
          };
        }

        if (contentChanged) {
          await tx.noteVersion.create({
            data: {
              noteId,
              title: existing.title,
              content: existing.content as Prisma.InputJsonValue,
              plainText: existing.plainText,
            },
          });
        }

        const updated = await tx.note.update({
          where: { id: noteId },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.content !== undefined
              ? { content: data.content as Prisma.InputJsonValue }
              : {}),
            ...(data.plainText !== undefined
              ? { plainText: data.plainText }
              : {}),
          },
        });

        await tx.activity.create({
          data: {
            userId: user.id,
            type: "NOTE_UPDATED",
            metadata: {
              noteId,
              projectId: project.id,
              action: "PROJECT_NOTE_UPDATED",
            },
          },
        });

        return { status: "success" as const, note: updated };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to edit project notes." },
        { status: 403 }
      );
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "Project note not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "precondition_required") {
      return NextResponse.json(
        { error: "A current note version timestamp is required for content changes." },
        { status: 428 }
      );
    }

    if (result.value.status === "conflict") {
      return NextResponse.json(
        {
          error: "This note was updated elsewhere. Preserve your draft and reload the latest version before saving.",
          updatedAt: result.value.updatedAt,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ note: result.value.note });
  } catch (error) {
    console.error("Project note update failed:", error);
    return NextResponse.json(
      { error: "Unable to update this project note." },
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
          select: { id: true, workspaceId: true },
        });

        if (!project) {
          return { status: "not_found" as const };
        }

        const workspaceAccess = await getBusinessWorkspaceAccessInTransaction(
          tx,
          user.id,
          project.workspaceId
        );
        const access = buildProjectNoteAccess(workspaceAccess);

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManage) {
          return { status: "forbidden" as const };
        }

        const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Note"
          WHERE "id" = ${noteId}
          FOR UPDATE
        `;

        if (lockedNotes.length === 0) {
          return { status: "note_not_found" as const };
        }

        const link = await tx.businessProjectNote.findUnique({
          where: {
            projectId_noteId: { projectId: project.id, noteId },
          },
          select: { id: true },
        });

        if (!link) {
          return { status: "note_not_found" as const };
        }

        await tx.businessProjectNote.delete({
          where: { id: link.id },
        });

        await tx.activity.create({
          data: {
            userId: user.id,
            type: "NOTE_UPDATED",
            metadata: {
              noteId,
              projectId: project.id,
              action: "PROJECT_NOTE_UNLINKED",
            },
          },
        });

        return { status: "success" as const };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to unlink project notes." },
        { status: 403 }
      );
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "Project note not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, unlinked: true, noteDeleted: false });
  } catch (error) {
    console.error("Project note unlink failed:", error);
    return NextResponse.json(
      { error: "Unable to unlink this project note." },
      { status: 500 }
    );
  }
}
