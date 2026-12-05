import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser, requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import { createTask, listOwnTasks } from "@/modules/tasks/task-drafts.service.js";
import {
  parsePagination,
  readJsonBody,
  validateTaskCreate,
  validateTaskStatusFilter,
} from "@/modules/tasks/task-drafts.validation.js";

export async function GET(request) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const pagination = parsePagination(request.nextUrl.searchParams);
    const status = validateTaskStatusFilter(
      request.nextUrl.searchParams.get("status"),
    );
    const { items, total } = await listOwnTasks(user, { ...pagination, status });

    return successResponse(items, {
      requestId,
      meta: { pagination: { ...pagination, total } },
    });
  });
}

export async function POST(request) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireVerifiedCustomer(request);
    const input = validateTaskCreate(await readJsonBody(request));
    const task = await createTask(user, input);

    return successResponse(task, { status: 201, requestId });
  });
}
