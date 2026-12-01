import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import {
  readOptionalJsonBody,
  validateTaskPublish,
  validateUuidParam,
} from "@/modules/tasks/task-transitions.validation.js";
import { publishTask } from "@/modules/tasks/task-transitions.service.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireVerifiedCustomer(request);
    const { id } = await params;
    const input = validateTaskPublish(await readOptionalJsonBody(request));
    const task = await publishTask(user, validateUuidParam(id), input, {
      requestId,
    });

    return successResponse(task, { requestId });
  });
}
