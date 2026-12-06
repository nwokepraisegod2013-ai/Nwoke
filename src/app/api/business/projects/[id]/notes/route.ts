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

const createSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  content: z.record(z.string(), z.unknown()).optional(),
  plainText: z.string().max(500_000).optional(),
}).refine(
  (value) => value.content !== undefined || Object.keys(value).length === 1 && value.title !== undefined,
  { message: "Provide note content or a title." }
);

const attachSchema = z.object({
  noteId: z.string().cuid(),
});

const postSchema = z.union([attachSchema, createSchema]);

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const existing = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true, name: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const result = await withBusinessWorkspaceLock(
      existing.workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId: existing.workspaceId },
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

        const links = await tx.businessProjectNote.findMany({
          where: {
            projectId: project.id,
            note: { isDeleted: false },
          },
          orderBy: { createdAt: "desc" },
          include: {
            note: {
              select: {
                id: true,
                title: true,
                plainText: true,
                updatedAt: true,
                createdAt: true,
                isFavorite: true,
                isArchived: true,
                ownerId: true,
              },
            },
            addedBy: {
              select: { id: true, name: true, imageUrl: true },
            },
          },
        });

        return {
          status: "success" as const,
          project,
          notes: links,
          canManage: access.canManage,
          role: access.role,
        };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    return NextResponse.json(result.value);
  } catch (error) {
    console.error("Project notes retrieval failed:", error);
    return NextResponse.json(
      { error: "Unable to retrieve project notes." },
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

    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide a valid note ID or valid note content." },
        { status: 400 }
      );
    }

    const existing = await prisma.businessProject.findFirst({
      where: { id },
      select: { id: true, workspaceId: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const result = await withBusinessWorkspaceLock(
      existing.workspaceId,
      async (tx) => {
        const project = await tx.businessProject.findFirst({
          where: { id, workspaceId: existing.workspaceId },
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

        let noteId: string;
        let createdNote = false;

        if ("noteId" in parsed.data) {
          noteId = parsed.data.noteId;

          const lockedNotes = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "Note"
            WHERE "id" = ${noteId}
              AND "ownerId" = ${user.id}
              AND "isDeleted" = false
            FOR UPDATE
          `;

          if (lockedNotes.length === 0) {
            return { status: "note_not_found" as const };
          }

          const note = await tx.note.findFirst({
            where: {
              id: noteId,
              ownerId: user.id,
              isDeleted: false,
            },
            select: { id: true },
          });

          if (!note) {
            return { status: "note_not_found" as const };
          }

          const existingLink = await tx.businessProjectNote.findUnique({
            where: {
              projectId_noteId: {
                projectId: project.id,
                noteId,
              },
            },
            select: { id: true },
          });

          if (existingLink) {
            return { status: "already_linked" as const };
          }

          // A note becomes project-scoped once linked. Revoke all active
          // public shares while holding the Note row lock.
          await tx.noteShare.updateMany({
            where: { noteId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        } else {
          const note = await tx.note.create({
            data: {
              ownerId: user.id,
              title: parsed.data.title || "Untitled note",
              content: (parsed.data.content ?? {
                type: "doc",
                content: [{ type: "paragraph" }],
              }) as Prisma.InputJsonValue,
              plainText: parsed.data.plainText ?? "",
            },
            select: { id: true },
          });

          noteId = note.id;
          createdNote = true;
        }

        const link = await tx.businessProjectNote.create({
          data: {
            projectId: project.id,
            noteId,
            addedById: user.id,
          },
          include: {
            note: {
              select: {
                id: true,
                title: true,
                plainText: true,
                updatedAt: true,
                createdAt: true,
                isFavorite: true,
                isArchived: true,
                ownerId: true,
              },
            },
            addedBy: {
              select: { id: true, name: true, imageUrl: true },
            },
          },
        });

        await tx.activity.create({
          data: {
            userId: user.id,
            type: createdNote ? "NOTE_CREATED" : "NOTE_UPDATED",
            metadata: {
              noteId,
              projectId: project.id,
              action: createdNote ? "PROJECT_NOTE_CREATED" : "PROJECT_NOTE_LINKED",
            },
          },
        });

        return {
          status: "created" as const,
          link,
          createdNote,
        };
      }
    );

    if (!result.locked || result.value.status === "not_found") {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (result.value.status === "forbidden") {
      return NextResponse.json(
        { error: "You do not have permission to manage project notes." },
        { status: 403 }
      );
    }

    if (result.value.status === "note_not_found") {
      return NextResponse.json(
        { error: "The note was not found or is not owned by your account." },
        { status: 404 }
      );
    }

    if (result.value.status === "already_linked") {
      return NextResponse.json(
        { error: "This note is already linked to the project." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        link: result.value.link,
        createdNote: result.value.createdNote,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Project note creation/link failed:", error);
    return NextResponse.json(
      { error: "Unable to add this project note." },
      { status: 500 }
    );
  }
}
