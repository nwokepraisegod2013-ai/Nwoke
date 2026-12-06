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

const restoreSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
});

type Context = {
  params: Promise<{ id: string; noteId: string; versionId: string }>;
};

export async function POST(request: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId, versionId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = restoreSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "A valid current note timestamp is required.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const existingProject = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true },
    });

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

        if (!access) {
          return { status: "not_found" as const };
        }

        if (!access.canManage) {
          return { status: "forbidden" as const };
        }

        // Lock the note only after acquiring the workspace lock.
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

        const current = await tx.note.findFirst({
          where: { id: noteId, isDeleted: false },
        });

        if (!current) {
          return { status: "note_not_found" as const };
        }

        if (
          new Date(parsed.data.expectedUpdatedAt).getTime() !==
          current.updatedAt.getTime()
        ) {
          return {
            status: "conflict" as const,
            updatedAt: current.updatedAt.toISOString(),
          };
        }

        const version = await tx.noteVersion.findFirst({
          where: { id: versionId, noteId },
        });

        if (!version) {
          return { status: "version_not_found" as const };
        }

        // Preserve the current state before applying the selected version.
        await tx.noteVersion.create({
          data: {
            noteId,
            title: current.title,
            content: current.content as Prisma.InputJsonValue,
            plainText: current.plainText,
          },
        });

        const updated = await tx.note.update({
          where: { id: noteId },
          data: {
            title: version.title ?? current.title,
            content: version.content as Prisma.InputJsonValue,
            plainText: version.plainText,
          },
          select: {
            id: true,
            title: true,
            content: true,
            plainText: true,
            updatedAt: true,
          },
        });

        await tx.activity.create({
          data: {
            userId: user.id,
            type: "NOTE_UPDATED",
            metadata: {
              noteId,
              projectId: id,
              action: "PROJECT_NOTE_VERSION_RESTORED",
              versionId,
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
        { error: "You do not have permission to restore project note versions." },
        { status: 403 }
      );
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "Project note not found." },
        { status: 404 }
      );
    }

    if (result.value.status === "version_not_found") {
      return NextResponse.json({ error: "Version not found." }, { status: 404 });
    }

    if (result.value.status === "conflict") {
      return NextResponse.json(
        {
          error: "This note was updated elsewhere. Reload the latest version before restoring.",
          updatedAt: result.value.updatedAt,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ note: result.value.note });
  } catch (error) {
    console.error("Project note version restore failed:", error);
    return NextResponse.json(
      { error: "Unable to restore this project note version." },
      { status: 500 }
    );
  }
}
