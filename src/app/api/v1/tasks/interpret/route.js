import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import { interpretTask } from "@/modules/tasks/task-interpretation.service.js";
import {
  readJsonBody,
  validateInterpretRequest,
} from "@/modules/tasks/task-interpretation.validation.js";

export async function POST(request) {
  return handleRequest(request, async ({ requestId }) => {
    await requireVerifiedCustomer(request);
    const input = validateInterpretRequest(await readJsonBody(request));
    const { interpretation } = await interpretTask(input);

    return successResponse(interpretation, { requestId });
  });
}
