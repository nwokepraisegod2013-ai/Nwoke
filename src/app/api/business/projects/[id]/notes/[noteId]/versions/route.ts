import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import {
  getBusinessWorkspaceAccessInTransaction,
  withBusinessWorkspaceLock,
} from "@/lib/business-access";
import { buildProjectNoteAccess } from "@/lib/project-notes-access";

type Context = {
  params: Promise<{ id: string; noteId: string }>;
};

export async function GET(_: Request, { params }: Context) {
  try {
    const user = await getAppUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, noteId } = await params;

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

        if (!access?.canView) {
          return { status: "not_found" as const };
        }

        const link = await tx.businessProjectNote.findUnique({
          where: {
            projectId_noteId: { projectId: id, noteId },
          },
          select: {
            note: {
              select: { id: true, isDeleted: true },
            },
          },
        });

        if (!link || link.note.isDeleted) {
          return { status: "note_not_found" as const };
        }

        const versions = await tx.noteVersion.findMany({
          where: { noteId },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            title: true,
            content: true,
            plainText: true,
            createdAt: true,
          },
        });

        return { status: "success" as const, versions };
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

    return NextResponse.json({ versions: result.value.versions });
  } catch (error) {
    console.error("Project note version retrieval failed:", error);
    return NextResponse.json(
      { error: "Unable to retrieve project note versions." },
      { status: 500 }
    );
  }
}
