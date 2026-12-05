import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser, requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import { getOwnTask, updateTask } from "@/modules/tasks/task-drafts.service.js";
import {
  readJsonBody,
  validateTaskUpdate,
  validateUuidParam,
} from "@/modules/tasks/task-drafts.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const task = await getOwnTask(user, validateUuidParam(id));

    return successResponse(task, { requestId });
  });
}

export async function PATCH(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireVerifiedCustomer(request);
    const { id } = await params;
    const input = validateTaskUpdate(await readJsonBody(request));
    const task = await updateTask(user, validateUuidParam(id), input);

    return successResponse(task, { requestId });
  });
}
