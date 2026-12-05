import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import {
  readOptionalJsonBody,
  validateTaskCancel,
  validateUuidParam,
} from "@/modules/tasks/task-transitions.validation.js";
import { cancelTask } from "@/modules/tasks/task-transitions.service.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireVerifiedCustomer(request);
    const { id } = await params;
    const input = validateTaskCancel(await readOptionalJsonBody(request));
    const task = await cancelTask(user, validateUuidParam(id), input, {
      requestId,
    });

    return successResponse(task, { requestId });
  });
}
